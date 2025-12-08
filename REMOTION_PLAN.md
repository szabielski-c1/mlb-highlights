# Plan: Add Remotion Video Editor Interface

## Overview

This plan adds Remotion as an alternative video editing interface alongside the existing FFmpeg-based generation. Users will be able to **preview and edit their highlight video visually in the browser** before rendering the final output.

## Architecture Decision

### Two-Phase Approach

**Phase 1: Remotion Player (Preview/Edit Interface)**
- Add a visual timeline editor using `@remotion/player`
- Preview clips, transitions, and timing in real-time
- Drag-and-drop reordering, trim adjustments
- Works entirely in the browser (no server rendering needed for preview)

**Phase 2: Remotion Renderer (Optional)**
- Keep FFmpeg as the primary render engine (reliable, fast, no cloud dependency)
- Optionally add `@remotion/renderer` for server-side rendering
- Could add Remotion Lambda for cloud rendering at scale in the future

### Why This Approach?

| Approach | Pros | Cons |
|----------|------|------|
| **Remotion Player + FFmpeg render** | Fast preview, reliable render, no cloud costs | Two systems to maintain |
| **Full Remotion (Player + Renderer)** | Single system, React-based | Next.js bundler issues, heavier setup |
| **Remotion Lambda** | Scalable cloud rendering | AWS costs, complexity |

**Recommended: Phase 1 first** - The visual editor is the main value-add. FFmpeg already works well for rendering.

---

## Phase 1: Remotion Player Integration

### 1.1 Install Dependencies

```bash
npm install remotion @remotion/player @remotion/transitions
```

### 1.2 Create Remotion Composition Components

Create a new directory for Remotion compositions:

```
app/
├── remotion/
│   ├── HighlightVideo.tsx      # Main composition
│   ├── PlayClip.tsx            # Single play clip component
│   ├── InningTransition.tsx    # Inning transition component
│   ├── TextOverlay.tsx         # Optional: player names, scores
│   └── index.ts                # Exports
```

#### HighlightVideo.tsx (Main Composition)

```tsx
import { AbsoluteFill, OffthreadVideo, Audio } from 'remotion';
import { TransitionSeries, linearTiming } from '@remotion/transitions';
import { fade } from '@remotion/transitions/fade';

interface PlayClipData {
  id: string;
  videoUrl: string;
  startTime: number;     // seconds
  endTime: number;       // seconds
  isTransition?: boolean;
  transitionKey?: string;
}

interface HighlightVideoProps {
  clips: PlayClipData[];
  fps: number;
  transitionDurationFrames: number;
}

export const HighlightVideo: React.FC<HighlightVideoProps> = ({
  clips,
  fps,
  transitionDurationFrames
}) => {
  return (
    <AbsoluteFill style={{ backgroundColor: 'black' }}>
      <TransitionSeries>
        {clips.map((clip, index) => {
          const durationFrames = Math.round((clip.endTime - clip.startTime) * fps);

          return (
            <React.Fragment key={clip.id}>
              <TransitionSeries.Sequence durationInFrames={durationFrames}>
                <OffthreadVideo
                  src={clip.videoUrl}
                  startFrom={Math.round(clip.startTime * fps)}
                />
              </TransitionSeries.Sequence>

              {/* Add transition between clips (not after last clip, not around inning transitions) */}
              {index < clips.length - 1 && !clip.isTransition && !clips[index + 1].isTransition && (
                <TransitionSeries.Transition
                  timing={linearTiming({ durationInFrames: transitionDurationFrames })}
                  presentation={fade()}
                />
              )}
            </React.Fragment>
          );
        })}
      </TransitionSeries>
    </AbsoluteFill>
  );
};
```

### 1.3 Create RemotionEditor Component

```
app/components/RemotionEditor.tsx
```

This component wraps the Remotion Player with editing controls:

