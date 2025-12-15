'use client';

import TimelineClip from './TimelineClip';

/**
 * TimelineTrack - A single track in the timeline (V1, V2, V3, A1, A2, A3)
 *
 * Displays clips positioned horizontally based on their startTime
 */
export default function TimelineTrack({
  trackId,
  label,
  clips,
  pixelsPerSecond,
  selectedClipId,
  onClipSelect,
  onClipTrim,
  borderColor,
  bgColor,
  totalWidth,
}) {
  const isAudioTrack = trackId.startsWith('a');
  const trackHeight = isAudioTrack ? 50 : 40; // Audio tracks are taller for waveform

  return (
    <div
      className={`flex border-b border-gray-700 ${bgColor}`}
      style={{ height: trackHeight }}
    >
      {/* Track label */}
      <div
        className={`flex-shrink-0 w-14 flex items-center justify-center border-r border-gray-700 ${borderColor} border-l-2`}
      >
        <span className="text-xs font-medium text-gray-400">{label}</span>
      </div>

      {/* Track content area */}
      <div
        className="relative flex-1"
        style={{ minWidth: totalWidth }}
      >
        {clips.map(clip => (
          <TimelineClip
            key={clip.id}
            clip={clip}
            pixelsPerSecond={pixelsPerSecond}
            isSelected={selectedClipId === clip.id || selectedClipId === clip.parentClipId}
            onSelect={() => onClipSelect(clip.parentClipId || clip.id)}
            onTrim={(edge, newTime) => onClipTrim(clip.parentClipId || clip.id, edge, newTime)}
            trackHeight={trackHeight}
            isAudioTrack={isAudioTrack}
          />
        ))}
      </div>
    </div>
  );
}
