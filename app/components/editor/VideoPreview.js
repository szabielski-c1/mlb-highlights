'use client';

import { useRef, useEffect, useCallback, useState } from 'react';
import { calculateCrossfadeVolumes } from './utils/interpolate';
import { delayRender, continueRender } from './utils/async-render';

/**
 * Playback states - explicit state machine
 */
const PlaybackState = {
  IDLE: 'idle',           // No video loaded
  LOADING: 'loading',     // Loading a video
  READY: 'ready',         // Video loaded, ready to play
  PLAYING: 'playing',     // Actively playing
  SEEKING: 'seeking',     // Seeking to a position
  ERROR: 'error',         // Error occurred
};

/**
 * FPS for frame-based timing
 */
const FPS = 30;

/**
 * Convert seconds to frames
 */
function secondsToFrames(seconds) {
  return Math.round(seconds * FPS);
}

/**
 * Convert frames to seconds
 */
function framesToSeconds(frames) {
  return frames / FPS;
}

/**
 * VideoPreview - Robust video preview with state machine and frame-accurate sync
 *
 * Lessons from Remotion:
 * 1. Frame-based timing internally (avoids float precision issues)
 * 2. Explicit state machine (no race conditions)
 * 3. Video element pooling (preload multiple clips)
 * 4. requestVideoFrameCallback for frame-accurate sync (where available)
 * 5. Single source of truth for time (our playhead, not video.currentTime)
 */
