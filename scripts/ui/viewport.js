/**
 * Keeps the layout in step with the part of the screen the user can actually see.
 *
 * On phones the on-screen keyboard shrinks the *visual* viewport. Depending on the browser the
 * page is resized (Android with `interactive-widget=resizes-content`) or simply covered
 * (iOS Safari). Either way this module publishes the visible area as CSS variables so fixed
 * elements (modals, sheets, the editor toolbar) can sit inside it instead of making the
 * browser scroll the whole page:
 *
 *   --vvh     height of the visible area (px)
 *   --vv-top  how far the visible area is scrolled from the top of the layout viewport (px)
 *   --kb      height of the keyboard covering the layout viewport (px, 0 when it resizes)
 *
 * It also sets `data-keyboard="open"` on <html> while a text field is focused and the
 * keyboard is up, so the bottom navigation and floating buttons can step aside.
 */

const root = document.documentElement;
const vv = window.visualViewport;

/** Tallest height seen per orientation: the keyboard is "open" when we are well below it. */
const fullHeight = { portrait: 0, landscape: 0 };
const orientation = () => (window.innerWidth > window.innerHeight ? 'landscape' : 'portrait');

const isTextField = (el) =>
  !!el &&
  (el.isContentEditable ||
    el.tagName === 'TEXTAREA' ||
    (el.tagName === 'INPUT' && !/^(checkbox|radio|range|button|submit|reset|color|file)$/i.test(el.type)) ||
    el.tagName === 'SELECT');

/** Only touch screens have an on-screen keyboard. */
const hasTouchKeyboard = () => window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;

let frame = 0;
let lastWidth = 0;
function update() {
  frame = 0;
  const height = vv ? vv.height : window.innerHeight;
  const top = vv ? vv.offsetTop : 0;
  const o = orientation();
  const typing = isTextField(document.activeElement);
  // A different width means a resized window or a rotated screen: measure again.
  if (window.innerWidth !== lastWidth && !typing) {
    lastWidth = window.innerWidth;
    fullHeight[o] = 0;
  }
  // Only grow the reference when no field is focused (the keyboard may already be up).
  if (!typing || !fullHeight[o]) fullHeight[o] = Math.max(fullHeight[o], window.innerHeight, height);
  const covered = Math.max(0, window.innerHeight - height - top);
  const open = typing && hasTouchKeyboard() && fullHeight[o] - height > 120;

  root.style.setProperty('--vvh', `${Math.round(height)}px`);
  root.style.setProperty('--vv-top', `${Math.round(top)}px`);
  root.style.setProperty('--kb', `${Math.round(covered)}px`);
  if (open) root.dataset.keyboard = 'open';
  else delete root.dataset.keyboard;
}
const schedule = () => {
  if (!frame) frame = requestAnimationFrame(update);
};

export function startViewportTracking() {
  // iOS zooms into any field with text smaller than 16px and then leaves the page zoomed and
  // shifted. iOS still allows pinch-zoom with maximum-scale=1, so this only removes the jump.
  const iOS = /iP(hone|ad|od)/.test(navigator.platform) || (navigator.userAgent.includes('Mac') && 'ontouchend' in document);
  if (iOS) {
    const meta = document.querySelector('meta[name="viewport"]');
    if (meta && !/maximum-scale/.test(meta.content)) meta.content += ', maximum-scale=1';
  }
  vv?.addEventListener('resize', schedule);
  vv?.addEventListener('scroll', schedule);
  window.addEventListener('resize', schedule);
  window.addEventListener('orientationchange', schedule);
  document.addEventListener('focusin', schedule);
  // the keyboard closes a moment after the field loses focus
  document.addEventListener('focusout', () => setTimeout(schedule, 60));
  update();
}

/** Whether the on-screen keyboard is up right now. */
export const isKeyboardOpen = () => root.dataset.keyboard === 'open';
