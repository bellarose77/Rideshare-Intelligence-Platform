import React from 'react';

/**
 * How the two processes fit together. Deliberately literal: the boxes are
 * files you can open, the arrows are HTTP calls you can watch in devtools.
 */

const BOX = (x, y, w, h, title, items, tone) => ({ x, y, w, h, title, items, tone });

const BOXES = [
  BOX(0, 46, 250, 214, 'Your browser · React + Vite', [
    'LiveRun.jsx — the run page',
    'RunContext.jsx — state + EventSource',
    'StageViews.jsx — one chart set per stage',
    'PipelineFlow.jsx — this kind of diagram',
    'Guide / Data spec / 5 study pages',
  ], 'client'),
  BOX(384, 46, 250, 214, 'Python engine · FastAPI', [
    'uvicorn app:app on port 8000',
    'app.py - routes and the run registry',
    'one background thread per run',
    'every event buffered with a seq number',
    'so a reload replays, it does not restart',
    'serves the built dashboard too',
  ], 'server'),
  BOX(768, 46, 232, 214, 'The work itself', [
    'pipeline.py — the six stages',
    'methods.py — the approach ladders',
    'simulator.py — the marketplace',
    'numpy · pandas · scikit-learn',
    'lightgbm · statsmodels · linearmodels',
  ], 'engine'),
];

const ARROWS = [
  { x1: 250, x2: 384, y: 108, label: 'POST /api/runs', sub: '{ mode, seed }', dir: 1 },
  { x1: 250, x2: 384, y: 210, label: 'event stream', sub: 'one per approach', dir: -1, live: true },
  { x1: 634, x2: 768, y: 108, label: 'run_pipeline()', sub: 'emit(...)', dir: 1 },
  { x1: 634, x2: 768, y: 210, label: 'results', sub: 'plain JSON', dir: -1, live: true },
];

export default function SystemDiagram() {
  return (
    <div className="flow-wrap">
      <svg viewBox="0 0 1000 300" className="flow sys" role="img"
        aria-label="Architecture: React browser client, FastAPI engine, and the Python analysis code">
        <defs>
          <marker id="sys-arrow" viewBox="0 0 10 10" refX="9" refY="5"
            markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 0 L 10 5 L 0 10 z" fill="var(--axis)" />
          </marker>
          <marker id="sys-arrow-live" viewBox="0 0 10 10" refX="9" refY="5"
            markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 0 L 10 5 L 0 10 z" fill="var(--accent)" />
          </marker>
        </defs>

        <text x="0" y="18" className="flow-caption">
          Two processes. The browser holds no model code; the engine holds no chart code.
        </text>

        {BOXES.map((b) => (
          <g key={b.title} className={`sys-box sys-${b.tone}`}>
            <rect x={b.x} y={b.y} width={b.w} height={b.h} rx="10" />
            <text x={b.x + 14} y={b.y + 25} className="sys-title">{b.title}</text>
            {b.items.map((it, i) => (
              <text key={it} x={b.x + 14} y={b.y + 52 + i * 21} className="sys-item">
                {it}
              </text>
            ))}
          </g>
        ))}

        {ARROWS.map((a) => {
          const [from, to] = a.dir === 1 ? [a.x1 + 4, a.x2 - 5] : [a.x2 - 4, a.x1 + 5];
          return (
            <g key={`${a.label}${a.y}`}>
              <line x1={from} y1={a.y} x2={to} y2={a.y}
                stroke={a.live ? 'var(--accent)' : 'var(--axis)'} strokeWidth="1.5"
                strokeDasharray={a.live ? '4 3' : undefined}
                markerEnd={a.live ? 'url(#sys-arrow-live)' : 'url(#sys-arrow)'} />
              <text x={(a.x1 + a.x2) / 2} y={a.y - 20} textAnchor="middle"
                className={`sys-label${a.live ? ' sys-label-live' : ''}`}>{a.label}</text>
              <text x={(a.x1 + a.x2) / 2} y={a.y - 8} textAnchor="middle"
                className="sys-sub">{a.sub}</text>
            </g>
          );
        })}

        <text x="0" y="288" className="flow-caption">
          Nothing is precomputed on the live page. Press Run and the numbers you
          see are produced by that Python process, in that order, while you watch.
        </text>
      </svg>
    </div>
  );
}
