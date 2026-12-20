/**
 * Icons that the prebuilt lucide bundle (libs/icons.js) does not include. Same look as lucide:
 * 24×24 grid, 2px round strokes, `currentColor`. Paths follow lucide (ISC license) or are drawn
 * in the same style. Usage: html`<${Scissors} size=${16} />`.
 */
import { html } from '../../libs/react.js';

function icon(displayName, body) {
  const Icon = ({ size = 24, strokeWidth = 2, className, ...rest }) => html`
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width=${size}
      height=${size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth=${strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className=${className ? `lucide ${className}` : 'lucide'}
      ...${rest}
    >
      ${body}
    </svg>
  `;
  Icon.displayName = displayName;
  return Icon;
}

export const Scissors = icon(
  'Scissors',
  html`<circle cx="6" cy="6" r="3" /><path d="M8.12 8.12 12 12" /><path d="M20 4 8.12 15.88" /><circle cx="6" cy="18" r="3" /><path d="M14.8 14.8 20 20" />`,
);

export const ClipboardPaste = icon(
  'ClipboardPaste',
  html`<rect x="8" y="2" width="8" height="4" rx="1" /><path d="M16 4h2a2 2 0 0 1 2 2v4" /><path d="M8 4H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h6" /><path d="M21 14H11" /><path d="m15 10-4 4 4 4" />`,
);

export const CopyPlus = icon(
  'CopyPlus',
  html`<path d="M15 12v6" /><path d="M12 15h6" /><rect width="14" height="14" x="8" y="8" rx="2" /><path d="M4 16a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2" />`,
);

export const SquareDashed = icon(
  'SquareDashed',
  html`<path d="M5 3a2 2 0 0 0-2 2" /><path d="M19 3a2 2 0 0 1 2 2" /><path d="M21 19a2 2 0 0 1-2 2" /><path d="M5 21a2 2 0 0 1-2-2" /><path d="M9 3h1" /><path d="M9 21h1" /><path d="M14 3h1" /><path d="M14 21h1" /><path d="M3 9v1" /><path d="M21 9v1" /><path d="M3 14v1" /><path d="M21 14v1" />`,
);

export const CheckCheck = icon('CheckCheck', html`<path d="M18 6 7 17l-5-5" /><path d="m22 10-7.5 7.5L13 16" />`);

export const RotateCcw = icon(
  'RotateCcw',
  html`<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" /><path d="M3 3v5h5" />`,
);

/* Media layout (how an image or video sits in the text), drawn like Word's layout options. */
export const MediaLeft = icon('MediaLeft', html`<rect x="3" y="4" width="10" height="8" rx="1.5" /><path d="M3 16h18" /><path d="M3 20h18" />`);
export const MediaCenter = icon('MediaCenter', html`<rect x="7" y="4" width="10" height="8" rx="1.5" /><path d="M3 16h18" /><path d="M3 20h18" />`);
export const MediaRight = icon('MediaRight', html`<rect x="11" y="4" width="10" height="8" rx="1.5" /><path d="M3 16h18" /><path d="M3 20h18" />`);
export const WrapLeft = icon(
  'WrapLeft',
  html`<rect x="3" y="4" width="9" height="9" rx="1.5" /><path d="M15 5h6" /><path d="M15 9h6" /><path d="M15 13h6" /><path d="M3 17h18" /><path d="M3 21h12" />`,
);
export const WrapRight = icon(
  'WrapRight',
  html`<rect x="12" y="4" width="9" height="9" rx="1.5" /><path d="M3 5h6" /><path d="M3 9h6" /><path d="M3 13h6" /><path d="M3 17h18" /><path d="M3 21h12" />`,
);
export const TextCursor = icon(
  'TextCursor',
  html`<path d="M17 22h-1a4 4 0 0 1-4-4V6a4 4 0 0 1 4-4h1" /><path d="M7 22h1a4 4 0 0 0 4-4v-1" /><path d="M7 2h1a4 4 0 0 1 4 4v1" />`,
);
export const Type = icon('Type', html`<path d="M4 7V4h16v3" /><path d="M9 20h6" /><path d="M12 4v16" />`);
export const PlusCircle = icon('PlusCircle', html`<circle cx="12" cy="12" r="10" /><path d="M8 12h8" /><path d="M12 8v8" />`);
export const Keyboard2 = icon(
  'KeyboardOff',
  html`<path d="M10 8h.01" /><path d="M12 12h.01" /><path d="M14 8h.01" /><path d="M16 12h.01" /><path d="M18 8h.01" /><path d="M6 8h.01" /><path d="M7 16h10" /><path d="M8 12h.01" /><rect width="20" height="16" x="2" y="4" rx="2" /><path d="m9 22 3-3 3 3" />`,
);

export const LayoutGrid = icon(
  'LayoutGrid',
  html`<rect width="7" height="7" x="3" y="3" rx="1" /><rect width="7" height="7" x="14" y="3" rx="1" /><rect width="7" height="7" x="14" y="14" rx="1" /><rect width="7" height="7" x="3" y="14" rx="1" />`,
);

export const LayoutList = icon(
  'LayoutList',
  html`<rect width="7" height="7" x="3" y="3" rx="1" /><rect width="7" height="7" x="3" y="14" rx="1" /><path d="M14 4h7" /><path d="M14 9h7" /><path d="M14 15h7" /><path d="M14 20h7" />`,
);

export const CloudOff = icon(
  'CloudOff',
  html`<path d="m2 2 20 20" /><path d="M5.782 5.782A7 7 0 0 0 9 19h8.5a4.5 4.5 0 0 0 1.307-.193" /><path d="M21.532 16.5A4.5 4.5 0 0 0 17.5 10h-1.79A7.008 7.008 0 0 0 10 5.07" />`,
);

export const RefreshCw = icon(
  'RefreshCw',
  html`<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" /><path d="M21 3v5h-5" /><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" /><path d="M8 16H3v5" />`,
);

export const Globe = icon(
  'Globe',
  html`<circle cx="12" cy="12" r="10" /><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20" /><path d="M2 12h20" />`,
);

export const Unlink = icon(
  'Unlink',
  html`<path d="m18.84 12.25 1.72-1.71h-.02a5.004 5.004 0 0 0-.12-7.07 5.006 5.006 0 0 0-6.95 0l-1.72 1.71" /><path d="m5.17 11.75-1.71 1.71a5.004 5.004 0 0 0 .12 7.07 5.006 5.006 0 0 0 6.95 0l1.71-1.71" /><path d="M8 2v3" /><path d="M2 8h3" /><path d="M16 19v3" /><path d="M19 16h3" />`,
);
