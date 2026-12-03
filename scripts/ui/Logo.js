import { html } from '../../libs/react.js';
import { motion } from '../../libs/motion.js';

/**
 * MemoraQ mark (same drawing as assets/icon.svg), using the theme colors.
 * @param {{ size?: number, animated?: boolean, className?: string }} props
 */
export function Logo({ size = 32, animated = false, className }) {
  const ring = animated
    ? html`<${motion.circle}
        cx="248"
        cy="248"
        r="112"
        fill="none"
        stroke="var(--inv-fg)"
        strokeWidth="40"
        style=${{ transformOrigin: '248px 248px' }}
        animate=${{ scale: [1, 1.08, 1] }}
        transition=${{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
      />`
    : html`<circle cx="248" cy="248" r="112" fill="none" stroke="var(--inv-fg)" strokeWidth="40" />`;
  return html`
    <svg width=${size} height=${size} viewBox="0 0 512 512" className=${className} aria-hidden="true">
      <rect width="512" height="512" rx="112" fill="var(--inv)" />
      ${ring}
      <path d="M318 318 L384 384" stroke="var(--inv-fg)" strokeWidth="40" strokeLinecap="round" />
    </svg>
  `;
}
