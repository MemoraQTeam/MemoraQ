import { useEffect, useState, useSyncExternalStore } from '../../libs/react.js';

export function useMediaQuery(query) {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia(query);
      mq.addEventListener('change', cb);
      return () => mq.removeEventListener('change', cb);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

export const useIsMobile = () => useMediaQuery('(max-width: 639px)');
export const useIsDesktop = () => useMediaQuery('(min-width: 1024px)');
export const useIsTouch = () => useMediaQuery('(pointer: coarse)');

/** Height of the on-screen keyboard (px), from visualViewport. */
export function useKeyboardInset(active = true) {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv || !active) {
      setInset(0);
      return;
    }
    const update = () => setInset(Math.max(0, window.innerHeight - vv.height - vv.offsetTop));
    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
    };
  }, [active]);
  return inset;
}
