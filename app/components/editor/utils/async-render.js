/**
 * Async Render Control
 *
 * Inspired by Remotion's delayRender/continueRender pattern.
 * This allows components to signal that they have async operations
 * in progress and the editor should wait before playback.
 *
 * Usage:
 *   const handle = delayRender('Loading video');
 *   await fetchVideo();
 *   continueRender(handle);
 */

// Global render delay tracking
let handles = new Map();
let nextHandleId = 1;
let listeners = new Set();

/**
 * Call when starting an async operation that must complete
 * before the editor is "ready"
 *
 * @param {string} label - Description of what's loading (for debugging)
 * @param {Object} options - Configuration options
 * @param {number} options.timeout - Timeout in ms (default 30000)
 * @returns {number} Handle ID to pass to continueRender
 */
export function delayRender(label = 'Unknown operation', options = {}) {
  const { timeout = 30000 } = options;

  const handleId = nextHandleId++;

  const timeoutId = setTimeout(() => {
    console.error(`delayRender timeout: "${label}" took longer than ${timeout}ms`);
    // Auto-continue after timeout to prevent permanent blocking
    continueRender(handleId);
  }, timeout);

  handles.set(handleId, {
    label,
    createdAt: Date.now(),
    timeoutId,
  });

  notifyListeners();

  return handleId;
}

/**
 * Call when async operation is complete
 *
 * @param {number} handleId - The handle returned by delayRender
 */
export function continueRender(handleId) {
  const handle = handles.get(handleId);
  if (handle) {
    clearTimeout(handle.timeoutId);
    handles.delete(handleId);
    notifyListeners();
  }
}

/**
 * Check if all async operations are complete
 *
 * @returns {boolean} True if ready to render/play
 */
export function isReadyToRender() {
  return handles.size === 0;
}

/**
 * Get current pending operations (for debugging/UI)
 *
 * @returns {Array} List of pending operations
 */
export function getPendingOperations() {
  return Array.from(handles.entries()).map(([id, handle]) => ({
    id,
    label: handle.label,
    elapsed: Date.now() - handle.createdAt,
  }));
}

/**
 * Get count of pending operations
 *
 * @returns {number} Number of pending operations
 */
export function getPendingCount() {
  return handles.size;
}

/**
 * Subscribe to render readiness changes
 *
 * @param {Function} callback - Called when readiness changes
 * @returns {Function} Unsubscribe function
 */
export function onRenderReady(callback) {
  listeners.add(callback);
  return () => listeners.delete(callback);
}

function notifyListeners() {
  const ready = isReadyToRender();
  listeners.forEach(listener => {
    try {
      listener(ready);
    } catch (e) {
      console.error('Error in render ready listener:', e);
    }
  });
}

/**
 * Wait for all pending operations to complete
 *
 * @param {number} timeout - Max time to wait in ms
 * @returns {Promise<boolean>} True if all completed, false if timed out
 */
export function waitForRender(timeout = 30000) {
  return new Promise((resolve) => {
    if (isReadyToRender()) {
      resolve(true);
      return;
    }

    const timeoutId = setTimeout(() => {
      unsubscribe();
      resolve(false);
    }, timeout);

    const unsubscribe = onRenderReady((ready) => {
      if (ready) {
        clearTimeout(timeoutId);
        unsubscribe();
        resolve(true);
      }
    });
  });
}

/**
 * React hook for using delayRender pattern
 *
 * Returns an object with methods to delay and continue render,
 * plus current loading state.
 *
 * Usage in component:
 *   const { delayRender, continueRender, isLoading, pendingCount } = useAsyncRender();
 *
 *   useEffect(() => {
 *     const handle = delayRender('Loading data');
 *     fetchData().finally(() => continueRender(handle));
 *   }, []);
 */
export function createAsyncRenderHooks() {
  return {
    delayRender,
    continueRender,
    isReadyToRender,
    getPendingCount,
    getPendingOperations,
    waitForRender,
    onRenderReady,
  };
}

/**
 * Higher-order function to wrap async operations with delayRender
 *
 * @param {Function} asyncFn - Async function to wrap
 * @param {string} label - Label for the delay
 * @returns {Function} Wrapped function that auto-delays/continues
 */
export function withDelayRender(asyncFn, label) {
  return async (...args) => {
    const handle = delayRender(label);
    try {
      return await asyncFn(...args);
    } finally {
      continueRender(handle);
    }
  };
}

/**
 * Preload helper - preloads assets with delayRender tracking
 *
 * @param {string} url - URL to preload
 * @param {string} type - Asset type: 'video', 'image', 'audio'
 * @returns {Promise<HTMLElement>} The loaded element
 */
export function preloadAsset(url, type = 'video') {
  const handle = delayRender(`Preloading ${type}: ${url.slice(-30)}`);

  return new Promise((resolve, reject) => {
    let element;

    switch (type) {
      case 'video':
        element = document.createElement('video');
        element.preload = 'auto';
        element.oncanplaythrough = () => {
          continueRender(handle);
          resolve(element);
        };
        break;

      case 'audio':
        element = document.createElement('audio');
        element.preload = 'auto';
        element.oncanplaythrough = () => {
          continueRender(handle);
          resolve(element);
        };
        break;

      case 'image':
        element = new Image();
        element.onload = () => {
          continueRender(handle);
          resolve(element);
        };
        break;

      default:
        continueRender(handle);
        reject(new Error(`Unknown asset type: ${type}`));
        return;
    }

    element.onerror = (e) => {
      continueRender(handle);
      reject(new Error(`Failed to preload ${type}: ${e.message || 'Unknown error'}`));
    };

    element.src = url;
  });
}
