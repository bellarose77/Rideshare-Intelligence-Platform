// Chart palette. Values and slot ORDER come from a validated categorical
// palette (adjacent-pair CVD dE >= 8, normal-vision dE >= 15 in both modes).
// Slots are assigned in fixed order and never cycled.
export const SERIES_LIGHT = [
  '#2a78d6', '#eb6834', '#1baf7a', '#eda100',
  '#e87ba4', '#008300', '#4a3aa7', '#e34948',
];
export const SERIES_DARK = [
  '#3987e5', '#d95926', '#199e70', '#c98500',
  '#d55181', '#008300', '#9085e9', '#e66767',
];

// Single-hue sequential ramp (blue), light -> dark.
export const SEQ = [
  '#cde2fb', '#b7d3f6', '#9ec5f4', '#86b6ef', '#6da7ec',
  '#5598e7', '#3987e5', '#2a78d6', '#256abf', '#1c5cab',
  '#184f95', '#104281', '#0d366b',
];

export const STATUS = {
  good: '#0ca30c',
  warning: '#fab219',
  serious: '#ec835a',
  critical: '#d03b3b',
};

export function useSeries(dark) {
  return dark ? SERIES_DARK : SERIES_LIGHT;
}

export const AXIS = {
  tick: { fontSize: 11, fill: 'var(--muted)' },
  label: { fontSize: 11, fill: 'var(--text-2)' },
};

export const GRID_PROPS = {
  stroke: 'var(--grid)',
  strokeDasharray: '0',
  vertical: false,
};

export const fmtPct = (v, d = 1) =>
  v === null || v === undefined || Number.isNaN(v) ? '—' : `${(v * 100).toFixed(d)}%`;
export const fmtNum = (v, d = 0) =>
  v === null || v === undefined || Number.isNaN(v)
    ? '—'
    : v.toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d });
export const fmtMoney = (v, d = 0) =>
  v === null || v === undefined || Number.isNaN(v) ? '—' : `$${fmtNum(v, d)}`;
export const fmtCompact = (v) =>
  v === null || v === undefined || Number.isNaN(v)
    ? '—'
    : Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(v);
export const fmtSigned = (v, d = 2) =>
  v === null || v === undefined || Number.isNaN(v)
    ? '—'
    : `${v >= 0 ? '+' : ''}${v.toFixed(d)}`;
