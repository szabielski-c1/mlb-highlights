'use client';

import { useState, useCallback, useRef } from 'react';

/**
 * Playhead - The vertical line indicating current playback position
 *
 * Features:
 * - Draggable to scrub through timeline
 * - Shows timecode on hover
 */
export default function Playhead({
  position,
  pixelsPerSecond,
  onDrag,
}) {
  const [isDragging, setIsDragging] = useState(false);
  const playheadRef = useRef(null);

  // Calculate pixel position (add 56px for track label width)
  const left = position * pixelsPerSecond + 56;

  // Handle drag
  const handleMouseDown = useCallback((e) => {
    e.preventDefault();
    setIsDragging(true);

    const handleMouseMove = (moveEvent) => {
      // Get position relative to timeline (subtract track label width)
      const rect = playheadRef.current?.parentElement?.getBoundingClientRect();
      if (!rect) return;

      const x = moveEvent.clientX - rect.left - 56; // Account for track label
      const newTime = Math.max(0, x / pixelsPerSecond);
      onDrag(newTime);
    };

    const handleMouseUp = () => {
      setIsDragging(false);
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
  }, [pixelsPerSecond, onDrag]);

  // Format timecode for tooltip
  const formatTimecode = (seconds) => {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    const frames = Math.floor((seconds % 1) * 30);
    return `${mins}:${secs.toString().padStart(2, '0')}:${frames.toString().padStart(2, '0')}`;
  };

  return (
    <div
      ref={playheadRef}
      className="absolute top-0 bottom-0 z-20 pointer-events-none"
      style={{ left: `${left}px` }}
    >
      {/* Playhead line */}
      <div className="absolute top-0 bottom-0 w-px bg-red-500" />

      {/* Draggable handle at top */}
      <div
        onMouseDown={handleMouseDown}
        className={`absolute -top-0 -left-2 w-4 h-4 pointer-events-auto cursor-ew-resize ${
          isDragging ? 'scale-125' : ''
        }`}
      >
        {/* Triangle head */}
        <div
          className="w-0 h-0 mx-auto"
          style={{
            borderLeft: '6px solid transparent',
            borderRight: '6px solid transparent',
            borderTop: '8px solid #ef4444',
          }}
        />
      </div>

      {/* Timecode tooltip when dragging */}
      {isDragging && (
        <div className="absolute -top-7 left-1/2 -translate-x-1/2 px-2 py-0.5 bg-red-500 text-white text-xs rounded whitespace-nowrap font-mono">
          {formatTimecode(position)}
        </div>
      )}
    </div>
  );
}
