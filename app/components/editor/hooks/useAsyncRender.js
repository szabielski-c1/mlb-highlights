'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import {
  delayRender as _delayRender,
  continueRender as _continueRender,
  isReadyToRender,
  getPendingCount,
  getPendingOperations,
  onRenderReady,
  waitForRender,
} from '../utils/async-render';

/**
 * React hook for async render control
 *
 * Provides reactive state for render readiness and methods
 * for delaying/continuing render.
 *
 * @returns {Object} Async render state and methods
 */
export function useAsyncRender() {
  const [isReady, setIsReady] = useState(isReadyToRender());
  const [pendingCount, setPendingCount] = useState(getPendingCount());
  const [pendingOps, setPendingOps] = useState([]);

  // Track handles created by this hook instance for cleanup
  const handlesRef = useRef(new Set());

  // Subscribe to render readiness changes
  useEffect(() => {
    const updateState = () => {
      setIsReady(isReadyToRender());
      setPendingCount(getPendingCount());
      setPendingOps(getPendingOperations());
    };

    // Initial state
    updateState();

    // Subscribe
    const unsubscribe = onRenderReady(updateState);

    return () => {
      unsubscribe();
      // Cleanup any handles created by this component
      handlesRef.current.forEach(handle => {
        _continueRender(handle);
      });
      handlesRef.current.clear();
    };
  }, []);

  // Wrapped delayRender that tracks handles
  const delayRender = useCallback((label, options) => {
    const handle = _delayRender(label, options);
    handlesRef.current.add(handle);
    return handle;
  }, []);

  // Wrapped continueRender that removes from tracking
  const continueRender = useCallback((handle) => {
    handlesRef.current.delete(handle);
    _continueRender(handle);
  }, []);

  return {
    isReady,
    pendingCount,
    pendingOps,
    delayRender,
    continueRender,
    waitForRender,
  };
}

/**
 * Hook for loading a single async resource with render delay
 *
 * @param {Function} loadFn - Async function that loads the resource
 * @param {Array} deps - Dependencies to trigger reload
 * @param {string} label - Label for debugging
 * @returns {Object} { data, error, isLoading }
 */
export function useAsyncResource(loadFn, deps = [], label = 'Loading resource') {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const handleRef = useRef(null);

  useEffect(() => {
    let cancelled = false;

    // Delay render while loading
    handleRef.current = _delayRender(label);
    setIsLoading(true);
    setError(null);

    loadFn()
      .then((result) => {
        if (!cancelled) {
          setData(result);
          setIsLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err);
          setIsLoading(false);
        }
      })
      .finally(() => {
        if (handleRef.current) {
          _continueRender(handleRef.current);
          handleRef.current = null;
        }
      });

    return () => {
      cancelled = true;
      if (handleRef.current) {
        _continueRender(handleRef.current);
        handleRef.current = null;
      }
    };
  }, deps);

  return { data, error, isLoading };
}

/**
 * Hook for preloading video with render delay
 *
 * @param {string} url - Video URL to preload
 * @returns {Object} { isLoaded, error }
 */
export function usePreloadVideo(url) {
  const [isLoaded, setIsLoaded] = useState(false);
  const [error, setError] = useState(null);
  const handleRef = useRef(null);

  useEffect(() => {
    if (!url) {
      setIsLoaded(false);
      return;
    }

    let cancelled = false;
    handleRef.current = _delayRender(`Preloading video: ${url.slice(-30)}`);

    const video = document.createElement('video');
    video.preload = 'auto';
    video.muted = true;

    const handleCanPlay = () => {
      if (!cancelled) {
        setIsLoaded(true);
        if (handleRef.current) {
          _continueRender(handleRef.current);
          handleRef.current = null;
        }
      }
      cleanup();
    };

    const handleError = (e) => {
      if (!cancelled) {
        setError(new Error('Failed to preload video'));
        if (handleRef.current) {
          _continueRender(handleRef.current);
          handleRef.current = null;
        }
      }
      cleanup();
    };

    const cleanup = () => {
      video.removeEventListener('canplaythrough', handleCanPlay);
      video.removeEventListener('error', handleError);
    };

    video.addEventListener('canplaythrough', handleCanPlay);
    video.addEventListener('error', handleError);
    video.src = url;

    return () => {
      cancelled = true;
      cleanup();
      if (handleRef.current) {
        _continueRender(handleRef.current);
        handleRef.current = null;
      }
      video.src = '';
    };
  }, [url]);

  return { isLoaded, error };
}

export default useAsyncRender;
