import { html, createPortal, useEffect, useMemo, useState } from '../../libs/react.js';
import { motion } from '../../libs/motion.js';
import { useUI } from './uiStore.js';

/** Full-screen black-and-white celebration (when everything is done). */
export function Confetti() {
  const key = useUI((s) => s.celebrateKey);
  const [active, setActive] = useState(0);

  useEffect(() => {
    if (!key) return;
    setActive(key);
    const timer = setTimeout(() => setActive(0), 2200);
    return () => clearTimeout(timer);
  }, [key]);

  const pieces = useMemo(
    () =>
      Array.from({ length: 56 }, (_, i) => {
        const dir = Math.random() * 2 - 1;
        return {
          id: i,
          x: dir * (window.innerWidth * 0.45),
          peak: -(window.innerHeight * (0.35 + Math.random() * 0.4)),
          fall: window.innerHeight * 0.25 + Math.random() * 200,
          rot: Math.random() * 720 - 360,
          w: 5 + Math.random() * 7,
          h: Math.random() > 0.5 ? 5 + Math.random() * 7 : 3,
          round: Math.random() > 0.6,
          shade: Math.random() > 0.35 ? 'var(--fg)' : 'var(--fg-subtle)',
          delay: Math.random() * 0.12,
        };
      }),
    [active],
  );

  if (!active) return null;
  return createPortal(
    html`
      <div className="confetti">
        ${pieces.map(
          (p) => html`
            <${motion.span}
              key=${`${active}-${p.id}`}
              className="confetti__piece"
              style=${{ width: p.w, height: p.h, background: p.shade, borderRadius: p.round ? 999 : 2 }}
              initial=${{ x: 0, y: 0, rotate: 0, opacity: 1 }}
              animate=${{ x: [0, p.x * 0.7, p.x], y: [0, p.peak, p.peak + p.fall], rotate: p.rot, opacity: [1, 1, 0] }}
              transition=${{ duration: 1.9, delay: p.delay, ease: [0.15, 0.7, 0.4, 1], times: [0, 0.45, 1] }}
            />
          `,
        )}
      </div>
    `,
    document.body,
  );
}
