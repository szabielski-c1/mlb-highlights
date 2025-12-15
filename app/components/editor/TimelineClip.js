'use client';

import { useState, useCallback, useRef, useMemo, useEffect } from 'react';
import { generateThumbnail, generateFilmstrip } from './utils/thumbnails';

// Deterministic pseudo-random number generator based on seed
function seededRandom(seed) {
  const x = Math.sin(seed * 9999) * 10000;
  return x - Math.floor(x);
}

/**
 * TimelineClip - A single clip on the timeline
 *
 * Features:
 * - Positioned based on startTime
 * - Width based on duration
 * - Draggable edges for trimming
 * - Click to select
 */
export default function TimelineClip({
  clip,
  pixelsPerSecond,
  isSelected,
  onSelect,
  onTrim,
  trackHeight,
  isAudioTrack,
}) {
  const [isDragging, setIsDragging] = useState(false);
  const [dragEdge, setDragEdge] = useState(null); // 'left' or 'right'
  const [thumbnails, setThumbnails] = useState([]);
  const [thumbnailLoading, setThumbnailLoading] = useState(false);
  const clipRef = useRef(null);

  // Calculate position and width
  const left = clip.startTime * pixelsPerSecond;
  const width = clip.duration * pixelsPerSecond;

  // Generate stable waveform heights based on clip ID
  const waveformBars = useMemo(() => {
    const barCount = Math.floor(width / 3);
    // Create a simple hash from clip.id for seeding
    const clipHash = clip.id.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0);
    return Array.from({ length: barCount }).map((_, i) => {
      const height = 20 + seededRandom(clipHash + i) * 60;
      return height;
    });
  }, [clip.id, width]);

  // Generate thumbnails for video clips (filmstrip view)
  useEffect(() => {
    // Only generate thumbnails for video clips with a source URL
    if (isAudioTrack || !clip.sourceUrl || clip.type === 'transition') {
      setThumbnails([]);
      return;
    }

    // Calculate how many thumbnails to show based on width
    const thumbWidth = 60; // Width of each thumbnail
    const thumbCount = Math.max(1, Math.floor(width / thumbWidth));

    // Don't generate if clip is too narrow
    if (width < 30) {
      setThumbnails([]);
      return;
    }

    setThumbnailLoading(true);

    const sourceStart = clip.sourceStart || 0;
    const sourceEnd = clip.sourceEnd || clip.duration;

    generateFilmstrip(clip.sourceUrl, sourceStart, sourceEnd, thumbCount, {
      width: thumbWidth,
      height: 34,
      quality: 0.6,
    })
      .then((thumbs) => {
        setThumbnails(thumbs.filter(Boolean)); // Filter out failed thumbnails
        setThumbnailLoading(false);
      })
      .catch(() => {
        setThumbnails([]);
        setThumbnailLoading(false);
      });
  }, [clip.sourceUrl, clip.sourceStart, clip.sourceEnd, clip.duration, clip.type, width, isAudioTrack]);

  // Handle edge drag start
  const handleEdgeDragStart = useCallback((edge, e) => {
    e.stopPropagation();
    e.preventDefault();
    setIsDragging(true);
    setDragEdge(edge);

    const startX = e.clientX;
    const startTime = edge === 'left' ? clip.startTime : clip.startTime + clip.duration;

    const handleMouseMove = (moveEvent) => {
      const deltaX = moveEvent.clientX - startX;
      const deltaTime = deltaX / pixelsPerSecond;
      const newTime = Math.max(0, startTime + deltaTime);
      onTrim(edge, newTime);
    };

    const handleMouseUp = () => {
      setIsDragging(false);
      setDragEdge(null);
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
  }, [clip, pixelsPerSecond, onTrim]);

  // Clip colors based on type
  const getClipColor = () => {
    if (clip.color) return clip.color;
    switch (clip.type) {
      case 'title-card': return 'bg-purple-600';
      case 'transition': return 'bg-orange-500';
      case 'video': return 'bg-blue-600';
      case 'audio': return 'bg-green-700';
      case 'text': return 'bg-yellow-600';
      default: return 'bg-gray-600';
    }
  };

  return (
    <div
      ref={clipRef}
      onClick={onSelect}
      className={`absolute top-1 bottom-1 rounded cursor-pointer transition-all ${getClipColor()} ${
        isSelected ? 'ring-2 ring-white ring-offset-1 ring-offset-gray-900' : 'hover:brightness-110'
      }`}
      style={{
        left: `${left}px`,
        width: `${Math.max(width, 4)}px`, // Minimum 4px width
      }}
    >
      {/* Left trim handle */}
      <div
        onMouseDown={(e) => handleEdgeDragStart('left', e)}
        className={`absolute left-0 top-0 bottom-0 w-2 cursor-ew-resize hover:bg-white/30 ${
          dragEdge === 'left' ? 'bg-white/50' : ''
        }`}
      />

      {/* Clip content */}
      <div className="px-2 py-1 overflow-hidden h-full flex items-center relative">
        {/* Thumbnail filmstrip background for video clips */}
        {!isAudioTrack && thumbnails.length > 0 && (
          <div className="absolute inset-0 flex overflow-hidden opacity-50">
            {thumbnails.map((thumb, i) => (
              <img
                key={i}
                src={thumb}
                alt=""
                className="h-full object-cover flex-shrink-0"
                style={{ width: `${100 / thumbnails.length}%` }}
                draggable={false}
              />
            ))}
          </div>
        )}

        {/* Thumbnail loading indicator */}
        {!isAudioTrack && thumbnailLoading && thumbnails.length === 0 && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/20">
            <div className="w-3 h-3 border border-white/40 border-t-white/80 rounded-full animate-spin" />
          </div>
        )}

        {/* Clip label (on top of thumbnails) */}
        {!isAudioTrack && width > 40 && (
          <span className="text-xs text-white truncate font-medium relative z-10 drop-shadow-md">
            {clip.label}
          </span>
        )}

        {/* Audio waveform */}
        {isAudioTrack && (
          <div className="w-full h-full flex items-center">
            {/* Placeholder waveform - will be replaced with actual waveform */}
            <div className="w-full h-3/4 flex items-center gap-px">
              {waveformBars.map((height, i) => (
                <div
                  key={i}
                  className="w-0.5 bg-green-400/60 rounded-full"
                  style={{
                    height: `${height}%`,
                  }}
                />
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Right trim handle */}
      <div
        onMouseDown={(e) => handleEdgeDragStart('right', e)}
        className={`absolute right-0 top-0 bottom-0 w-2 cursor-ew-resize hover:bg-white/30 ${
          dragEdge === 'right' ? 'bg-white/50' : ''
        }`}
      />

      {/* Duration tooltip on hover */}
      {width > 30 && (
        <div className="absolute bottom-0 right-1 text-[10px] text-white/60">
          {clip.duration.toFixed(1)}s
        </div>
      )}
    </div>
  );
}
