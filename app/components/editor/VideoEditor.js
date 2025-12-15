'use client';

import { useState, useCallback, useMemo, useRef, useEffect } from 'react';
import Timeline from './Timeline';
import TimelineRuler from './TimelineRuler';
import Playhead from './Playhead';
import VideoPreview from './VideoPreview';

/**
 * VideoEditor - Main editor component that integrates with rundown mode
 *
 * This component wraps the transcript editing and adds a visual timeline.
 * The timeline and transcripts are synced:
 * - Editing transcript selection → updates clip duration on timeline
 * - Dragging clip edges on timeline → updates transcript selection
 *
 * Props from UnifiedPlayList:
 * - clips: Array of clip objects with transcript data
 * - onClipSelectionChange: Callback when transcript selection changes
 * - onClipRemove: Callback to remove a clip
 * - onClipReorder: Callback to reorder clips
 */
export default function VideoEditor({
  clips = [],
  activeTransitions = {},
  titleCardUrl = null,
  gamePk,
  onClipSelectionChange,
  onPlayheadChange,
  onTimelineClipSelect, // Callback when user clicks a clip on timeline
  pixelsPerSecond: initialPixelsPerSecond = 20,
}) {
  // Timeline state
  const [zoom, setZoom] = useState(1);
  const [playhead, setPlayhead] = useState(0);
  const [selectedClipId, setSelectedClipId] = useState(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const timelineRef = useRef(null);

  // Calculate pixels per second based on zoom
  const pixelsPerSecond = initialPixelsPerSecond * zoom;

  // Build timeline data from clips
  // Each clip has: id, duration (from selected words), track assignment
  // Audio tracks mirror their video counterparts: A1↔V1, A2↔V2, A3↔V3
  const timelineData = useMemo(() => {
    const tracks = {
      v3: { name: 'Graphics', clips: [] },
      v2: { name: 'B-Roll', clips: [] },
      v1: { name: 'Plays', clips: [] },
      a1: { name: 'A1', clips: [] },
      a2: { name: 'A2', clips: [] },
      a3: { name: 'A3', clips: [] },
    };

    let currentTime = 0;

    // Add title card if present
    if (titleCardUrl) {
      const titleDuration = 1.5;
      // Proxy the title card URL if needed
      const proxiedTitleUrl = titleCardUrl.includes('/api/video-proxy')
        ? titleCardUrl
        : `/api/video-proxy?url=${encodeURIComponent(titleCardUrl)}`;
      tracks.v3.clips.push({
        id: 'title-card',
        type: 'title-card',
        startTime: currentTime,
        duration: titleDuration,
        label: 'Title Card',
        color: 'bg-purple-600',
        sourceUrl: proxiedTitleUrl, // Use sourceUrl for consistency
      });
      // A3 mirrors V3
      tracks.a3.clips.push({
        id: 'audio-title-card',
        type: 'audio',
        startTime: currentTime,
        duration: titleDuration,
        parentClipId: 'title-card',
        color: 'bg-purple-700',
      });
      currentTime += titleDuration;
    }

    // Process clips in order
    for (const clip of clips) {
      // Handle inning transitions (V3 + A3)
      if (clip.isTransition && clip.transitionKey) {
        const transitionDuration = 2; // Transitions are 2 seconds
        tracks.v3.clips.push({
          id: `transition-${clip.transitionKey}`,
          type: 'transition',
          startTime: currentTime,
          duration: transitionDuration,
          label: clip.transitionKey.replace('-', ' ').toUpperCase(),
          color: 'bg-orange-500',
          transitionKey: clip.transitionKey,
        });
        // A3 mirrors V3 for transitions
        tracks.a3.clips.push({
          id: `audio-transition-${clip.transitionKey}`,
          type: 'audio',
          startTime: currentTime,
          duration: transitionDuration,
          parentClipId: `transition-${clip.transitionKey}`,
          color: 'bg-orange-700',
        });
        currentTime += transitionDuration;
        continue;
      }

      // Regular play clip (V1 + A1)
      if (clip.duration && clip.duration > 0) {
        // Use different color for clips pending transcription
        const clipColor = clip.isPendingTranscript ? 'bg-blue-800' : 'bg-blue-600';
        const audioColor = clip.isPendingTranscript ? 'bg-green-800' : 'bg-green-700';

        // Add to V1 (plays track)
        tracks.v1.clips.push({
          id: clip.id,
          type: 'video',
          startTime: currentTime,
          duration: clip.duration,
          label: clip.isPendingTranscript ? `${clip.label} (transcribing...)` : (clip.label || clip.id),
          color: clipColor,
          sourceUrl: clip.videoUrl,
          sourceStart: clip.sourceStart || 0,
          sourceEnd: clip.sourceEnd || clip.duration,
          transcriptId: clip.id,
          isPendingTranscript: clip.isPendingTranscript,
        });

        // A1 mirrors V1
        tracks.a1.clips.push({
          id: `audio-${clip.id}`,
          type: 'audio',
          startTime: currentTime,
          duration: clip.duration,
          parentClipId: clip.id,
          color: audioColor,
        });

        currentTime += clip.duration;
      }
    }

    return {
      tracks,
      totalDuration: currentTime,
    };
  }, [clips, titleCardUrl]);

  // Handle zoom
  const handleZoomIn = useCallback(() => {
    setZoom(z => Math.min(z * 1.5, 10));
  }, []);

  const handleZoomOut = useCallback(() => {
    setZoom(z => Math.max(z / 1.5, 0.1));
  }, []);

  const handleFitToWindow = useCallback(() => {
    if (timelineRef.current && timelineData.totalDuration > 0) {
      const containerWidth = timelineRef.current.clientWidth - 60; // Account for track labels
      const newZoom = containerWidth / (timelineData.totalDuration * initialPixelsPerSecond);
      setZoom(Math.max(0.1, Math.min(newZoom, 10)));
    }
  }, [timelineData.totalDuration, initialPixelsPerSecond]);

  // Handle playhead movement
  const handlePlayheadChange = useCallback((newTime) => {
    setPlayhead(Math.max(0, Math.min(newTime, timelineData.totalDuration)));
    onPlayheadChange?.(newTime);
  }, [timelineData.totalDuration, onPlayheadChange]);

  // Handle clip selection - notify parent and update local state
  const handleClipSelect = useCallback((clipId) => {
    setSelectedClipId(clipId);
    // Notify parent so it can scroll to/highlight the play in the transcript list
    onTimelineClipSelect?.(clipId);
  }, [onTimelineClipSelect]);

  // Handle clip edge drag (trimming)
  const handleClipTrim = useCallback((clipId, edge, newTime) => {
    // Find the clip
    const clip = clips.find(c => c.id === clipId);
    if (!clip) return;

    // Calculate new selection based on trim
    // This will be implemented in Phase 2 - for now just log
    console.log('Trim clip:', clipId, edge, newTime);

    // TODO: Convert newTime to segment indices and update transcript selection
    // onClipSelectionChange(clipId, newSegmentIndices);
  }, [clips]);

  // Playback animation - move playhead when playing
  const playbackRef = useRef(null);
  const lastTimeRef = useRef(null);

  useEffect(() => {
    if (!isPlaying) {
      if (playbackRef.current) {
        cancelAnimationFrame(playbackRef.current);
        playbackRef.current = null;
      }
      lastTimeRef.current = null;
      return;
    }

    lastTimeRef.current = performance.now();
    let shouldStop = false;

    const animate = (currentTime) => {
      if (shouldStop) return;

      if (!lastTimeRef.current) {
        lastTimeRef.current = currentTime;
      }

      const deltaTime = (currentTime - lastTimeRef.current) / 1000;
      lastTimeRef.current = currentTime;

      setPlayhead(prev => {
        const newTime = prev + deltaTime;
        if (newTime >= timelineData.totalDuration) {
          shouldStop = true;
          return timelineData.totalDuration;
        }
        return newTime;
      });

      if (shouldStop) {
        setIsPlaying(false);
      } else {
        playbackRef.current = requestAnimationFrame(animate);
      }
    };

    playbackRef.current = requestAnimationFrame(animate);

    return () => {
      shouldStop = true;
      if (playbackRef.current) {
        cancelAnimationFrame(playbackRef.current);
        playbackRef.current = null;
      }
    };
  }, [isPlaying, timelineData.totalDuration]);

  // Toggle play/pause
  const togglePlayback = useCallback(() => {
    // If at end, restart from beginning
    if (playhead >= timelineData.totalDuration) {
      setPlayhead(0);
    }
    setIsPlaying(p => !p);
  }, [playhead, timelineData.totalDuration]);

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e) => {
      // Don't handle if typing in an input
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;

      switch (e.key) {
        case ' ':
          e.preventDefault();
          togglePlayback();
          break;
        case '=':
        case '+':
          e.preventDefault();
          handleZoomIn();
          break;
        case '-':
          e.preventDefault();
          handleZoomOut();
          break;
        case '\\':
          e.preventDefault();
          handleFitToWindow();
          break;
        case 'ArrowLeft':
          e.preventDefault();
          handlePlayheadChange(playhead - (e.shiftKey ? 1 : 1/30));
          break;
        case 'ArrowRight':
          e.preventDefault();
          handlePlayheadChange(playhead + (e.shiftKey ? 1 : 1/30));
          break;
        case 'Home':
          e.preventDefault();
          handlePlayheadChange(0);
          break;
        case 'End':
          e.preventDefault();
          handlePlayheadChange(timelineData.totalDuration);
          break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [playhead, handleZoomIn, handleZoomOut, handleFitToWindow, handlePlayheadChange, timelineData.totalDuration, togglePlayback]);

  // Format timecode
  const formatTimecode = (seconds) => {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    const frames = Math.floor((seconds % 1) * 30);
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}:${frames.toString().padStart(2, '0')}`;
  };

  // Find the clip at the current playhead position
  // Check from top to bottom: V3 covers V2 covers V1
  const currentClip = useMemo(() => {
    // Check V3 (graphics/titles) first - highest priority
    for (const clip of timelineData.tracks.v3.clips) {
      if (playhead >= clip.startTime && playhead < clip.startTime + clip.duration) {
        console.log(`currentClip: V3 match - ${clip.id} at ${clip.startTime}-${clip.startTime + clip.duration}, playhead=${playhead.toFixed(2)}`);
        return clip;
      }
    }
    // Check V2 (b-roll) second
    for (const clip of timelineData.tracks.v2.clips) {
      if (playhead >= clip.startTime && playhead < clip.startTime + clip.duration) {
        return clip;
      }
    }
    // Check V1 (plays) last - base layer
    for (const clip of timelineData.tracks.v1.clips) {
      if (playhead >= clip.startTime && playhead < clip.startTime + clip.duration) {
        return clip;
      }
    }
    return null;
  }, [playhead, timelineData.tracks]);

  // Calculate the source time within the current clip
  const sourceTime = useMemo(() => {
    if (!currentClip) return 0;
    const clipOffset = playhead - currentClip.startTime;
    return (currentClip.sourceStart || 0) + clipOffset;
  }, [currentClip, playhead]);

  // Build sorted list of all video clips for preloading
  const allVideoClips = useMemo(() => {
    return [
      ...timelineData.tracks.v3.clips,
      ...timelineData.tracks.v1.clips,
    ].sort((a, b) => a.startTime - b.startTime);
  }, [timelineData.tracks]);

  // Handle playback errors
  const handlePlaybackError = useCallback((error) => {
    console.error('Video playback error:', error);
    setIsPlaying(false);
  }, []);

  return (
    <div className="bg-gray-900 rounded-lg border border-gray-700 overflow-hidden">
      {/* Video Preview - State machine based with pooling for robust playback */}
      <div className="aspect-video max-h-64">
        <VideoPreview
          clips={allVideoClips}
          currentClip={currentClip}
          playheadTime={playhead}
          sourceTime={sourceTime}
          isPlaying={isPlaying}
          onPlaybackError={handlePlaybackError}
        />
      </div>

      {/* Toolbar */}
      <div className="flex items-center justify-between px-4 py-2 bg-gray-800 border-b border-gray-700">
        <div className="flex items-center gap-4">
          {/* Playback controls */}
          <div className="flex items-center gap-1">
            <button
              onClick={() => handlePlayheadChange(0)}
              className="p-2 hover:bg-gray-700 rounded text-gray-400 hover:text-white"
              title="Go to start (Home)"
            >
              <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                <path d="M6 6h2v12H6zm3.5 6l8.5 6V6z" />
              </svg>
            </button>
            <button
              onClick={() => handlePlayheadChange(playhead - 1/30)}
              className="p-2 hover:bg-gray-700 rounded text-gray-400 hover:text-white"
              title="Previous frame (←)"
            >
              <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                <path d="M6 6h2v12H6zm3.5 6l8.5 6V6z" />
              </svg>
            </button>
            <button
              onClick={togglePlayback}
              className="p-2 hover:bg-gray-700 rounded text-gray-400 hover:text-white"
              title="Play/Pause (Space)"
            >
              {isPlaying ? (
                <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
                  <path d="M6 4h4v16H6V4zm8 0h4v16h-4V4z" />
                </svg>
              ) : (
                <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
                  <path d="M8 5v14l11-7z" />
                </svg>
              )}
            </button>
            <button
              onClick={() => handlePlayheadChange(playhead + 1/30)}
              className="p-2 hover:bg-gray-700 rounded text-gray-400 hover:text-white"
              title="Next frame (→)"
            >
              <svg className="w-4 h-4 rotate-180" fill="currentColor" viewBox="0 0 24 24">
                <path d="M6 6h2v12H6zm3.5 6l8.5 6V6z" />
              </svg>
            </button>
            <button
              onClick={() => handlePlayheadChange(timelineData.totalDuration)}
              className="p-2 hover:bg-gray-700 rounded text-gray-400 hover:text-white"
              title="Go to end (End)"
            >
              <svg className="w-4 h-4 rotate-180" fill="currentColor" viewBox="0 0 24 24">
                <path d="M6 6h2v12H6zm3.5 6l8.5 6V6z" />
              </svg>
            </button>
          </div>

          {/* Timecode display */}
          <div className="font-mono text-sm text-gray-300 bg-gray-900 px-3 py-1 rounded">
            {formatTimecode(playhead)} / {formatTimecode(timelineData.totalDuration)}
          </div>
        </div>

        {/* Zoom controls */}
        <div className="flex items-center gap-2">
          <button
            onClick={handleZoomOut}
            className="p-1 hover:bg-gray-700 rounded text-gray-400 hover:text-white"
            title="Zoom out (-)"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 12H4" />
            </svg>
          </button>
          <span className="text-xs text-gray-400 w-12 text-center">
            {Math.round(zoom * 100)}%
          </span>
          <button
            onClick={handleZoomIn}
            className="p-1 hover:bg-gray-700 rounded text-gray-400 hover:text-white"
            title="Zoom in (+)"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
          </button>
          <button
            onClick={handleFitToWindow}
            className="px-2 py-1 text-xs hover:bg-gray-700 rounded text-gray-400 hover:text-white"
            title="Fit to window (\\)"
          >
            Fit
          </button>
        </div>
      </div>

      {/* Timeline */}
      <div ref={timelineRef} className="relative overflow-x-auto">
        {/* Ruler - click to seek */}
        <TimelineRuler
          duration={timelineData.totalDuration}
          pixelsPerSecond={pixelsPerSecond}
          onSeek={handlePlayheadChange}
        />

        {/* Tracks */}
        <Timeline
          tracks={timelineData.tracks}
          pixelsPerSecond={pixelsPerSecond}
          selectedClipId={selectedClipId}
          onClipSelect={handleClipSelect}
          onClipTrim={handleClipTrim}
        />

        {/* Playhead */}
        <Playhead
          position={playhead}
          pixelsPerSecond={pixelsPerSecond}
          height="100%"
          onDrag={handlePlayheadChange}
        />
      </div>

      {/* Status bar */}
      <div className="px-4 py-1 bg-gray-800 border-t border-gray-700 text-xs text-gray-500">
        {clips.length} clips • {timelineData.totalDuration.toFixed(1)}s total
        {selectedClipId && ` • Selected: ${selectedClipId}`}
      </div>
    </div>
  );
}
