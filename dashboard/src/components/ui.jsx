import React from 'react';

export function Card({ title, sub, footer, children, style }) {
  return (
    <section className="card" style={style}>
      {(title || sub) && (
        <div className="card-head">
          {title && <h3>{title}</h3>}
          {sub && <div className="card-sub">{sub}</div>}
        </div>
      )}
      {children}
      {footer && <div className="card-foot">{footer}</div>}
    </section>
  );
}

export function Tiles({ cols = 4, children }) {
  return (
    <div
      className="tiles"
      style={{ gridTemplateColumns: `repeat(${cols}, minmax(0,1fr))` }}
    >
      {children}
    </div>
  );
}

export function Tile({ label, value, note, tone }) {
  return (
    <div className="tile">
      <span className="tile-label">{label}</span>
      <span className="tile-value" style={tone ? { color: tone } : undefined}>
        {value}
      </span>
      {note && <span className="tile-note">{note}</span>}
    </div>
  );
}

export function Verdict({ label = 'Result', children, points }) {
  return (
    <div className="verdict">
      <div className="verdict-tag">{label}</div>
      <div className="verdict-body">
        <div className="verdict-lead">{children}</div>
        {points && (
          <div className="verdict-points">
            {points.map((p) => (
              <div className="verdict-point" key={p.label}>
                <span className="verdict-value" style={p.tone ? { color: p.tone } : undefined}>
                  {p.value}
                </span>
                <span className="verdict-label">{p.label}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function Callout({ children, neutral }) {
  return <div className={`callout${neutral ? ' neutral' : ''}`}>{children}</div>;
}

export function Legend({ items }) {
  return (
    <div className="legend">
      {items.map((it) => (
        <span className="legend-item" key={it.label}>
          <span className="swatch" style={{ background: it.color }} />
          {it.label}
        </span>
      ))}
    </div>
  );
}

export function Table({ columns, rows, highlight }) {
  return (
    <div className="tbl-wrap">
      <table>
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.key} className={c.num ? 'num' : undefined}
                style={c.width ? { width: c.width } : undefined}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.key ?? i}
              className={highlight && highlight(r, i) ? 'highlight' : undefined}>
              {columns.map((c) => (
                <td key={c.key} className={c.num ? 'num' : undefined}>
                  {c.render ? c.render(r, i) : r[c.key]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function MiniBar({ value, max, color, label }) {
  const w = Math.max(2, Math.min(100, (Math.abs(value) / max) * 100));
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, justifyContent: 'flex-end' }}>
      <span style={{ fontVariantNumeric: 'tabular-nums' }}>{label}</span>
      <div className="bar-track" style={{ width: 78 }}>
        <div className="bar-fill" style={{ width: `${w}%`, background: color, left: 0 }} />
      </div>
    </div>
  );
}

export function ChartTooltip({ active, payload, label, labelFormatter, valueFormatter }) {
  if (!active || !payload || !payload.length) return null;
  return (
    <div className="tooltip">
      {label !== undefined && (
        <div className="tooltip-label">
          {labelFormatter ? labelFormatter(label) : label}
        </div>
      )}
      {payload
        .filter((p) => p.value !== null && p.value !== undefined)
        .map((p, i) => (
          <div className="tooltip-row" key={i}>
            <span
              className="swatch"
              style={{ background: p.color || p.stroke || p.fill, margin: 0 }}
            />
            <span style={{ color: 'var(--text-2)' }}>{p.name}</span>
            <span>{valueFormatter ? valueFormatter(p.value, p) : p.value}</span>
          </div>
        ))}
    </div>
  );
}

export function Source({ children }) {
  return <div className="footnote">{children}</div>;
}

/**
 * Sits at the top of each offline study page and says, plainly, how it relates
 * to the live pipeline: same method, more of it.
 */
export function DeepRef({ stage, depth, onNavigate }) {
  return (
    <div className="deepref">
      <span className="deepref-tag">Deep reference</span>
      <span>
        The long-form, offline version of live step <b>{stage}</b>. Same methods,
        {' '}{depth}{' '}— more than a run you watch can fit.{' '}
        <button className="linkish" onClick={() => onNavigate?.('live')}>
          run this step live
        </button>
        {' · '}
        <button className="linkish" onClick={() => onNavigate?.('guide')}>
          how it fits together
        </button>
      </span>
    </div>
  );
}
