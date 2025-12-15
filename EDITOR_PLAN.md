# Custom NLE Video Editor Plan

## Overview

Build a Premiere-like video editor component integrated into the existing MLB highlights app, extending the current **rundown mode** workflow. Each game will have its own timeline that persists. The editor combines:

1. **Descript-style transcript editing** - Text selection drives clip in/out points (already built in TranscriptEditor)
2. **Premiere-style timeline** - Visual multi-track editing with drag/drop
3. **Two-way sync** - Changes in transcript update timeline, changes in timeline update transcript selection

The key insight: **the transcript IS the timeline**. When you highlight words in the transcript, those become the in/out points on the timeline. When you drag clip edges on the timeline, the transcript selection updates accordingly.

## Integration with Rundown Mode

The editor extends the existing UnifiedPlayList rundown workflow:

### Current Rundown Flow (Keep)
1. User selects plays from game
2. Each play is transcribed
3. User highlights words in TranscriptEditor to set in/out points
4. Inning transitions are toggled on/off
5. Generate video with ffmpeg

### New Timeline Flow (Add)
1. Same play selection and transcription
2. **NEW**: Visual timeline shows clips as they'll appear in final video
3. **Two-way sync**:
   - Edit transcript → timeline updates clip boundaries
   - Drag timeline clip edges → transcript selection updates
4. Additional editing: reorder clips, add text overlays, adjust audio
5. Generate video (same ffmpeg pipeline)

## Core Features

### 1. Timeline with Multiple Tracks
- **V1 (bottom)**: Play clips - main game footage (from rundown selection)
- **V2 (middle)**: B-roll - replacement footage that covers V1
- **V3 (top)**: Graphics - title cards, inning transitions, text overlays
- **A1**: Audio track with waveform visualization + volume keyframes
- Horizontal scrolling timeline at bottom of screen
- Zoom in/out (keyboard: +/-, scroll wheel)
- Timecode ruler showing minutes:seconds:frames
- **Clips auto-populate from rundown selection**

### 2. Video Preview
- Large preview panel above timeline
- Play/pause, frame forward/back
- Playhead synced to timeline position
- Scrubbing by dragging playhead

### 3. Clip Operations
- Drag clips from source panel to timeline
- Drag to reorder clips within a track
- **Drag clip edges to trim in/out points → syncs to transcript selection**
- Ripple delete (shift clips left when removing)
- Split clip at playhead (S key)
- Delete selected clip (Delete/Backspace)

### 3a. Descript-Style Transcript ↔ Timeline Sync

This is the key feature that makes the editor powerful:

**Transcript → Timeline:**
- When user selects/deselects words in TranscriptEditor
- Timeline clip automatically updates its in/out points
- Visual feedback shows clip shrinking/growing in real-time

**Timeline → Transcript:**
- When user drags clip edge on timeline
- Find the word boundaries closest to the new time
- Update transcript selection to match
- TranscriptEditor highlights update accordingly

**Implementation:**
```javascript
// Each clip stores both representations:
clip = {
  id: "656941-1-bottom-9",
  // Timeline representation (in seconds from start of composition)
  timelineStart: 45.2,
  timelineDuration: 12.5,

  // Source representation (in seconds within source video)
  sourceStart: 2.1,    // First selected word start time
  sourceEnd: 14.6,     // Last selected word end time

  // Transcript link
  transcriptId: "656941-1-bottom-9",  // Links to transcriptData
  selectedSegmentIndices: [0, 1, 2, 5, 6, 7, 8],  // Which segments selected
}

// When transcript changes:
onTranscriptSelectionChange(clipId, newSegmentIndices) {
  const segments = getSegmentsForClip(clipId);
  const timeRanges = getTimeRangesFromSelection(segments, newSegmentIndices);
  const newDuration = sumDurations(timeRanges);
  updateClipDuration(clipId, newDuration);
  // Timeline re-renders with new clip size
}

// When timeline edge dragged:
onClipEdgeDrag(clipId, newSourceEnd) {
  const segments = getSegmentsForClip(clipId);
  // Find segment index closest to newSourceEnd
  const newLastSegment = findSegmentAtTime(segments, newSourceEnd);
  // Update selection to include all segments up to that point
  updateTranscriptSelection(clipId, newLastSegment);
}
```

### 4. Audio Features
- Waveform visualization for each clip
- Audio rubberbanding (keyframes for volume)
- Click to add volume keypoint
- Drag keypoints up/down to adjust level
- Visual feedback showing volume curve

### 5. Basic Text/Titles
- Add text overlay on V3 track
- Font, size, color selection
- Position (lower third, center, custom)
- Duration control
- Fade in/out options

### 6. Transitions
- Dissolve between clips (already implemented in ffmpeg)
- Hard cut (no transition)
- Visual indicator on timeline where transitions occur

