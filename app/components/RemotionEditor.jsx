'use client';

import { Player } from '@remotion/player';
import { useRef, useState, useMemo, useCallback, useEffect } from 'react';
import { HighlightVideo, calculateTotalDuration } from '../remotion/HighlightVideo';

const FPS = 30;
const TRANSITION_FRAMES = 10;

/**
 * Timeline editor component using Remotion Player for preview
 *
 * @param {Object} props
 * @param {Array} props.clips - Array of clip objects
 * @param {Function} props.onClipsChange - Callback when clips are reordered or modified
 * @param {Function} props.onRenderRequest - Callback to trigger FFmpeg render
 * @param {boolean} props.isGenerating - Whether video is currently being generated
 */
export default function RemotionEditor({ clips, onClipsChange, onRenderRequest, isGenerating }) {
  const playerRef = useRef(null);
  const [currentFrame, setCurrentFrame] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [selectedClipIndex, setSelectedClipIndex] = useState(null);
  const [draggedIndex, setDraggedIndex] = useState(null);

  // Calculate total duration
  const totalDurationFrames = useMemo(() => {
    return calculateTotalDuration(clips, FPS, TRANSITION_FRAMES);
  }, [clips]);

  // Calculate clip frame positions for timeline
  const clipPositions = useMemo(() => {
    const positions = [];
    let currentFramePos = 0;

    for (let i = 0; i < clips.length; i++) {
      const clip = clips[i];
      const clipDuration = clip.endTime - clip.startTime;
      const durationFrames = Math.round(clipDuration * FPS);

      positions.push({
        clip,
        startFrame: currentFramePos,
        durationFrames,
        index: i
      });

      currentFramePos += durationFrames;

      // Subtract transition overlap (only between regular play clips)
      if (i < clips.length - 1) {
        const nextClip = clips[i + 1];
        const isPlayClip = !clip.isTransition && !clip.isTitleCard;
        const nextIsPlayClip = !nextClip.isTransition && !nextClip.isTitleCard;
        if (isPlayClip && nextIsPlayClip) {
          currentFramePos -= TRANSITION_FRAMES;
        }
      }
    }

    return positions;
  }, [clips]);

  // Update frame tracking
  useEffect(() => {
    const player = playerRef.current;
    if (!player) return;

    const onFrameUpdate = (e) => {
      setCurrentFrame(e.detail.frame);
    };

    const onPlay = () => setIsPlaying(true);
    const onPause = () => setIsPlaying(false);

    player.addEventListener('frameupdate', onFrameUpdate);
    player.addEventListener('play', onPlay);
    player.addEventListener('pause', onPause);

    return () => {
      player.removeEventListener('frameupdate', onFrameUpdate);
      player.removeEventListener('play', onPlay);
      player.removeEventListener('pause', onPause);
    };
  }, []);

  // Seek to clip start when clicked
  const handleClipClick = useCallback((index) => {
    const position = clipPositions[index];
    if (position && playerRef.current) {
      playerRef.current.seekTo(position.startFrame);
      setSelectedClipIndex(index);
    }
  }, [clipPositions]);

  // Find which clip is currently playing
  const currentClipIndex = useMemo(() => {
    for (let i = clipPositions.length - 1; i >= 0; i--) {
      if (currentFrame >= clipPositions[i].startFrame) {
        return i;
      }
    }
    return 0;
  }, [currentFrame, clipPositions]);

  // Drag and drop handlers for reordering
  const handleDragStart = (e, index) => {
    setDraggedIndex(index);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragOver = (e, index) => {
    e.preventDefault();
    if (draggedIndex === null || draggedIndex === index) return;
  };

  const handleDrop = (e, dropIndex) => {
    e.preventDefault();
    if (draggedIndex === null || draggedIndex === dropIndex) {
      setDraggedIndex(null);
      return;
    }

    const newClips = [...clips];
    const [draggedClip] = newClips.splice(draggedIndex, 1);
    newClips.splice(dropIndex, 0, draggedClip);

    onClipsChange(newClips);
    setDraggedIndex(null);
  };

  const handleDragEnd = () => {
    setDraggedIndex(null);
  };

  // Remove clip
  const handleRemoveClip = (index) => {
    const newClips = clips.filter((_, i) => i !== index);
    onClipsChange(newClips);
    setSelectedClipIndex(null);
  };

  // Format time display
  const formatTime = (frames) => {
    const seconds = frames / FPS;
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    const ms = Math.floor((seconds % 1) * 10);
    return `${mins}:${secs.toString().padStart(2, '0')}.${ms}`;
  };

  if (!clips || clips.length === 0) {
    return (
      <div className="bg-gray-900 rounded-lg p-6 text-center">
        <div className="text-gray-400 mb-2">No clips to preview</div>
        <div className="text-gray-500 text-sm">Select plays and transcribe them to see the timeline editor</div>
      </div>
    );
  }

  return (
    <div className="bg-gray-900 rounded-lg overflow-hidden">
      {/* Video Preview */}
      <div className="aspect-video bg-black relative">
        <Player
          ref={playerRef}
          component={HighlightVideo}
          inputProps={{
            clips,
            transitionDurationFrames: TRANSITION_FRAMES
          }}
          durationInFrames={totalDurationFrames}
          compositionWidth={1920}
          compositionHeight={1080}
          fps={FPS}
          controls
          style={{ width: '100%', height: '100%' }}
          clickToPlay
          doubleClickToFullscreen
          spaceKeyToPlayOrPause
          acknowledgeRemotionLicense
        />

        {/* Current time overlay */}
        <div className="absolute top-3 left-3 bg-black/70 px-2 py-1 rounded text-sm font-mono text-white">
          {formatTime(currentFrame)} / {formatTime(totalDurationFrames)}
        </div>
      </div>

      {/* Timeline */}
      <div className="p-4 bg-gray-800/50">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-medium text-gray-300">Timeline</h3>
          <div className="text-xs text-gray-500">
            {clips.length} clip{clips.length !== 1 ? 's' : ''} • {(totalDurationFrames / FPS).toFixed(1)}s total
          </div>
        </div>

        {/* Timeline track - uses absolute positioning to match frame positions exactly */}
        <div className="relative bg-gray-900 rounded-lg overflow-x-auto" style={{ height: '100px' }}>
          {/* Clips - positioned absolutely based on frame positions */}
          <div className="relative h-full" style={{ minWidth: '100%' }}>
            {clips.map((clip, index) => {
              const position = clipPositions[index];
              const leftPercent = (position.startFrame / totalDurationFrames) * 100;
              const widthPercent = (position.durationFrames / totalDurationFrames) * 100;
              const isCurrentClip = index === currentClipIndex;
              const isSelected = index === selectedClipIndex;
              const isDragging = index === draggedIndex;

              // Determine clip type for styling
              const isTitleCard = clip.isTitleCard;
              const isInningTransition = clip.isTransition;
              const isPlayClip = !isTitleCard && !isInningTransition;

              return (
                <div
                  key={clip.id || `clip-${index}`}
                  draggable={isPlayClip}
                  onDragStart={(e) => handleDragStart(e, index)}
                  onDragOver={(e) => handleDragOver(e, index)}
                  onDrop={(e) => handleDrop(e, index)}
                  onDragEnd={handleDragEnd}
                  onClick={() => handleClipClick(index)}
                  className={`
                    absolute top-2 bottom-2 rounded cursor-pointer transition-all
                    ${isTitleCard
                      ? 'bg-amber-600/40 border border-amber-500/50'
                      : isInningTransition
                        ? 'bg-purple-600/40 border border-purple-500/50'
                        : 'bg-blue-600/40 border border-blue-500/50'
                    }
                    ${isCurrentClip ? 'ring-2 ring-yellow-400' : ''}
                    ${isSelected ? 'ring-2 ring-white' : ''}
                    ${isDragging ? 'opacity-50' : ''}
                    ${isPlayClip ? 'hover:bg-blue-600/60' : ''}
                  `}
                  style={{
                    left: `${leftPercent}%`,
                    width: `${Math.max(widthPercent, 2)}%`,
                  }}
                >
                  {/* Clip content */}
                  <div className="p-2 flex flex-col justify-between h-full w-full overflow-hidden">
                    <div className="flex items-start justify-between">
                      <span className="text-xs font-medium text-white truncate">
                        {isTitleCard ? (
                          <span className="text-amber-300">Title</span>
                        ) : isInningTransition ? (
                          <span className="text-purple-300">{clip.transitionKey}</span>
                        ) : (
                          `Clip ${index + 1}`
                        )}
                      </span>
                      {isPlayClip && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleRemoveClip(index);
                          }}
                          className="text-gray-400 hover:text-red-400 text-xs ml-1"
                          title="Remove clip"
                        >
                          ×
                        </button>
                      )}
                    </div>
                    <div className="text-xs text-gray-400">
                      {(clip.endTime - clip.startTime).toFixed(1)}s
                    </div>
                  </div>

                  {/* Transition indicator - show crossfade between regular play clips only */}
                  {isPlayClip && index < clips.length - 1 && !clips[index + 1].isTransition && !clips[index + 1].isTitleCard && (
                    <div
                      className="absolute -right-1 top-1/2 -translate-y-1/2 w-2 h-2 bg-green-500 rounded-full z-10"
                      title="Crossfade transition"
                    />
                  )}
                </div>
              );
            })}

            {/* Progress indicator - now inside the same container as clips */}
            <div
              className="absolute top-0 bottom-0 w-0.5 bg-red-500 z-20 pointer-events-none"
              style={{
                left: `${(currentFrame / totalDurationFrames) * 100}%`
              }}
            />
          </div>
        </div>

        {/* Legend */}
        <div className="flex items-center gap-4 mt-3 text-xs text-gray-500 flex-wrap">
          <div className="flex items-center gap-1">
            <div className="w-3 h-3 bg-amber-600/40 rounded" />
            <span>Title card</span>
          </div>
          <div className="flex items-center gap-1">
            <div className="w-3 h-3 bg-blue-600/40 rounded" />
            <span>Play clip</span>
          </div>
          <div className="flex items-center gap-1">
            <div className="w-3 h-3 bg-purple-600/40 rounded" />
            <span>Inning transition</span>
          </div>
          <div className="flex items-center gap-1">
            <div className="w-2 h-2 bg-green-500 rounded-full" />
            <span>Crossfade</span>
          </div>
          <div className="flex items-center gap-1">
            <div className="w-3 h-0.5 bg-red-500" />
            <span>Playhead</span>
          </div>
        </div>
      </div>

      {/* Actions */}
      <div className="p-4 border-t border-gray-700">
        <button
          onClick={onRenderRequest}
          disabled={isGenerating || clips.length === 0}
          className={`
            w-full py-3 rounded-lg font-medium transition-colors
            ${isGenerating
              ? 'bg-gray-600 text-gray-400 cursor-not-allowed'
              : 'bg-green-600 hover:bg-green-700 text-white'
            }
          `}
        >
          {isGenerating ? (
            <span className="flex items-center justify-center gap-2">
              <svg className="animate-spin h-5 w-5" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
              </svg>
              Rendering...
            </span>
          ) : (
            'Render Final Video'
          )}
        </button>
        <p className="text-center text-xs text-gray-500 mt-2">
          Drag clips to reorder • Click to seek • Uses FFmpeg for final render
        </p>
      </div>
    </div>
  );
}
