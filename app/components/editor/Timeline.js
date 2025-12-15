'use client';

import TimelineTrack from './TimelineTrack';

/**
 * Timeline - Container for all timeline tracks
 *
 * Renders tracks in order from top to bottom: V3, V2, V1, A1
 * Each track contains clips positioned according to their startTime
 */
export default function Timeline({
  tracks,
  pixelsPerSecond,
  selectedClipId,
  onClipSelect,
  onClipTrim,
}) {
  // Track order: Video tracks (V3, V2, V1) then corresponding audio tracks (A1, A2, A3)
  // A1 at top mirrors V1, A3 at bottom mirrors V3
  const trackOrder = ['v3', 'v2', 'v1', 'a1', 'a2', 'a3'];

  // Track labels and colors
  const trackConfig = {
    v3: { label: 'V3', color: 'border-purple-500', bgColor: 'bg-purple-900/20' },
    v2: { label: 'V2', color: 'border-orange-500', bgColor: 'bg-orange-900/20' },
    v1: { label: 'V1', color: 'border-blue-500', bgColor: 'bg-blue-900/20' },
    a3: { label: 'A3', color: 'border-purple-500', bgColor: 'bg-purple-900/10' },
    a2: { label: 'A2', color: 'border-orange-500', bgColor: 'bg-orange-900/10' },
    a1: { label: 'A1', color: 'border-green-500', bgColor: 'bg-green-900/20' },
  };

  // Calculate total width based on longest content
  const maxEndTime = Math.max(
    ...Object.values(tracks).flatMap(track =>
      track.clips.map(clip => clip.startTime + clip.duration)
    ),
    10 // Minimum 10 seconds
  );
  const totalWidth = maxEndTime * pixelsPerSecond;

  return (
    <div className="relative" style={{ minWidth: totalWidth + 60 }}>
      {trackOrder.map(trackId => {
        const track = tracks[trackId];
        const config = trackConfig[trackId];

        if (!track) return null;

        return (
          <TimelineTrack
            key={trackId}
            trackId={trackId}
            label={config.label}
            clips={track.clips}
            pixelsPerSecond={pixelsPerSecond}
            selectedClipId={selectedClipId}
            onClipSelect={onClipSelect}
            onClipTrim={onClipTrim}
            borderColor={config.color}
            bgColor={config.bgColor}
            totalWidth={totalWidth}
          />
        );
      })}
    </div>
  );
}