### 7. Export
- Uses existing ffmpeg pipeline
- Progress indicator during render
- Download final MP4

## UI Layout (Premiere + Descript hybrid)

The layout shows the **transcript panel** (Descript-style) alongside the **timeline** (Premiere-style), with both synced:

```
┌─────────────────────────────────────────────────────────────────────────────┐
│  [Game: NYY @ BOS]                              [Zoom: 100%]  [Export]      │
├─────────────────────────────────────┬───────────────────────────────────────┤
│                                     │                                       │
│       Video Preview                 │     Transcript Panel (Descript)       │
│       (16:9 aspect)                 │     ┌─────────────────────────────┐   │
│                                     │     │ ▸ Clip 1: Smith HR          │   │
│       [   advancement.png  ]        │     │   "And Smith drives one     │   │
│                                     │     │   deep to left field, that  │   │
│                                     │     │   ball is GONE! A three-run │   │
│                                     │     │   homer puts the Yankees..."│   │
│                                     │     ├─────────────────────────────┤   │
│                                     │     │ ▸ Clip 2: Jones Double      │   │
│                                     │     │   "Jones lines it into the  │   │
├─────────────────────────────────────┤     │   gap, he's going for two!  │   │
│  [◀◀] [▶] [▶▶] [Split] [+ Text]    │     │   Safe at second..."        │   │
└─────────────────────────────────────┴───────────────────────────────────────┤
│  00:00    00:30    01:00    01:30    02:00    02:30    03:00   (ruler)      │
├─────────────────────────────────────────────────────────────────────────────┤
│  V3 │ [Title]    [Bot 3]                    [Bot 5]      [Lower Third]     │
├─────────────────────────────────────────────────────────────────────────────┤
│  V2 │                                                                       │
├─────────────────────────────────────────────────────────────────────────────┤
│  V1 │ [████ Clip 1 ████] [██████ Clip 2 ██████] [███ Clip 3 ███]           │
├─────────────────────────────────────────────────────────────────────────────┤
│  A1 │ ∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿ ∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿ ∿∿∿∿∿∿∿∿∿∿∿∿∿∿               │
│     │ ●───────●             ●───●                    (volume keyframes)     │
└─────────────────────────────────────────────────────────────────────────────┘

Key interactions:
• Click clip in timeline → scrolls transcript panel to that clip, highlights it
• Edit transcript selection → clip on timeline grows/shrinks in real-time
• Drag clip edge on timeline → transcript selection updates to match
• Click word in transcript → playhead jumps to that time
```

### Transcript Panel Behavior

The transcript panel shows all selected plays in rundown order:
- Each play is collapsible (click to expand/collapse)
- Selected clip is highlighted with blue border
- Words are selectable (green = included, strikethrough = excluded)
- Gap indicators (_) show silence that can be included/excluded
- Editing selection immediately updates the timeline clip duration

## Technical Implementation

### Component Structure

```
app/
├── components/
│   └── editor/
│       ├── VideoEditor.js         # Main editor container
│       ├── Timeline.js            # Timeline component with tracks
│       ├── TimelineTrack.js       # Single track (V1, V2, V3, A1)
│       ├── TimelineClip.js        # Draggable clip on timeline
│       ├── TimelineRuler.js       # Timecode ruler
│       ├── Playhead.js            # Playhead indicator
│       ├── Preview.js             # Video preview panel
│       ├── SourceBrowser.js       # Available clips panel
│       ├── Waveform.js            # Audio waveform visualization
│       ├── VolumeKeyframes.js     # Audio rubberbanding UI
│       ├── TextOverlay.js         # Text/title editor
│       └── Toolbar.js             # Editor controls
├── api/
│   └── editor/
│       ├── save-timeline/route.js # Save timeline state
│       ├── load-timeline/route.js # Load timeline state
│       ├── waveform/route.js      # Generate waveform data
│       └── render/route.js        # Render final video
└── lib/
    └── editor/
        ├── timeline-state.js      # Timeline state management
        ├── waveform-generator.js  # FFmpeg waveform extraction
        └── render-timeline.js     # Convert timeline to ffmpeg commands
```

### State Structure

```javascript
{
  gamePk: "776878",
  duration: 180.5,  // Total duration in seconds
  zoom: 1.0,        // Timeline zoom level
  playhead: 45.2,   // Current position in seconds
  isPlaying: false,

  tracks: {
    v3: {
      name: "Graphics",
      clips: [
        {
          id: "title-1",
          type: "title-card",
          startTime: 0,
          duration: 1.5,
          source: { url: "...", startTime: 0, endTime: 1.5 }
        },
        {
          id: "text-1",
          type: "text",
          startTime: 30,
          duration: 3,
          text: "Bottom 3rd",
          style: { position: "lower-third", fontSize: 48 }
        }
      ]
    },
    v2: {
      name: "B-Roll",
      clips: []
    },
    v1: {
      name: "Plays",
      clips: [
        {
          id: "clip-1",
          type: "video",
          startTime: 1.5,
          duration: 28.5,
          source: {
            url: "https://...",
            startTime: 2.1,   // In-point in source
            endTime: 30.6     // Out-point in source
          }
        }
      ]
    },
    a1: {
      name: "Audio",
      volumeKeyframes: [
        { time: 0, volume: 1.0 },
        { time: 10, volume: 0.3 },  // Duck for narration
        { time: 15, volume: 1.0 }
      ]
    }
  }
}
```

