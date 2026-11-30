/**
 * Inline SVG icons for the Stitch-based IELTS and Shadowing screens.
 * Icons are bundled as strings so the UI keeps working offline (no icon font or CDN).
 */
const ICONS = {
  sparkle: '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>',
  shuffle: '<path d="M16 3h5v5"/><path d="M4 20 21 3"/><path d="M21 16v5h-5"/><path d="m15 15 6 6"/><path d="M4 4l5 5"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 16v-4M12 8h.01"/>',
  checkCircle: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
  trendingUp: '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  mic: '<path d="M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3Z"/><path d="M5 10v1a7 7 0 0 0 14 0v-1M12 18v3m-4 0h8"/>',
  stop: '<rect x="7" y="7" width="10" height="10" rx="1.5"/>',
  skipNext: '<path d="M19 5v14M5 5l10 7L5 19z"/>',
  eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  chevronDown: '<path d="m6 9 6 6 6-6"/>',
  chevronLeft: '<path d="m15 6-6 6 6 6"/>',
  chevronRight: '<path d="m9 6 6 6-6 6"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
  translate: '<path d="M3 6h9M7.5 3.5V6"/><path d="M5.2 6c.5 2.9 2.2 5 5 6.3"/><path d="M10 6c-.6 3-2.4 5.3-5.6 6.7"/><path d="m12.2 20.5 3.8-9 3.8 9"/><path d="M13.6 17.5h4.8"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/>',
  waveform: '<path d="M4 10v4M8 6v12M12 3v18M16 8v8M20 11v2"/>',
  turtle: '<path d="M9.8 6.5C9.8 4.2 10.7 2.8 12 2.8C13.3 2.8 14.2 4.2 14.2 6.5"/><path d="M6.8 9.4C5.1 7.8 3.6 7.8 3.2 8.7C2.8 9.6 4.1 10.9 6.4 11.3Z" fill="currentColor" stroke="none"/><path d="M17.2 9.4C18.9 7.8 20.4 7.8 20.8 8.7C21.2 9.6 19.9 10.9 17.6 11.3Z" fill="currentColor" stroke="none"/><path d="M7.1 16.5C5.2 17.6 4.1 19 4.7 19.8C5.3 20.6 6.9 19.9 8.2 18.2Z" fill="currentColor" stroke="none"/><path d="M16.9 16.5C18.8 17.6 19.9 19 19.3 19.8C18.7 20.6 17.1 19.9 15.8 18.2Z" fill="currentColor" stroke="none"/><ellipse cx="12" cy="13" rx="5.5" ry="6.5"/><polygon points="12,10.2 14.4,11.6 14.4,14.4 12,15.8 9.6,14.4 9.6,11.6" stroke-width="1.15"/><path d="M12 10.2V6.6M14.4 11.6L17.1 10.2M14.4 14.4L17.1 15.8M12 15.8V19.4M9.6 14.4L6.9 15.8M9.6 11.6L6.9 10.2" stroke-width="1.15"/><path d="M12 19.5V21.4"/>'
} as const;

export type StitchIconName = keyof typeof ICONS;

/** Returns decorative inline SVG markup. Icons never carry accessible names. */
export function stitchIcon(name: StitchIconName, className = ''): string {
  const classes = className ? `sc-icon ${className}` : 'sc-icon';
  return `<svg class="${classes}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${ICONS[name]}</svg>`;
}