```tsx
'use client';

import { Player, PlayerRef } from '@remotion/player';
import { useRef, useState, useMemo } from 'react';
import { HighlightVideo } from '../remotion/HighlightVideo';

interface ClipData {
  id: string;
  videoUrl: string;
  transcript?: any[];
  selectedWords?: number[];
  startTime: number;
  endTime: number;
  isTransition?: boolean;
  transitionKey?: string;
}

interface RemotionEditorProps {
  clips: ClipData[];
  onClipsChange: (clips: ClipData[]) => void;
  onRenderRequest: () => void;
}

export default function RemotionEditor({ clips, onClipsChange, onRenderRequest }: RemotionEditorProps) {
  const playerRef = useRef<PlayerRef>(null);
  const [currentFrame, setCurrentFrame] = useState(0);

  const FPS = 30;
  const TRANSITION_FRAMES = 10;

  // Calculate total duration
  const totalDurationFrames = useMemo(() => {
    let total = 0;
    clips.forEach((clip, index) => {
      total += Math.round((clip.endTime - clip.startTime) * FPS);
      // Subtract transition overlap (except for last clip and around inning transitions)
      if (index < clips.length - 1 && !clip.isTransition && !clips[index + 1]?.isTransition) {
        total -= TRANSITION_FRAMES;
      }
    });
    return Math.max(total, 1);
  }, [clips]);

  return (
    <div className="bg-gray-900 rounded-lg p-4">
      {/* Video Preview */}
      <div className="aspect-video bg-black rounded-lg overflow-hidden mb-4">
        <Player
          ref={playerRef}
          component={HighlightVideo}
          inputProps={{
            clips,
            fps: FPS,
            transitionDurationFrames: TRANSITION_FRAMES
          }}
          durationInFrames={totalDurationFrames}
          compositionWidth={1920}
          compositionHeight={1080}
          fps={FPS}
          controls
          style={{ width: '100%', height: '100%' }}
        />
      </div>

      {/* Timeline */}
      <div className="bg-gray-800 rounded p-3 mb-4">
        <div className="flex items-center gap-2 overflow-x-auto pb-2">
          {clips.map((clip, index) => (
            <div
              key={clip.id}
              className={`flex-shrink-0 h-16 rounded cursor-pointer transition-all ${
                clip.isTransition
                  ? 'bg-purple-600/50 w-12'
                  : 'bg-blue-600/50 min-w-[80px]'
              }`}
              style={{
                width: clip.isTransition ? 48 : Math.max(80, (clip.endTime - clip.startTime) * 20)
              }}
              onClick={() => {
                // Seek to this clip's start
                let frameOffset = 0;
                for (let i = 0; i < index; i++) {
                  frameOffset += Math.round((clips[i].endTime - clips[i].startTime) * FPS);
                  if (i < index - 1 && !clips[i].isTransition && !clips[i + 1]?.isTransition) {
                    frameOffset -= TRANSITION_FRAMES;
                  }
                }
                playerRef.current?.seekTo(frameOffset);
              }}
            >
              <div className="p-1 text-xs text-white truncate">
                {clip.isTransition ? '⏸' : `Clip ${index + 1}`}
              </div>
              <div className="p-1 text-xs text-gray-400">
                {(clip.endTime - clip.startTime).toFixed(1)}s
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Render Button */}
      <button
        onClick={onRenderRequest}
        className="w-full py-3 bg-green-600 hover:bg-green-700 text-white rounded-lg font-medium"
      >
        Render Final Video (FFmpeg)
      </button>
    </div>
  );
}
```

### 1.4 Integrate into UnifiedPlayList

Add a toggle between "Quick Generate" (current flow) and "Edit in Timeline" (Remotion editor):

```jsx
// In UnifiedPlayList.js, add state:
const [editorMode, setEditorMode] = useState('quick'); // 'quick' | 'timeline'
const [remotionClips, setRemotionClips] = useState([]);

// Add mode toggle in the generate section:
<div className="flex gap-2 mb-4">
  <button
    onClick={() => setEditorMode('quick')}
    className={`px-4 py-2 rounded ${editorMode === 'quick' ? 'bg-blue-600' : 'bg-gray-700'}`}
  >
    Quick Generate
  </button>
  <button
    onClick={() => setEditorMode('timeline')}
    className={`px-4 py-2 rounded ${editorMode === 'timeline' ? 'bg-blue-600' : 'bg-gray-700'}`}
  >
    Edit in Timeline
  </button>
</div>

{editorMode === 'timeline' && (
  <RemotionEditor
    clips={remotionClips}
    onClipsChange={setRemotionClips}
    onRenderRequest={handleGenerateVideo}
  />
)}
```

### 1.5 Data Transformation

Create a utility to convert between the current clip format and Remotion's format:

```js
// lib/remotion-utils.js

export function convertToRemotionClips(clipsForGeneration, transcriptData) {
  return clipsForGeneration.map(clip => {
    if (clip.isTransition) {
      return {
        id: clip.id,
        videoUrl: `/api/inning-transition/${clip.transitionKey}`,
        startTime: 0,
        endTime: 2, // Transition duration
        isTransition: true,
        transitionKey: clip.transitionKey
      };
    }

    // Calculate segment times from selected words
    const segments = getSelectionSegments(clip.transcript, clip.selectedWords);
    const startTime = segments[0]?.start || 0;
    const endTime = segments[segments.length - 1]?.end || 10;

    return {
      id: clip.id,
      videoUrl: clip.videoUrl,
      transcript: clip.transcript,
      selectedWords: clip.selectedWords,
      startTime,
      endTime,
      isTransition: false
    };
  });
}
```

---

## Phase 2: Server-Side Rendering with Remotion (Optional)

### 2.1 Separate Remotion Build

Since `@remotion/bundler` can't be used directly with Next.js, we need a separate build process:

```
remotion/
├── Root.tsx              # Remotion root with registerRoot
├── HighlightVideo.tsx    # Composition (shared with Phase 1)
├── index.ts              # Entry point for Remotion CLI
└── remotion.config.ts    # Remotion config
```

