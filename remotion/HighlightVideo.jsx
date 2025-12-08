import React, { useMemo } from 'react';
import { AbsoluteFill, Sequence, useVideoConfig, OffthreadVideo } from 'remotion';

/**
 * Main highlight video composition - 3 Track NLE approach:
 *
 * Track 1 (V1 - bottom): Play clips - the main game footage
 * Track 2 (V2 - middle): B-roll - replacement footage that covers V1
 * Track 3 (V3 - top): Graphics - title cards, inning transitions, overlays
 *
 * Uses Remotion Sequences so clips appear in Studio timeline.
 * Higher tracks render on top and obscure lower tracks when present.
 */
export function HighlightVideo({ clips }) {
  const { fps } = useVideoConfig();

  // Build timeline entries for all clips with their positions
  const timeline = useMemo(() => {
    if (!clips || clips.length === 0) return [];

    let timelineFrame = 0;
    return clips.map((clip, index) => {
      const durationSeconds = clip.endTime - clip.startTime;
      const durationFrames = Math.round(durationSeconds * fps);
      const sourceStartFrame = Math.round(clip.startTime * fps);

      const entry = {
        clip,
        index,
        timelineStart: timelineFrame,
        durationFrames,
        sourceStartFrame,
        // Track assignment
        track: clip.isTitleCard || clip.isTransition ? 'graphics' : clip.isBroll ? 'broll' : 'plays',
      };

      timelineFrame += durationFrames;
      return entry;
    });
  }, [clips, fps]);

  if (!clips || clips.length === 0) {
    return (
      <AbsoluteFill style={{ backgroundColor: 'black', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ color: 'white', fontSize: 24 }}>No clips to preview</div>
      </AbsoluteFill>
    );
  }

  // Separate into tracks for layering (bottom to top)
  const playEntries = timeline.filter(e => e.track === 'plays');
  const brollEntries = timeline.filter(e => e.track === 'broll');
  const graphicsEntries = timeline.filter(e => e.track === 'graphics');

  return (
    <AbsoluteFill style={{ backgroundColor: 'black' }}>
      {/* Track V1: Play clips (bottom layer) */}
      {playEntries.map((entry) => (
        <Sequence
          key={entry.clip.id || `play-${entry.index}`}
          from={entry.timelineStart}
          durationInFrames={entry.durationFrames}
          name={`V1: ${entry.clip.id || `Clip ${entry.index + 1}`}`}
        >
          <AbsoluteFill>
            <OffthreadVideo
              src={entry.clip.videoUrl}
              startFrom={entry.sourceStartFrame}
              style={{ width: '100%', height: '100%', objectFit: 'contain' }}
            />
          </AbsoluteFill>
        </Sequence>
      ))}

      {/* Track V2: B-roll (middle layer) - covers V1 when present */}
      {brollEntries.map((entry) => (
        <Sequence
          key={entry.clip.id || `broll-${entry.index}`}
          from={entry.timelineStart}
          durationInFrames={entry.durationFrames}
          name={`V2: ${entry.clip.id || `B-Roll ${entry.index + 1}`}`}
        >
          <AbsoluteFill>
            <OffthreadVideo
              src={entry.clip.videoUrl}
              startFrom={entry.sourceStartFrame}
              style={{ width: '100%', height: '100%', objectFit: 'contain' }}
            />
          </AbsoluteFill>
        </Sequence>
      ))}

      {/* Track V3: Graphics (top layer) - title cards, transitions */}
      {graphicsEntries.map((entry) => (
        <Sequence
          key={entry.clip.id || `gfx-${entry.index}`}
          from={entry.timelineStart}
          durationInFrames={entry.durationFrames}
          name={`V3: ${entry.clip.isTransition ? entry.clip.transitionKey : 'Title Card'}`}
        >
          <AbsoluteFill>
            <OffthreadVideo
              src={entry.clip.videoUrl}
              startFrom={entry.sourceStartFrame}
              style={{ width: '100%', height: '100%', objectFit: 'contain' }}
            />
          </AbsoluteFill>
        </Sequence>
      ))}
    </AbsoluteFill>
  );
}

/**
 * Calculate total duration in frames for the composition
 * Simply sums all clip durations - no overlaps with Series component
 */
export function calculateTotalDuration(clips, fps) {
  if (!clips || clips.length === 0) return fps; // Return 1 second minimum

  let totalFrames = 0;

  for (const clip of clips) {
    const trimmedDuration = clip.endTime - clip.startTime;
    totalFrames += Math.round(trimmedDuration * fps);
  }

  return Math.max(totalFrames, fps); // Minimum 1 second
}

export default HighlightVideo;
