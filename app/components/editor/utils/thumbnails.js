/**
 * Thumbnail generation utilities for timeline clips
 *
 * Inspired by Remotion's approach to generating video thumbnails
 * for timeline visualization.
 */

// In-memory cache for generated thumbnails
const thumbnailCache = new Map();

// Pending thumbnail generation promises to avoid duplicate work
const pendingThumbnails = new Map();

/**
 * Generate a thumbnail from a video URL at a specific time
 *
 * @param {string} videoUrl - URL of the video
 * @param {number} time - Time in seconds to capture the frame
 * @param {Object} options - Configuration options
 * @param {number} options.width - Thumbnail width (default 160)
 * @param {number} options.height - Thumbnail height (default 90)
 * @param {string} options.format - Output format 'image/jpeg' or 'image/png'
 * @param {number} options.quality - JPEG quality 0-1 (default 0.7)
 * @returns {Promise<string>} Data URL of the thumbnail
 */
export async function generateThumbnail(videoUrl, time = 0, options = {}) {
  const {
    width = 160,
    height = 90,
    format = 'image/jpeg',
    quality = 0.7,
  } = options;

  // Create cache key
  const cacheKey = `${videoUrl}@${time.toFixed(2)}_${width}x${height}`;

  // Check cache first
  if (thumbnailCache.has(cacheKey)) {
    return thumbnailCache.get(cacheKey);
  }

  // Check if already generating
  if (pendingThumbnails.has(cacheKey)) {
    return pendingThumbnails.get(cacheKey);
  }

  // Create generation promise
  const generatePromise = new Promise((resolve, reject) => {
    const video = document.createElement('video');
    video.crossOrigin = 'anonymous';
    video.muted = true;
    video.preload = 'metadata';

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');

    let resolved = false;
    const cleanup = () => {
      video.removeEventListener('loadedmetadata', handleMetadata);
      video.removeEventListener('seeked', handleSeeked);
      video.removeEventListener('error', handleError);
      video.src = '';
      video.load();
    };

    const handleError = (e) => {
      if (resolved) return;
      resolved = true;
      cleanup();
      pendingThumbnails.delete(cacheKey);
      reject(new Error(`Failed to load video for thumbnail: ${e.message || 'Unknown error'}`));
    };

    const handleSeeked = () => {
      if (resolved) return;
      resolved = true;

      try {
        // Draw the video frame to canvas
        ctx.drawImage(video, 0, 0, width, height);

        // Convert to data URL
        const dataUrl = canvas.toDataURL(format, quality);

        // Cache the result
        thumbnailCache.set(cacheKey, dataUrl);
        pendingThumbnails.delete(cacheKey);

        cleanup();
        resolve(dataUrl);
      } catch (err) {
        cleanup();
        pendingThumbnails.delete(cacheKey);
        reject(err);
      }
    };

    const handleMetadata = () => {
      // Clamp time to valid range
      const seekTime = Math.min(Math.max(0, time), video.duration || 0);
      video.currentTime = seekTime;
    };

    video.addEventListener('loadedmetadata', handleMetadata);
    video.addEventListener('seeked', handleSeeked);
    video.addEventListener('error', handleError);

    // Set timeout for slow loads
    const timeoutId = setTimeout(() => {
      if (!resolved) {
        resolved = true;
        cleanup();
        pendingThumbnails.delete(cacheKey);
        reject(new Error('Thumbnail generation timed out'));
      }
    }, 10000); // 10 second timeout

    // Start loading
    video.src = videoUrl;
    video.load();

    // Clear timeout on success
    const originalResolve = resolve;
    resolve = (value) => {
      clearTimeout(timeoutId);
      originalResolve(value);
    };
  });

  pendingThumbnails.set(cacheKey, generatePromise);
  return generatePromise;
}

/**
 * Generate multiple thumbnails for a clip (for filmstrip view)
 *
 * @param {string} videoUrl - URL of the video
 * @param {number} startTime - Start time in seconds
 * @param {number} endTime - End time in seconds
 * @param {number} count - Number of thumbnails to generate
 * @param {Object} options - Thumbnail options (passed to generateThumbnail)
 * @returns {Promise<string[]>} Array of data URLs
 */
export async function generateFilmstrip(videoUrl, startTime, endTime, count = 5, options = {}) {
  const duration = endTime - startTime;
  const interval = duration / count;

  const thumbnailPromises = [];
  for (let i = 0; i < count; i++) {
    const time = startTime + (interval * i) + (interval / 2); // Center of each segment
    thumbnailPromises.push(
      generateThumbnail(videoUrl, time, options).catch(() => null) // Return null on failure
    );
  }

  return Promise.all(thumbnailPromises);
}

/**
 * Clear the thumbnail cache
 * Useful when memory is constrained
 */
export function clearThumbnailCache() {
  thumbnailCache.clear();
}

/**
 * Get cache statistics
 */
export function getThumbnailCacheStats() {
  return {
    size: thumbnailCache.size,
    pending: pendingThumbnails.size,
  };
}

/**
 * Preload thumbnails for an array of clips
 *
 * @param {Array} clips - Array of clip objects with sourceUrl and sourceStart
 * @param {Object} options - Thumbnail options
 */
export async function preloadClipThumbnails(clips, options = {}) {
  const promises = clips.map(clip => {
    if (!clip.sourceUrl) return Promise.resolve(null);
    const time = clip.sourceStart || 0;
    return generateThumbnail(clip.sourceUrl, time, options).catch(() => null);
  });

  return Promise.all(promises);
}

/**
 * React hook for generating thumbnails
 * Returns thumbnail URL and loading state
 */
export function useThumbnail(videoUrl, time, options = {}) {
  // This is meant to be used with React's useState/useEffect
  // Import this function and use it in a component:
  //
  // const [thumbnail, setThumbnail] = useState(null);
  // const [loading, setLoading] = useState(true);
  //
  // useEffect(() => {
  //   if (!videoUrl) return;
  //   setLoading(true);
  //   generateThumbnail(videoUrl, time, options)
  //     .then(setThumbnail)
  //     .catch(() => setThumbnail(null))
  //     .finally(() => setLoading(false));
  // }, [videoUrl, time]);
  //
  // return { thumbnail, loading };

  // We export the function for flexibility in implementation
  return { generateThumbnail, videoUrl, time, options };
}