export default function VideoPreview({
  clips,           // All clips with timing info
  currentClip,     // The clip at playhead
  playheadTime,    // Current playhead position in seconds
  sourceTime,      // Time within the source video
  isPlaying,
  onPlaybackError,
}) {
  // State machine
  const [playbackState, setPlaybackState] = useState(PlaybackState.IDLE);
  const [errorMessage, setErrorMessage] = useState(null);

  // Video element refs - pool of 4 videos for current + preloading
  const video0Ref = useRef(null);
  const video1Ref = useRef(null);
  const video2Ref = useRef(null);
  const video3Ref = useRef(null);

  // activeVideoIndex: state for UI (opacity transitions), ref for effects to READ without reacting
  const [activeVideoIndex, setActiveVideoIndex] = useState(0);
  const activeVideoIndexRef = useRef(0);

  // Keep ref in sync with state - effects read ref, UI reads state
  useEffect(() => {
    activeVideoIndexRef.current = activeVideoIndex;
  }, [activeVideoIndex]);

  // STABLE video pool accessor - doesn't depend on any state
  const getVideoPool = useCallback(() => {
    return [video0Ref.current, video1Ref.current, video2Ref.current, video3Ref.current].filter(Boolean);
  }, []);

  // STABLE video accessor - reads from ref, not state (won't trigger effect re-runs)
  const getVideoByIndex = useCallback((index) => {
    const refs = [video0Ref, video1Ref, video2Ref, video3Ref];
    return refs[index]?.current || null;
  }, []);

  // Get CURRENT active video using ref (stable - won't cause effect re-runs)
  const getActiveVideoStable = useCallback(() => {
    return getVideoByIndex(activeVideoIndexRef.current);
  }, [getVideoByIndex]);

  // Track what's loaded in each pool slot: clipId -> videoIndex
  const loadedClipsRef = useRef(new Map());

  // Track which clip we expect to be showing (prevents race conditions in async loads)
  const expectedClipIdRef = useRef(null);

  // Frame-based internal time tracking
  const currentFrameRef = useRef(0);
  const targetFrameRef = useRef(0);

  // For requestVideoFrameCallback
  const videoFrameCallbackRef = useRef(null);

  // For audio crossfade
  const crossfadeIntervalRef = useRef(null);
  const crossfadingSlotRef = useRef(null); // Slot index of video being crossfaded out (use ref to avoid re-renders)

  // For debounced scrubbing
  const scrubDebounceRef = useRef(null);
  const lastSeekTimeRef = useRef(0);
  const isScrubbing = useRef(false);

  // Keep sourceTime in ref for stable access during clip transitions
  // This allows us to seek to correct position without adding sourceTime to effect deps
  const sourceTimeRef = useRef(sourceTime);
  useEffect(() => {
    sourceTimeRef.current = sourceTime;
  }, [sourceTime]);

  // Find next clip in sequence
  const getNextClip = useCallback(() => {
    if (!clips || !currentClip) return null;
    const currentIndex = clips.findIndex(c => c.id === currentClip.id);
    if (currentIndex >= 0 && currentIndex < clips.length - 1) {
      return clips[currentIndex + 1];
    }
    return null;
  }, [clips, currentClip]);

  // Get video URL for a clip
  const getClipUrl = useCallback((clip) => {
    if (!clip) return null;
    if (clip.sourceUrl) return clip.sourceUrl;
    if (clip.transitionKey) return `/api/inning-transition/${clip.transitionKey}`;
    return null;
  }, []);

  // Find a free slot in the pool, or the least recently used
  // STABLE: Uses ref for activeVideoIndex, won't trigger effect re-runs
  const findPoolSlot = useCallback((excludeIndex = -1) => {
    const pool = getVideoPool();
    const poolSize = pool.length || 3;
    const currentActiveIndex = activeVideoIndexRef.current; // Read from ref, not state

    // Build a map of slot -> clipId for reverse lookup
    const slotToClip = new Map();
    loadedClipsRef.current.forEach((slot, clipId) => {
      slotToClip.set(slot, clipId);
    });

    // First, try to find an empty slot
    for (let i = 0; i < poolSize; i++) {
      if (i !== excludeIndex && !slotToClip.has(i)) {
        return i;
      }
    }
    // All slots used, pick the one that's not active and not excluded
    for (let i = 0; i < poolSize; i++) {
      if (i !== excludeIndex && i !== currentActiveIndex) {
        return i;
      }
    }
    // Fallback
    return (currentActiveIndex + 1) % poolSize;
  }, [getVideoPool]); // No longer depends on activeVideoIndex state!

  // Load a clip into a pool slot (with delayRender tracking)
  // Options:
  //   trackLoading: true = delay render until loaded (for primary loads)
  //   preSeekTo: number = seek to this position after loading (for preloads)
  const loadClipIntoSlot = useCallback((clip, slotIndex, options = {}) => {
    const { trackLoading = true, preSeekTo = null } = typeof options === 'boolean'
      ? { trackLoading: options }
      : options;

    const pool = getVideoPool();
    const video = pool[slotIndex];
    const url = getClipUrl(clip);
    console.log(`loadClipIntoSlot: clip=${clip.id}, slot=${slotIndex}, url=${url}, trackLoading=${trackLoading}`);
    if (!video || !url) return Promise.reject(new Error('Invalid video or URL'));

    // Clear any old clip that was in this slot
    loadedClipsRef.current.forEach((slot, clipId) => {
      if (slot === slotIndex && clipId !== clip.id) {
        loadedClipsRef.current.delete(clipId);
      }
    });

    // Update tracking
    loadedClipsRef.current.set(clip.id, slotIndex);

    // Delay render while loading (only for primary loads, not preloads)
    const renderHandle = trackLoading
      ? delayRender(`Loading clip: ${clip.label || clip.id}`)
      : null;

    return new Promise((resolve, reject) => {
      // Use canplaythrough for smoother playback - browser estimates it can play through
      const eventName = trackLoading ? 'canplaythrough' : 'canplay';

      const handleReady = () => {
        video.removeEventListener(eventName, handleReady);
        video.removeEventListener('error', handleError);

        // Pre-seek to expected start position so that part is buffered
        if (preSeekTo !== null && !isNaN(preSeekTo)) {
          video.currentTime = preSeekTo;
        }

        if (renderHandle) continueRender(renderHandle);
        resolve(slotIndex);
      };

      const handleError = (e) => {
        video.removeEventListener(eventName, handleReady);
        video.removeEventListener('error', handleError);
        loadedClipsRef.current.delete(clip.id);
        if (renderHandle) continueRender(renderHandle);
        reject(new Error(`Failed to load video: ${e.message || 'Unknown error'}`));
      };

      video.addEventListener(eventName, handleReady);
      video.addEventListener('error', handleError);
      video.src = url;
      video.load();
    });
  }, [getClipUrl, getVideoPool]);

  // Main effect: handle clip changes AND playback state
  // This is the SINGLE place where we control which video plays
  // Consolidating here avoids timing issues between effects
  useEffect(() => {
    const pool = getVideoPool();
    if (pool.length === 0) return; // Wait for refs to be ready

    if (!currentClip) {
      setPlaybackState(PlaybackState.IDLE);
      return;
    }

    const clipUrl = getClipUrl(currentClip);
    console.log(`VideoPreview clip change: id=${currentClip.id}, type=${currentClip.type}, transitionKey=${currentClip.transitionKey}, sourceUrl=${currentClip.sourceUrl?.substring(0, 30)}, generatedUrl=${clipUrl?.substring(0, 50)}`);

    // Update expected clip immediately - this prevents race conditions
    expectedClipIdRef.current = currentClip.id;

    if (!clipUrl) {
      console.warn(`No URL for clip: ${currentClip.id}`, currentClip);
      setPlaybackState(PlaybackState.IDLE);
      return;
    }

    // Helper to start/stop playback on a video
    const controlPlayback = (video, shouldPlay) => {
      // Seek to correct position
      const targetTime = sourceTimeRef.current;
      if (Math.abs(video.currentTime - targetTime) > 0.1) {
        video.currentTime = targetTime;
      }

      if (shouldPlay) {
        video.muted = false;
        video.play().catch(err => {
          if (err.name === 'AbortError') return;
          console.error('Play error:', err);
          setPlaybackState(PlaybackState.ERROR);
          setErrorMessage(err.message);
        });
        setPlaybackState(PlaybackState.PLAYING);
      } else {
        video.pause();
        setPlaybackState(PlaybackState.READY);
      }
    };

    // Check if clip is already loaded
    const existingSlot = loadedClipsRef.current.get(currentClip.id);
    const existingVideo = existingSlot !== undefined ? pool[existingSlot] : null;

    // Check if video is actually ready (readyState >= 3 means HAVE_FUTURE_DATA, can play)
    // Also verify the video has the correct src (might have been overwritten by another preload)
    // Note: video.src is absolute URL, clipUrl is relative, so check if src ends with clipUrl
    const isVideoReady = existingVideo &&
      existingVideo.readyState >= 3 &&
      existingVideo.src &&
      existingVideo.src.includes(clipUrl);

    console.log(`VideoPreview: existingSlot=${existingSlot}, readyState=${existingVideo?.readyState}, src=${existingVideo?.src?.substring(0, 50)}, isReady=${isVideoReady}`);

    if (isVideoReady) {
      // Clip already loaded and ready, switch to it and control playback
      const video = existingVideo;

      // Log all slot contents for debugging
      console.log(`VideoPreview: Pool state before switch:`);
      pool.forEach((v, i) => {
        console.log(`  Slot ${i}: src=${v?.src?.substring(0, 60)}, readyState=${v?.readyState}, paused=${v?.paused}`);
      });

      // Pause and mute all other videos
      pool.forEach((v, i) => {
        if (v && i !== existingSlot) {
          v.pause();
          v.muted = true;
        }
      });

      // Update active index ref immediately (before state update)
      const previousIndex = activeVideoIndexRef.current;
      activeVideoIndexRef.current = existingSlot;
      setActiveVideoIndex(existingSlot);
      console.log(`VideoPreview: SWITCHING from slot ${previousIndex} to slot ${existingSlot} for ready clip ${currentClip.id}`);
      console.log(`VideoPreview: Target video src=${video.src}, sourceTimeRef=${sourceTimeRef.current?.toFixed(2)}`);

      // Control playback on the new video
      controlPlayback(video, isPlaying);
    } else {
      // Clear stale entry if video wasn't actually ready
      if (existingSlot !== undefined && !isVideoReady) {
        console.log(`VideoPreview: Clearing stale slot ${existingSlot} for ${currentClip.id}`);
        loadedClipsRef.current.delete(currentClip.id);
      }
      // Need to load the clip
      console.log(`VideoPreview: LOADING clip ${currentClip.id}, url=${clipUrl}, isTransition=${currentClip.type === 'transition'}`);
      setPlaybackState(PlaybackState.LOADING);

      // Capture the clip ID at the time we start loading
      const loadingClipId = currentClip.id;

      const slotIndex = findPoolSlot();
      loadClipIntoSlot(currentClip, slotIndex)
        .then((loadedSlot) => {
          console.log(`VideoPreview: LOADED clip ${loadingClipId} into slot ${loadedSlot}, expected=${expectedClipIdRef.current}`);

          // Check if another clip became current while we were loading
          // This prevents an old clip's load from overwriting a newer clip that's already showing
          // BUT: only skip if the NEW clip is already loaded and ready
          if (expectedClipIdRef.current !== loadingClipId) {
            // Check if the expected clip is already loaded and active
            const expectedSlot = loadedClipsRef.current.get(expectedClipIdRef.current);
            const expectedVideo = expectedSlot !== undefined ? getVideoPool()[expectedSlot] : null;
            const expectedIsReady = expectedVideo && expectedVideo.readyState >= 3;

            if (expectedIsReady && activeVideoIndexRef.current === expectedSlot) {
              console.log(`VideoPreview: Skipping switch to ${loadingClipId}, ${expectedClipIdRef.current} is already active in slot ${expectedSlot}`);
              return;
            }
            // Otherwise, the expected clip isn't ready yet, so this loaded clip might still be needed
            console.log(`VideoPreview: Expected clip ${expectedClipIdRef.current} not ready, proceeding with ${loadingClipId}`);
          }

          const currentPool = getVideoPool();
          const video = currentPool[loadedSlot];
          if (!video) return;

          // Pause and mute all other videos
          currentPool.forEach((v, i) => {
            if (v && i !== loadedSlot) {
              v.pause();
              v.muted = true;
            }
          });

          // Update active index ref immediately
          activeVideoIndexRef.current = loadedSlot;
          setActiveVideoIndex(loadedSlot);
          console.log(`VideoPreview: Activated slot ${loadedSlot} for freshly loaded ${loadingClipId}`);

          // Control playback
          controlPlayback(video, isPlaying);
        })
        .catch(err => {
          console.error('Load error:', err);
          setPlaybackState(PlaybackState.ERROR);
          setErrorMessage(err.message);
          onPlaybackError?.(err);
        });
    }
  }, [currentClip?.id, isPlaying, getClipUrl, findPoolSlot, loadClipIntoSlot, onPlaybackError, getVideoPool]);

  // Preload upcoming clips with aggressive buffering
  // STABLE: Uses ref for activeVideoIndex
  useEffect(() => {
    const pool = getVideoPool();
    if (pool.length === 0 || !clips || clips.length === 0 || !currentClip) return;

    // Find current clip index
    const currentIndex = clips.findIndex(c => c.id === currentClip.id);
    if (currentIndex === -1) return;

    // Preload next 3 clips (increased from 2 for smoother transitions)
    const clipsToPreload = clips.slice(currentIndex + 1, currentIndex + 4);

    clipsToPreload.forEach(clip => {
      // Skip if already loaded
      if (loadedClipsRef.current.has(clip.id)) return;

      const url = getClipUrl(clip);
      if (!url) return;

      // Find a slot (excluding active) - findPoolSlot reads from ref internally
      const activeSlot = activeVideoIndexRef.current;
      const slot = findPoolSlot(activeSlot);

      // Double-check we're not overwriting the active slot
      if (slot === activeSlot) {
        console.warn(`Preload: Skipping ${clip.id}, would overwrite active slot ${activeSlot}`);
        return;
      }

      console.log(`Preload: Loading ${clip.id} into slot ${slot} (active=${activeSlot})`);

      // Pre-seek to the clip's start position so that part is buffered
      const preSeekTo = clip.sourceStart || 0;

      // Load in background with pre-seeking
      loadClipIntoSlot(clip, slot, { trackLoading: false, preSeekTo }).catch(() => {
        // Silently fail preloading
      });
    });
  }, [clips, currentClip, findPoolSlot, loadClipIntoSlot, getClipUrl, getVideoPool]); // No activeVideoIndex!

  // NOTE: Play/pause is now handled in the main clip effect above
  // This consolidates playback control in one place to avoid timing issues

  // Handle scrubbing (seeking when not playing) with debouncing
  // STABLE: Uses getActiveVideoStable which reads from ref
  useEffect(() => {
    const video = getActiveVideoStable();
    // Only scrub when not playing
    if (!video || isPlaying) return;

    // Frame-based seeking for precision
    const targetFrame = secondsToFrames(sourceTime);
    targetFrameRef.current = targetFrame;

    // Only seek if significantly different (avoid micro-seeks)
    const currentFrame = secondsToFrames(video.currentTime);
    if (Math.abs(currentFrame - targetFrame) === 0) return;

    // Mark as scrubbing and mute to prevent audio glitches
    isScrubbing.current = true;
    video.muted = true;

    // Clear any pending debounced seek
    if (scrubDebounceRef.current) {
      clearTimeout(scrubDebounceRef.current);
    }

    // Perform immediate seek for visual feedback
    video.currentTime = framesToSeconds(targetFrame);
    lastSeekTimeRef.current = targetFrame;

    // Debounce the "done scrubbing" to unmute audio
    const SCRUB_DEBOUNCE_MS = 50;
    scrubDebounceRef.current = setTimeout(() => {
      isScrubbing.current = false;
      video.muted = false;
      scrubDebounceRef.current = null;
    }, SCRUB_DEBOUNCE_MS);

    return () => {
      if (scrubDebounceRef.current) {
        clearTimeout(scrubDebounceRef.current);
      }
    };
  }, [sourceTime, isPlaying, getActiveVideoStable]); // getActiveVideoStable is stable!

  // Use requestVideoFrameCallback for frame-accurate sync when playing
  // STABLE: Uses getActiveVideoStable which reads from ref
  useEffect(() => {
    const video = getActiveVideoStable();
    if (!video || !isPlaying) return;

    // Check if requestVideoFrameCallback is available
    if ('requestVideoFrameCallback' in video) {
      const syncFrame = (now, metadata) => {
        // metadata.mediaTime gives us the exact presentation time
        currentFrameRef.current = secondsToFrames(metadata.mediaTime);

        // Request next frame - get fresh video ref in case it changed
        const currentVideo = getActiveVideoStable();
        if (currentVideo && 'requestVideoFrameCallback' in currentVideo) {
          videoFrameCallbackRef.current = currentVideo.requestVideoFrameCallback(syncFrame);
        }
      };

      videoFrameCallbackRef.current = video.requestVideoFrameCallback(syncFrame);

      return () => {
        if (videoFrameCallbackRef.current && video && 'cancelVideoFrameCallback' in video) {
          video.cancelVideoFrameCallback(videoFrameCallbackRef.current);
        }
      };
    }
  }, [isPlaying, getActiveVideoStable]); // getActiveVideoStable is stable!

  // Audio crossfade effect - smoothly transition volume between clips
  // STABLE: Reads activeVideoIndex from ref inside interval, not from dependency
  useEffect(() => {
    if (!isPlaying || !currentClip) {
      // Clean up crossfade interval when not playing
      if (crossfadeIntervalRef.current) {
        clearInterval(crossfadeIntervalRef.current);
        crossfadeIntervalRef.current = null;
      }
      return;
    }

    const nextClip = getNextClip();

    // If no next clip, no crossfade needed
    if (!nextClip) return;

    const CROSSFADE_DURATION = 0.3; // 300ms crossfade
    const UPDATE_INTERVAL = 16; // ~60fps updates

    // Set up interval to check and apply crossfade
    crossfadeIntervalRef.current = setInterval(() => {
      // Read current active index from ref (not state) to avoid stale closure
      const currentActiveIndex = activeVideoIndexRef.current;
      const activeVideo = getVideoByIndex(currentActiveIndex);
      if (!activeVideo) return;

      // Get current time within the clip
      const currentTime = activeVideo.currentTime;

      // Build clip timing info for crossfade calculation
      const currentClipInfo = {
        startTime: 0,
        duration: currentClip.duration || (currentClip.sourceEnd - currentClip.sourceStart) || 30,
      };

      const { currentVolume, nextVolume } = calculateCrossfadeVolumes(
        currentTime,
        currentClipInfo,
        nextClip ? { startTime: currentClipInfo.duration, duration: 30 } : null,
        CROSSFADE_DURATION
      );

      // Apply volume to current video
      activeVideo.volume = Math.max(0, Math.min(1, currentVolume));

      // If crossfading, prepare next video
      if (nextVolume > 0) {
        const nextSlot = loadedClipsRef.current.get(nextClip.id);
        if (nextSlot !== undefined) {
          const nextVideo = getVideoByIndex(nextSlot);
          if (nextVideo) {
            nextVideo.volume = Math.max(0, Math.min(1, nextVolume));
            nextVideo.muted = false;

            // Start playing next video slightly before transition for seamless audio
            if (nextVideo.paused && nextVolume > 0.1) {
              nextVideo.currentTime = 0;
              nextVideo.play().catch(() => {});
            }

            crossfadingSlotRef.current = nextSlot;
          }
        }
      } else {
        crossfadingSlotRef.current = null;
      }
    }, UPDATE_INTERVAL);

    return () => {
      if (crossfadeIntervalRef.current) {
        clearInterval(crossfadeIntervalRef.current);
        crossfadeIntervalRef.current = null;
      }
    };
  }, [isPlaying, currentClip, getVideoByIndex, getNextClip]); // No activeVideoIndex dependency!

  return (
    <div className="relative w-full h-full bg-black flex items-center justify-center">
      {/* Video pool - 4 elements for current + aggressive preloading */}
      {/* z-index ensures active video is always on top regardless of DOM order */}
      <video
        ref={video0Ref}
        className={`max-w-full max-h-full absolute inset-0 m-auto transition-opacity duration-75 ${
          activeVideoIndex === 0 ? 'opacity-100 z-10' : 'opacity-0 z-0 pointer-events-none'
        }`}
        playsInline
        preload="auto"
      />
      <video
        ref={video1Ref}
        className={`max-w-full max-h-full absolute inset-0 m-auto transition-opacity duration-75 ${
          activeVideoIndex === 1 ? 'opacity-100 z-10' : 'opacity-0 z-0 pointer-events-none'
        }`}
        playsInline
        preload="auto"
      />
      <video
        ref={video2Ref}
        className={`max-w-full max-h-full absolute inset-0 m-auto transition-opacity duration-75 ${
          activeVideoIndex === 2 ? 'opacity-100 z-10' : 'opacity-0 z-0 pointer-events-none'
        }`}
        playsInline
        preload="auto"
      />
      <video
        ref={video3Ref}
        className={`max-w-full max-h-full absolute inset-0 m-auto transition-opacity duration-75 ${
          activeVideoIndex === 3 ? 'opacity-100 z-10' : 'opacity-0 z-0 pointer-events-none'
        }`}
        playsInline
        preload="auto"
      />

      {/* Loading indicator */}
      {playbackState === PlaybackState.LOADING && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/50">
          <div className="animate-spin rounded-full h-8 w-8 border-2 border-white border-t-transparent" />
        </div>
      )}

      {/* Error state */}
      {playbackState === PlaybackState.ERROR && (
        <div className="absolute inset-0 flex items-center justify-center bg-red-900/50">
          <div className="text-red-400 text-sm text-center px-4">
            <div className="mb-1">Playback Error</div>
            <div className="text-xs text-red-300">{errorMessage}</div>
          </div>
        </div>
      )}

      {/* Idle state */}
      {playbackState === PlaybackState.IDLE && (
        <div className="text-gray-500 text-sm">
          No clip at playhead
        </div>
      )}

      {/* Current clip label */}
      {currentClip && playbackState !== PlaybackState.IDLE && (
        <div className="absolute bottom-2 left-2 bg-black/70 px-2 py-1 rounded text-xs text-white">
          {currentClip.label || currentClip.id}
        </div>
      )}

      {/* Playback state indicator */}
      <div className="absolute top-2 right-2 bg-black/50 px-2 py-0.5 rounded text-[10px] text-gray-400">
        {playbackState} | slot:{activeVideoIndex}
      </div>
    </div>
  );
}
