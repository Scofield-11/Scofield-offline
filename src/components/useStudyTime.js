import { useEffect, useState } from 'react';

export function useStudyTime(active) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (!active) return;
    let elapsed = 0;
    let visibleSince = null;
    let interval;

    const update = () => {
      const visibleTime = visibleSince === null ? 0 : performance.now() - visibleSince;
      setSeconds(Math.floor((elapsed + visibleTime) / 1000));
    };
    const pause = () => {
      clearInterval(interval);
      if (visibleSince !== null) elapsed += performance.now() - visibleSince;
      visibleSince = null;
      update();
    };
    const syncVisibility = () => {
      if (document.hidden) pause();
      else if (visibleSince === null) {
        visibleSince = performance.now();
        update();
        interval = setInterval(update, 250);
      }
    };
    syncVisibility();
    document.addEventListener('visibilitychange', syncVisibility);
    return () => {
      document.removeEventListener('visibilitychange', syncVisibility);
      pause();
    };
  }, [active]);
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}