### Waveform Generation

Use ffmpeg to extract audio peaks for visualization:

```bash
ffmpeg -i input.mp4 -filter_complex \
  "showwavespic=s=1920x120:colors=white" \
  -frames:v 1 waveform.png
```

Or for data (peaks array):
```bash
ffmpeg -i input.mp4 -ac 1 -filter:a aresample=8000 -f f32le - | \
  node scripts/extract-peaks.js
```

### Integration with Existing Code

1. **Replace UnifiedPlayList** in editor mode with VideoEditor component
2. **Reuse existing video proxy** for clip playback
3. **Reuse existing ffmpeg pipeline** for final render
4. **Store timeline state** per game in localStorage + optional server backup

### Keyboard Shortcuts (Premiere-like)

| Key | Action |
|-----|--------|
| Space | Play/Pause |
| J | Play reverse |
| K | Stop |
| L | Play forward (press again for 2x, 4x) |
| Left/Right | Previous/Next frame |
| Home/End | Go to start/end |
| I | Set in-point |
| O | Set out-point |
| S | Split clip at playhead |
| Delete | Delete selected |
| Cmd/Ctrl+Z | Undo |
| Cmd/Ctrl+Shift+Z | Redo |
| +/- | Zoom in/out |
| \ | Fit timeline to window |

## Implementation Phases

### Phase 1: Core Timeline + Rundown Integration
1. Create VideoEditor component that wraps existing UnifiedPlayList
2. Add timeline view below the transcript/play list
3. Auto-populate timeline from rundown selection (selectedKeys + transcriptData)
4. Basic timeline with V1 track showing clips at correct positions
5. Implement timecode ruler and static playhead

### Phase 2: Transcript ↔ Timeline Sync (Key Feature)
1. When transcriptData changes, recalculate clip durations on timeline
2. Make clips on timeline show correct width based on selected word duration
3. Add click-to-select: click timeline clip → highlight in transcript panel
4. Wire up the two-way binding architecture

### Phase 3: Interactive Timeline
1. Draggable playhead with scrubbing
2. Zoom controls (+/- and fit-to-window)
3. Horizontal scroll for long timelines
4. Click on timeline to move playhead

### Phase 4: Video Preview Sync
1. Video preview shows frame at playhead position
2. Play button plays from playhead, updates playhead position
3. Click word in transcript → playhead jumps to that time
4. Frame forward/back controls

### Phase 5: Timeline Editing
1. **Drag clip edges to trim** → updates transcript selection (key feature!)
2. Drag to reorder clips on V1
3. Add transitions on V3 (from inning transition toggles)
4. Split clip at playhead
5. Delete clip (removes from selectedKeys)

### Phase 6: Audio Features
1. Generate waveform data (ffmpeg audiowaveform or peaks.js)
2. Render waveforms on A1 track under each clip
3. Volume keyframe UI (click to add point, drag to adjust)
4. Store keyframes in timeline state

### Phase 7: Text/Graphics
1. Add text overlay button → creates text clip on V3
2. Text editor: content, font, size, color, position
3. Lower-third preset, center preset
4. Fade in/out timing

### Phase 8: Export & Polish
1. Render progress UI (reuse existing generation UI)
2. Convert timeline state to ffmpeg commands
3. Handle text rendering with ffmpeg drawtext filter
4. Keyboard shortcuts
5. Undo/redo system

## Dependencies

- **React DnD** or **@dnd-kit**: Drag and drop for clips
- **wavesurfer.js** (optional): Audio waveform visualization
- Existing: Tailwind CSS, ffmpeg, Next.js

## File Storage

Timeline state stored in:
- `localStorage` for quick access: `timeline_${gamePk}`
- `data/timelines/${gamePk}.json` for persistence

## Risk Considerations

1. **Performance**: Large timelines with many clips may be slow
   - Mitigation: Virtual scrolling, only render visible clips

2. **Waveform generation**: Can be slow for long clips
   - Mitigation: Generate on-demand, cache results

3. **Preview sync**: Browser video seeking may not be frame-accurate
   - Mitigation: Use requestVideoFrameCallback where available

4. **Mobile**: Touch interactions for timeline editing are complex
   - Mitigation: Desktop-first, basic mobile support later
