import { useEffect, useRef } from '../../libs/react.js';
import { isTypingTarget } from '../utils/utils.js';
import { anyLayerOpen } from '../ui/layers.js';

/**
 * Global keyboard shortcuts. Format: "mod+k", "shift+?", "g p" (sequence), "n", "ArrowLeft".
 * Ignored while typing in a field, except the ones that use `mod`.
 * With `allowInLayers` they also run while a modal is open.
 * @param {Record<string, (e: KeyboardEvent) => void>} map
 */
export function useHotkeys(map, { enabled = true, allowInLayers = false } = {}) {
  const mapRef = useRef(map);
  mapRef.current = map;

  useEffect(() => {
    if (!enabled) return;
    let pending = null;
    let pendingTimer = 0;

    const onKey = (e) => {
      if (e.defaultPrevented || e.isComposing) return;
      const mod = e.metaKey || e.ctrlKey;
      const typing = isTypingTarget(e.target);
      if (!allowInLayers && anyLayerOpen()) return;
      const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      const combo = [mod && 'mod', e.altKey && 'alt', e.shiftKey && e.key.length > 1 && 'shift', key]
        .filter(Boolean)
        .join('+');

      for (const [pattern, handler] of Object.entries(mapRef.current)) {
        const usesMod = pattern.includes('mod+');
        if (typing && !usesMod) continue;
        if (!mod && usesMod) continue;
        if (pattern.includes(' ')) {
          const [first, second] = pattern.split(' ');
          if (pending === first && key === second && !mod) {
            e.preventDefault();
            pending = null;
            handler(e);
            return;
          }
          continue;
        }
        if (pattern === combo || (pattern === key && !mod && !e.altKey)) {
          e.preventDefault();
          handler(e);
          return;
        }
      }
      // start of a sequence (e.g. "g")
      if (!typing && !mod && Object.keys(mapRef.current).some((p) => p.startsWith(`${key} `))) {
        pending = key;
        clearTimeout(pendingTimer);
        pendingTimer = window.setTimeout(() => (pending = null), 900);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      clearTimeout(pendingTimer);
    };
  }, [enabled, allowInLayers]);
}
