/**
 * Interpolation utilities inspired by Remotion
 *
 * These help create smooth animations and transitions in the video editor.
 */

/**
 * Easing functions
 */
export const Easing = {
  // Linear (no easing)
  linear: (t) => t,

  // Quadratic
  easeIn: (t) => t * t,
  easeOut: (t) => t * (2 - t),
  easeInOut: (t) => (t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t),

  // Cubic
  easeInCubic: (t) => t * t * t,
  easeOutCubic: (t) => (--t) * t * t + 1,
  easeInOutCubic: (t) =>
    t < 0.5 ? 4 * t * t * t : (t - 1) * (2 * t - 2) * (2 * t - 2) + 1,

  // Custom bezier (simplified)
  bezier: (x1, y1, x2, y2) => {
    // Attempt cubic bezier approximation
    return (t) => {
      const cx = 3 * x1;
      const bx = 3 * (x2 - x1) - cx;
      const ax = 1 - cx - bx;
      const cy = 3 * y1;
      const by = 3 * (y2 - y1) - cy;
      const ay = 1 - cy - by;

      const sampleCurveX = (t) => ((ax * t + bx) * t + cx) * t;
      const sampleCurveY = (t) => ((ay * t + by) * t + cy) * t;

      // Newton-Raphson iteration to find t for given x
      let t2 = t;
      for (let i = 0; i < 8; i++) {
        const x = sampleCurveX(t2) - t;
        if (Math.abs(x) < 0.0001) break;
        const dx = (3 * ax * t2 + 2 * bx) * t2 + cx;
        if (Math.abs(dx) < 0.0001) break;
        t2 -= x / dx;
      }

      return sampleCurveY(t2);
    };
  },
};

/**
 * Interpolate a value from one range to another
 *
 * @param {number} value - The input value
 * @param {[number, number]} inputRange - [min, max] of the input
 * @param {[number, number]} outputRange - [min, max] of the output
 * @param {Object} options - Configuration options
 * @param {string} options.extrapolateLeft - 'extend' | 'clamp' | 'identity'
 * @param {string} options.extrapolateRight - 'extend' | 'clamp' | 'identity'
 * @param {Function} options.easing - Easing function
 * @returns {number} The interpolated value
 *
 * @example
 * // Fade in over frames 0-30
 * const opacity = interpolate(currentFrame, [0, 30], [0, 1]);
 *
 * // Volume curve with easing
 * const volume = interpolate(time, [0, 2], [1, 0], { easing: Easing.easeOut });
 */
export function interpolate(value, inputRange, outputRange, options = {}) {
  const {
    extrapolateLeft = 'extend',
    extrapolateRight = 'extend',
    easing = Easing.linear,
  } = options;

  const [inputMin, inputMax] = inputRange;
  const [outputMin, outputMax] = outputRange;

  // Handle extrapolation
  if (value < inputMin) {
    if (extrapolateLeft === 'clamp') return outputMin;
    if (extrapolateLeft === 'identity') return value;
  }
  if (value > inputMax) {
    if (extrapolateRight === 'clamp') return outputMax;
    if (extrapolateRight === 'identity') return value;
  }

  // Normalize input to 0-1
  const progress = (value - inputMin) / (inputMax - inputMin);

  // Apply easing
  const easedProgress = easing(Math.max(0, Math.min(1, progress)));

  // Map to output range
  return outputMin + easedProgress * (outputMax - outputMin);
}

/**
 * Clamp a value between min and max
 */
export function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

/**
 * Calculate opacity for a fade transition
 *
 * @param {number} currentTime - Current playback time
 * @param {number} clipStart - When the clip starts
 * @param {number} clipEnd - When the clip ends
 * @param {number} fadeDuration - Duration of fade in/out (default 0.5s)
 * @returns {number} Opacity value 0-1
 */
export function calculateFadeOpacity(currentTime, clipStart, clipEnd, fadeDuration = 0.5) {
  const clipDuration = clipEnd - clipStart;

  // Don't fade if clip is too short
  if (clipDuration < fadeDuration * 2) {
    return 1;
  }

  const timeInClip = currentTime - clipStart;

  // Fade in
  if (timeInClip < fadeDuration) {
    return interpolate(timeInClip, [0, fadeDuration], [0, 1], {
      easing: Easing.easeOut,
    });
  }

  // Fade out
  const timeUntilEnd = clipEnd - currentTime;
  if (timeUntilEnd < fadeDuration) {
    return interpolate(timeUntilEnd, [0, fadeDuration], [0, 1], {
      easing: Easing.easeIn,
    });
  }

  return 1;
}

/**
 * Calculate volume for audio crossfade between two clips
 *
 * @param {number} currentTime - Current playback time
 * @param {Object} currentClip - Current clip { startTime, duration }
 * @param {Object} nextClip - Next clip { startTime, duration } or null
 * @param {number} crossfadeDuration - Duration of crossfade (default 0.3s)
 * @returns {{ currentVolume: number, nextVolume: number }}
 */
export function calculateCrossfadeVolumes(currentTime, currentClip, nextClip, crossfadeDuration = 0.3) {
  if (!currentClip) {
    return { currentVolume: 0, nextVolume: 0 };
  }

  const currentEnd = currentClip.startTime + currentClip.duration;

  // If no next clip or not near the transition point
  if (!nextClip || currentTime < currentEnd - crossfadeDuration) {
    return { currentVolume: 1, nextVolume: 0 };
  }

  // During crossfade
  const progress = interpolate(
    currentTime,
    [currentEnd - crossfadeDuration, currentEnd],
    [0, 1],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );

  // Use equal-power crossfade for perceptually smooth volume transition
  // This maintains constant perceived loudness during the fade
  const currentVolume = Math.cos(progress * Math.PI / 2);
  const nextVolume = Math.sin(progress * Math.PI / 2);

  return { currentVolume, nextVolume };
}

/**
 * Spring animation (simplified version of Remotion's spring)
 *
 * @param {Object} options
 * @param {number} options.frame - Current frame
 * @param {number} options.fps - Frames per second
 * @param {Object} options.config - Spring config { damping, mass, stiffness }
 * @returns {number} Value between 0 and 1
 */
export function spring({ frame, fps = 30, config = {} }) {
  const {
    damping = 10,
    mass = 1,
    stiffness = 100,
  } = config;

  const time = frame / fps;

  // Simplified spring physics
  const omega = Math.sqrt(stiffness / mass);
  const zeta = damping / (2 * Math.sqrt(stiffness * mass));

  if (zeta < 1) {
    // Underdamped
    const omegaD = omega * Math.sqrt(1 - zeta * zeta);
    return 1 - Math.exp(-zeta * omega * time) *
      (Math.cos(omegaD * time) + (zeta * omega / omegaD) * Math.sin(omegaD * time));
  } else if (zeta === 1) {
    // Critically damped
    return 1 - (1 + omega * time) * Math.exp(-omega * time);
  } else {
    // Overdamped
    const s1 = -omega * (zeta + Math.sqrt(zeta * zeta - 1));
    const s2 = -omega * (zeta - Math.sqrt(zeta * zeta - 1));
    return 1 - (s1 * Math.exp(s2 * time) - s2 * Math.exp(s1 * time)) / (s1 - s2);
  }
}
