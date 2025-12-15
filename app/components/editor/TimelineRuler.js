'use client';

import { useCallback, useRef } from 'react';

/**
 * TimelineRuler - Timecode ruler at the top of the timeline
 *
 * Shows time markers at appropriate intervals based on zoom level
 * Click anywhere on the ruler to seek to that position
 */
export default function TimelineRuler({
  duration,
  pixelsPerSecond,
  onSeek,
}) {
  const rulerRef = useRef(null);
  // Determine tick interval based on zoom level
  const getTickInterval = () => {
    const pixelsPerTick = 80; // Target ~80px between major ticks
    const secondsPerTick = pixelsPerTick / pixelsPerSecond;

    // Snap to nice intervals
    if (secondsPerTick <= 1) return 1;
    if (secondsPerTick <= 5) return 5;
    if (secondsPerTick <= 10) return 10;
    if (secondsPerTick <= 30) return 30;
    if (secondsPerTick <= 60) return 60;
    return 120;
  };

  const tickInterval = getTickInterval();
  const totalWidth = duration * pixelsPerSecond;

  // Generate tick marks
  const ticks = [];
  for (let time = 0; time <= duration; time += tickInterval) {
    const x = time * pixelsPerSecond;
    const isMinute = time % 60 === 0;

    ticks.push({
      time,
      x,
      isMajor: isMinute || tickInterval >= 30,
    });
  }

  // Add minor ticks between major ticks if zoomed in enough
  const minorTicks = [];
  if (tickInterval >= 5) {
    for (let time = 0; time <= duration; time += tickInterval / 5) {
      if (time % tickInterval !== 0) {
        minorTicks.push({
          time,
          x: time * pixelsPerSecond,
        });
      }
    }
  }

  // Format time for display
  const formatTime = (seconds) => {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    if (mins === 0) return `${secs}s`;
    if (secs === 0) return `${mins}m`;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  // Handle click on ruler to seek
  const handleClick = useCallback((e) => {
    if (!rulerRef.current || !onSeek) return;
    const rect = rulerRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const time = Math.max(0, Math.min(x / pixelsPerSecond, duration));
    onSeek(time);
  }, [pixelsPerSecond, duration, onSeek]);

  return (
    <div className="flex border-b border-gray-600 bg-gray-800">
      {/* Track label spacer */}
      <div className="flex-shrink-0 w-14 border-r border-gray-700" />

      {/* Ruler area - click to seek */}
      <div
        ref={rulerRef}
        className="relative h-6 bg-gray-850 cursor-pointer"
        style={{ minWidth: totalWidth }}
        onClick={handleClick}
      >
        {/* Minor ticks */}
        {minorTicks.map(tick => (
          <div
            key={`minor-${tick.time}`}
            className="absolute top-3 w-px h-3 bg-gray-600"
            style={{ left: `${tick.x}px` }}
          />
        ))}

        {/* Major ticks with labels */}
        {ticks.map(tick => (
          <div
            key={`major-${tick.time}`}
            className="absolute"
            style={{ left: `${tick.x}px` }}
          >
            {/* Tick line */}
            <div
              className={`w-px ${tick.isMajor ? 'h-6 bg-gray-500' : 'h-4 mt-2 bg-gray-600'}`}
            />
            {/* Label */}
            <span
              className="absolute top-0 text-[10px] text-gray-400 whitespace-nowrap"
              style={{
                left: '2px',
                transform: tick.time === 0 ? 'none' : 'translateX(-50%)',
                marginLeft: tick.time === 0 ? '0' : '0',
              }}
            >
              {formatTime(tick.time)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
