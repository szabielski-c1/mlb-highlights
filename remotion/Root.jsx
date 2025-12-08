import { Composition } from 'remotion';
import { HighlightVideo, calculateTotalDuration } from './HighlightVideo.jsx';

const FPS = 30;

// Default sample clips for Studio preview when API fails
const defaultClips = [
  {
    id: 'sample-1',
    videoUrl: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4',
    startTime: 0,
    endTime: 5,
    isTitleCard: false,
    isTransition: false
  },
  {
    id: 'sample-2',
    videoUrl: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4',
    startTime: 10,
    endTime: 15,
    isTitleCard: false,
    isTransition: false
  }
];

// Fetch clips and calculate metadata dynamically
const calculateMetadata = async () => {
  try {
    const res = await fetch('http://localhost:3000/api/studio-clips');
    if (!res.ok) throw new Error('No clips');
    const data = await res.json();

    if (data?.clips?.length > 0) {
      console.log('Loaded', data.clips.length, 'clips from API');
      return {
        durationInFrames: calculateTotalDuration(data.clips, FPS),
        fps: FPS,
        width: 1920,
        height: 1080,
        props: { clips: data.clips },
      };
    }
  } catch (err) {
    console.error('Failed to load clips:', err);
  }

  // Fallback to defaults
  return {
    durationInFrames: calculateTotalDuration(defaultClips, FPS),
    fps: FPS,
    width: 1920,
    height: 1080,
    props: { clips: defaultClips },
  };
};

export const RemotionRoot = () => {
  return (
    <Composition
      id="HighlightVideo"
      component={HighlightVideo}
      calculateMetadata={calculateMetadata}
    />
  );
};