### 2.2 Build Script

```json
// package.json scripts
{
  "scripts": {
    "remotion:build": "remotion bundle remotion/index.ts --out-dir=public/remotion-bundle",
    "remotion:render": "node scripts/render-remotion.mjs"
  }
}
```

### 2.3 API Route for Rendering

```js
// app/api/render-remotion-video/route.js
import { renderMedia, selectComposition } from '@remotion/renderer';
import path from 'path';

export async function POST(request) {
  const { clips, gamePk } = await request.json();

  // Use pre-built bundle
  const bundlePath = path.join(process.cwd(), 'public', 'remotion-bundle');

  const composition = await selectComposition({
    serveUrl: bundlePath,
    id: 'HighlightVideo',
    inputProps: { clips, fps: 30, transitionDurationFrames: 10 }
  });

  const outputPath = path.join(os.tmpdir(), `highlight-${gamePk}.mp4`);

  await renderMedia({
    composition,
    serveUrl: bundlePath,
    codec: 'h264',
    outputLocation: outputPath
  });

  // Return video...
}
```

### 2.4 Update next.config.mjs

```js
const nextConfig = {
  // ... existing config
  serverExternalPackages: ['@remotion/renderer'],
  webpack: (config, { isServer }) => {
    if (isServer) {
      config.externals.push('@remotion/renderer');
    }
    return config;
  }
};
```

---

## Implementation Order

### Step 1: Core Setup (30 min)
- [ ] Install Remotion packages
- [ ] Create remotion directory structure
- [ ] Set up basic HighlightVideo composition

### Step 2: Player Integration (1-2 hours)
- [ ] Create RemotionEditor component
- [ ] Add data transformation utilities
- [ ] Integrate into UnifiedPlayList with mode toggle

### Step 3: Timeline UI (2-3 hours)
- [ ] Build visual timeline with clip blocks
- [ ] Add drag-to-reorder functionality
- [ ] Add trim handles for adjusting clip start/end
- [ ] Sync timeline with player position

### Step 4: Polish & Testing (1-2 hours)
- [ ] Handle edge cases (empty clips, single clip, etc.)
- [ ] Add loading states for video sources
- [ ] Test with various clip configurations
- [ ] Ensure FFmpeg render still works with edited timeline

### Step 5 (Optional): Server Rendering
- [ ] Set up separate Remotion build
- [ ] Create render API route
- [ ] Add choice between FFmpeg and Remotion rendering

---

## File Changes Summary

### New Files
```
app/
├── remotion/
│   ├── HighlightVideo.tsx
│   ├── PlayClip.tsx
│   ├── InningTransition.tsx
│   └── index.ts
├── components/
│   └── RemotionEditor.tsx
lib/
└── remotion-utils.js
```

### Modified Files
```
package.json                          # Add remotion dependencies
next.config.mjs                       # Add serverExternalPackages (Phase 2)
app/components/UnifiedPlayList.js     # Add editor mode toggle
```

---

## Trade-offs & Considerations

### Pros of This Approach
1. **Visual editing** - Users can see exactly what they're creating before render
2. **Non-destructive** - Can adjust clips without re-transcribing
3. **Familiar UI** - Timeline interface similar to video editors
4. **Incremental** - Can add features over time (text overlays, effects)

### Cons / Risks
1. **Bundle size** - Remotion adds ~2MB to client bundle
2. **Video loading** - MLB videos need to load in browser for preview
3. **CORS** - May need to proxy video URLs for browser playback
4. **Complexity** - Two video systems to maintain

### Mitigation
- Lazy-load Remotion editor only when user selects timeline mode
- Use video-proxy for CORS issues (already exists)
- Keep FFmpeg as primary render engine (proven, fast)

---

## Future Enhancements

Once Phase 1 is working, could add:
- **Text overlays** - Player names, scores, play descriptions
- **Audio ducking** - Visualize and edit audio levels in timeline
- **Zoom/pan effects** - Ken Burns effect on clips
- **Thumbnail timeline** - Video frame previews in timeline
- **Templates** - Pre-made highlight formats
- **Remotion Lambda** - Cloud rendering for faster/parallel processing

---

## Sources

- [Remotion SSR Node Documentation](https://www.remotion.dev/docs/ssr-node)
- [Remotion Player Documentation](https://www.remotion.dev/docs/player/player)
- [Using Remotion Renderer in Next.js](https://www.remotion.dev/docs/miscellaneous/nextjs)
- [Remotion TransitionSeries](https://www.remotion.dev/docs/transitions/transitionseries)
- [Official Remotion + Next.js Template](https://github.com/remotion-dev/template-next-app-dir)
- [React Video Editor (Remotion-based)](https://www.reactvideoeditor.com/blog/building-a-web-based-video-editor-with-react-and-remotion)
