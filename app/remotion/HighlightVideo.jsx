'use client';

import React from 'react';
import { AbsoluteFill, Video, Sequence, useVideoConfig } from 'remotion';

/**
 * A single video clip component
 * Uses the standard Video component for browser playback
 */
function VideoClip({ src, startFrom = 0, volume = 1 }) {
  return (
    <AbsoluteFill style={{ backgroundColor: 'black' }}>
      <Video
        src={src}
        startFrom={startFrom}
        volume={volume}
        style={{
          width: '100%',
          height: '100%',
          objectFit: 'contain',
        }}
      />
    </AbsoluteFill>
  );
}

/**
 * Main highlight video composition
 *
 * Each clip has:
 * - videoUrl: URL to the video file
 * - startTime: where to start playing in the SOURCE video (seconds)
 * - endTime: where to stop playing in the SOURCE video (seconds)
 *
 * The composition places clips sequentially on the timeline, with optional
 * crossfade overlaps between non-transition clips.
 */
export function HighlightVideo({ clips, transitionDurationFrames = 10 }) {
  const { fps } = useVideoConfig();

  if (!clips || clips.length === 0) {
    return (
      <AbsoluteFill style={{ backgroundColor: 'black', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ color: 'white', fontSize: 24 }}>No clips to preview</div>
      </AbsoluteFill>
    );
  }

  // Build clip data with timeline positions
  const clipData = [];
  let timelineFrame = 0; // Current position on the composition timeline

  for (let i = 0; i < clips.length; i++) {
    const clip = clips[i];

    // Duration of this clip (trimmed portion)
    const trimmedDurationSeconds = clip.endTime - clip.startTime;
    const trimmedDurationFrames = Math.round(trimmedDurationSeconds * fps);

    // Where in the SOURCE video to start (converted to frames)
    const sourceStartFrame = Math.round(clip.startTime * fps);

    // Check if this clip should crossfade with the next one
    // Crossfades happen between regular play clips (not title cards or inning transitions)
    const nextClip = clips[i + 1];
    const isPlayClip = !clip.isTransition && !clip.isTitleCard;
    const nextIsPlayClip = nextClip && !nextClip.isTransition && !nextClip.isTitleCard;
    const shouldCrossfade = isPlayClip && nextIsPlayClip;

    clipData.push({
      clip,
      timelineStartFrame: timelineFrame,
      durationFrames: trimmedDurationFrames,
      sourceStartFrame,
      shouldCrossfade,
      index: i
    });

    // Advance timeline position
    timelineFrame += trimmedDurationFrames;

    // If crossfading, clips overlap - so subtract the overlap
    if (shouldCrossfade) {
      timelineFrame -= transitionDurationFrames;
    }
  }

  return (
    <AbsoluteFill style={{ backgroundColor: 'black' }}>
      {clipData.map(({ clip, timelineStartFrame, durationFrames, sourceStartFrame, index }) => {
        return (
          <Sequence
            key={clip.id || `clip-${index}`}
            from={timelineStartFrame}
            durationInFrames={durationFrames}
            name={clip.isTitleCard ? 'Title Card' : clip.isTransition ? clip.transitionKey : `Clip ${index + 1}`}
          >
            <VideoClip
              src={clip.videoUrl}
              startFrom={sourceStartFrame}
            />
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
}

/**
 * Calculate total duration in frames for the composition
 * Must match the logic in HighlightVideo for timeline calculation
 */
export function calculateTotalDuration(clips, fps, transitionDurationFrames = 10) {
  if (!clips || clips.length === 0) return fps; // Return 1 second minimum

  let totalFrames = 0;

  for (let i = 0; i < clips.length; i++) {
    const clip = clips[i];
    const trimmedDuration = clip.endTime - clip.startTime;
    totalFrames += Math.round(trimmedDuration * fps);

    // Subtract crossfade overlap (only between regular play clips)
    if (i < clips.length - 1) {
      const nextClip = clips[i + 1];
      const isPlayClip = !clip.isTransition && !clip.isTitleCard;
      const nextIsPlayClip = !nextClip.isTransition && !nextClip.isTitleCard;
      if (isPlayClip && nextIsPlayClip) {
        totalFrames -= transitionDurationFrames;
      }
    }
  }

  return Math.max(totalFrames, fps); // Minimum 1 second
}

export default HighlightVideo;
