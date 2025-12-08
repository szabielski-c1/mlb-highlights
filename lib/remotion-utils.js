/**
 * Utilities for converting between the app's clip format and Remotion's format
 * This file is used by client components, so it must not import Node.js modules
 */

/**
 * Get trim points for a video based on selected words
 * Returns segments to keep with small buffers
 * (Duplicated from transcription.js to avoid importing Node.js modules in client code)
 * @param {Array} words - All words with timestamps
 * @param {Array<number>} selectedIndices - Indices of selected words
 * @param {number} buffer - Buffer time in seconds to add around selections
 * @returns {Array<{start: number, end: number}>} - Segments to keep
 */
function getSelectionSegments(words, selectedIndices, buffer = 0.1) {
  if (!selectedIndices || selectedIndices.length === 0) {
    return [];
  }

  const sorted = [...selectedIndices].sort((a, b) => a - b);
  const segments = [];
  let currentStart = null;
  let currentEnd = null;
  let prevIdx = null;

  for (const idx of sorted) {
    const word = words[idx];
    if (!word) continue;

    if (currentStart === null) {
      currentStart = Math.max(0, word.start - buffer);
      currentEnd = word.end + buffer;
      prevIdx = idx;
    } else if (idx === prevIdx + 1) {
      currentEnd = word.end + buffer;
      prevIdx = idx;
    } else {
      if (word.start - currentEnd < 0.5) {
        currentEnd = word.end + buffer;
      } else {
        segments.push({ start: currentStart, end: currentEnd });
        currentStart = Math.max(0, word.start - buffer);
        currentEnd = word.end + buffer;
      }
      prevIdx = idx;
    }
  }

  if (currentStart !== null) {
    segments.push({ start: currentStart, end: currentEnd });
  }

  return segments;
}

/**
 * Convert clips from the UnifiedPlayList format to Remotion-compatible format
 *
 * @param {Array} clipsForGeneration - Clips from UnifiedPlayList.handleGenerateVideo
 *   Format: { id, videoUrl, transcript, selectedWords, isTransition, transitionKey }
 * @param {Object} options - Options
 * @param {number} options.transitionDuration - Duration of inning transition videos in seconds (default: 2)
 * @returns {Array} Remotion-compatible clips with startTime and endTime
 */
export function convertToRemotionClips(clipsForGeneration, options = {}) {
  const { transitionDuration = 2, titleCardDuration = 1.5 } = options;

  return clipsForGeneration.map((clip, index) => {
    // Handle title card (team logos at the start)
    if (clip.isTitleCard) {
      return {
        id: clip.id || 'title-card',
        videoUrl: clip.videoUrl,
        startTime: 0,
        endTime: titleCardDuration,
        isTitleCard: true,
        isTransition: false
      };
    }

    // Handle inning transition clips
    if (clip.isTransition) {
      return {
        id: clip.id || `transition-${clip.transitionKey}`,
        videoUrl: `/api/inning-transition/${clip.transitionKey}`,
        startTime: 0,
        endTime: transitionDuration,
        isTransition: true,
        transitionKey: clip.transitionKey
      };
    }

    // Handle play clips with word selections
    const segments = getSelectionSegments(clip.transcript || [], clip.selectedWords || []);

    // If no segments, use full clip duration (fallback)
    if (segments.length === 0) {
      return {
        id: clip.id || `clip-${index}`,
        videoUrl: clip.videoUrl,
        transcript: clip.transcript,
        selectedWords: clip.selectedWords,
        startTime: 0,
        endTime: 10, // Default 10 second clip
        isTransition: false
      };
    }

    // Calculate start and end from selected segments
    // For now, use the combined range from first to last segment
    // (This matches how the FFmpeg trimToSegments works)
    const startTime = segments[0].start;
    const endTime = segments[segments.length - 1].end;

    return {
      id: clip.id || `clip-${index}`,
      videoUrl: clip.videoUrl,
      transcript: clip.transcript,
      selectedWords: clip.selectedWords,
      startTime,
      endTime,
      isTransition: false,
      // Include segments for potential future per-segment handling
      segments
    };
  });
}

/**
 * Convert Remotion clips back to the format expected by generate-rundown-video API
 * This is used after the user finishes editing in the timeline
 *
 * @param {Array} remotionClips - Clips from RemotionEditor
 * @returns {Array} Clips in the format expected by the generate-rundown-video API
 */
export function convertFromRemotionClips(remotionClips) {
  return remotionClips.map(clip => {
    if (clip.isTransition) {
      return {
        id: clip.id,
        isTransition: true,
        transitionKey: clip.transitionKey
      };
    }

    return {
      id: clip.id,
      videoUrl: clip.videoUrl,
      transcript: clip.transcript || [],
      selectedWords: clip.selectedWords || [],
      // If the user modified timing in the editor, we need to convert back
      // For now, we preserve the original selectedWords
      // Future: could recalculate selectedWords based on new start/end times
    };
  });
}

/**
 * Calculate the total duration of a Remotion composition in seconds
 *
 * @param {Array} clips - Remotion-formatted clips
 * @param {number} transitionDurationFrames - Duration of crossfade transitions in frames
 * @param {number} fps - Frames per second (default: 30)
 * @returns {number} Total duration in seconds
 */
export function calculateTotalDurationSeconds(clips, transitionDurationFrames = 10, fps = 30) {
  if (!clips || clips.length === 0) return 0;

  let totalSeconds = 0;
  const transitionDuration = transitionDurationFrames / fps;

  for (let i = 0; i < clips.length; i++) {
    const clip = clips[i];
    const clipDuration = clip.endTime - clip.startTime;
    totalSeconds += clipDuration;

    // Subtract transition overlap (only between regular play clips)
    if (i < clips.length - 1) {
      const nextClip = clips[i + 1];
      const isPlayClip = !clip.isTransition && !clip.isTitleCard;
      const nextIsPlayClip = !nextClip.isTransition && !nextClip.isTitleCard;
      if (isPlayClip && nextIsPlayClip) {
        totalSeconds -= transitionDuration;
      }
    }
  }

  return Math.max(totalSeconds, 0);
}

/**
 * Proxy video URLs for browser playback
 * MLB videos need to go through the video-proxy to handle CORS
 *
 * @param {string} videoUrl - Original video URL
 * @returns {string} Proxied URL for browser playback
 */
export function proxyVideoUrl(videoUrl) {
  // If it's already a local/API URL, return as-is
  if (videoUrl.startsWith('/api/') || videoUrl.startsWith('/')) {
    return videoUrl;
  }

  // Proxy external URLs through video-proxy
  return `/api/video-proxy?url=${encodeURIComponent(videoUrl)}`;
}

/**
 * Convert clips and proxy all video URLs for browser playback
 *
 * @param {Array} clipsForGeneration - Raw clips from UnifiedPlayList
 * @param {Object} options - Options for conversion
 * @returns {Array} Remotion clips with proxied video URLs
 */
export function convertAndProxyClips(clipsForGeneration, options = {}) {
  const remotionClips = convertToRemotionClips(clipsForGeneration, options);

  return remotionClips.map(clip => ({
    ...clip,
    videoUrl: proxyVideoUrl(clip.videoUrl)
  }));
}
