import React from 'react';

/**
 * The system diagram. Six stages left to right, with the hand-off between
 * each pair labelled, because the hand-offs are the point: this is a chain,
 * not five separate studies.
 *
 * `stages` is the live status map from RunContext; when a run is in flight the
 * nodes colour themselves and the hand-off labels fill in with real values.
 */

const NODES = [
  { key: 'generate', n: '1', title: 'Generate', sub: 'simulate the market' },
  { key: 'forecast', n: '2', title: 'Forecast', sub: 'how much demand?' },
  { key: 'elasticity', n: '3', title: 'Elasticity', sub: 'how price-sensitive?' },
  { key: 'pricing', n: '4', title: 'Price', sub: 'what to charge' },
  { key: 'experiment', n: '5', title: 'Experiment', sub: 'did it work?' },
  { key: 'dispatch', n: '6', title: 'Dispatch', sub: 'who takes the ride' },
];

const HANDOFF = {
  generate: 'the dataset',
  forecast: 'forecast error',
  elasticity: 'elasticity belief',
  pricing: 'chosen policy',
  experiment: 'verified effect',
};

const W = 1160;
const NODE_W = 168;
const GAP = 30;
const NODE_H = 84;
const TOP = 58;

function handoffValue(key, stages) {
  const r = stages?.[key]?.result;
  if (!r) return null;
  if (key === 'generate') return `${r.rows?.toLocaleString()} rows`;
  if (key === 'forecast') return r.handoff ? `σ ${r.handoff.value.toFixed(3)}` : null;
  if (key === 'elasticity') return r.handoff ? `β ≈ ${r.handoff.value.toFixed(2)}` : null;
  if (key === 'pricing') return r.chosen?.id ? r.chosen.id.toUpperCase() : null;
  if (key === 'experiment') return typeof r.truth === 'number'
    ? `${(r.truth * 100).toFixed(1)}% true`
    : null;
  return null;
}

function nodeMetric(key, stages) {
  const r = stages?.[key]?.result;
  if (!r) return null;
  switch (key) {
    case 'generate': return `${r.days}d · ${r.zones} zones`;
    case 'forecast': return r.chosen ? `MASE ${r.chosen.mase.toFixed(3)}` : null;
    case 'elasticity': return r.chosen ? `bias ${r.chosen.bias_pct >= 0 ? '+' : ''}${r.chosen.bias_pct.toFixed(1)}%` : null;
    case 'pricing': return r.chosen ? r.chosen.name.split(' - ')[0].replace('Best constant fare', 'static') : null;
    case 'experiment': return r.chosen ? `cov ${(r.chosen.coverage_95 * 100).toFixed(0)}%` : null;
    case 'dispatch': return r.chosen ? `fill ${(r.chosen.fill_rate * 100).toFixed(1)}%` : null;
    default: return null;
  }
}

export default function PipelineFlow({ stages, onSelect, active }) {
  const H = 208;
  return (
    <div className="flow-wrap">
      <svg viewBox={`0 0 ${W} ${H}`} className="flow">
        <title>
          Pipeline diagram: generate, forecast, elasticity, pricing, experiment,
          dispatch. Each box is a link to that step.
        </title>
        <defs>
          <marker id="flow-arrow" viewBox="0 0 10 10" refX="9" refY="5"
            markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 0 L 10 5 L 0 10 z" fill="var(--axis)" />
          </marker>
          <marker id="flow-arrow-live" viewBox="0 0 10 10" refX="9" refY="5"
            markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 0 L 10 5 L 0 10 z" fill="var(--accent)" />
          </marker>
        </defs>

        <text x={0} y={16} className="flow-caption">
          Each box picks a winner from a ladder of approaches. The label under each
          arrow is what it hands to the next box.
        </text>

        {NODES.map((node, i) => {
          const x = i * (NODE_W + GAP);
          const st = stages?.[node.key]?.status ?? 'pending';
          const pct = stages?.[node.key]?.pct ?? 0;
          const metric = nodeMetric(node.key, stages);
          const isActive = active === node.key;
          return (
            <g key={node.key} className={`flow-node flow-${st}${isActive ? ' flow-active' : ''}`}
              onClick={() => onSelect?.(node.key)}
              onKeyDown={(ev) => {
                if (ev.key === 'Enter' || ev.key === ' ') {
                  ev.preventDefault();
                  onSelect?.(node.key);
                }
              }}
              role="button" tabIndex={0}
              aria-label={`Step ${node.n}, ${node.title}: ${node.sub}. ${
                metric ?? (st === 'pending' ? 'queued' : st)}`}>
              <rect x={x} y={TOP} width={NODE_W} height={NODE_H} rx="10" />
              <text x={x + 13} y={TOP + 21} className="flow-n">{node.n}</text>
              <text x={x + 31} y={TOP + 21} className="flow-title">{node.title}</text>
              <text x={x + 13} y={TOP + 39} className="flow-sub">{node.sub}</text>
              {st === 'running' && (
                <>
                  <rect x={x + 13} y={TOP + 52} width={NODE_W - 26} height="5" rx="2.5"
                    className="flow-track" />
                  <rect x={x + 13} y={TOP + 52} width={Math.max(4, (NODE_W - 26) * pct / 100)}
                    height="5" rx="2.5" className="flow-fill" />
                  <text x={x + 13} y={TOP + 73} className="flow-metric">running… {pct}%</text>
                </>
              )}
              {st === 'done' && metric && (
                <text x={x + 13} y={TOP + 62} className="flow-metric">{metric}</text>
              )}
              {st === 'pending' && (
                <text x={x + 13} y={TOP + 62} className="flow-metric flow-muted">queued</text>
              )}
              {st === 'failed' && (
                <text x={x + 13} y={TOP + 62} className="flow-metric flow-bad">failed</text>
              )}
            </g>
          );
        })}

        {NODES.slice(0, -1).map((node, i) => {
          const x1 = i * (NODE_W + GAP) + NODE_W;
          const x2 = (i + 1) * (NODE_W + GAP);
          const y = TOP + NODE_H / 2;
          const mid = (x1 + x2) / 2;
          const done = stages?.[node.key]?.status === 'done';
          const val = handoffValue(node.key, stages);
          // The labels sit under the boxes, not in the 30px gap: the gap is far
          // too narrow for "elasticity belief" and the text would sit on top of
          // the neighbouring node.
          return (
            <g key={`a${i}`}>
              <line x1={x1 + 2} y1={y} x2={x2 - 4} y2={y}
                stroke={done ? 'var(--accent)' : 'var(--axis)'} strokeWidth="1.5"
                markerEnd={done ? 'url(#flow-arrow-live)' : 'url(#flow-arrow)'} />
              <line x1={mid} y1={y + 6} x2={mid} y2={TOP + NODE_H + 22}
                stroke={done ? 'var(--accent)' : 'var(--axis)'} strokeWidth="1"
                strokeDasharray="2 3" opacity="0.65" />
              <text x={mid} y={TOP + NODE_H + 36} textAnchor="middle"
                className={`flow-handoff${done ? ' flow-handoff-live' : ''}`}>
                {HANDOFF[node.key]}
              </text>
              {val && (
                <text x={mid} y={TOP + NODE_H + 50} textAnchor="middle"
                  className="flow-handoff flow-handoff-live">{val}</text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/** A taller, annotated version for the guide: inputs and outputs spelled out. */
export function PipelineFlowDetailed() {
  const rows = [
    { n: '1', title: 'Generate the market',
      inp: 'a seed and a mode', out: 'zone-hour history (rides, prices, waits, drivers)',
      note: 'the simulator plays a city forward hour by hour' },
    { n: '2', title: 'Forecast demand',
      inp: 'the history, minus anything after the fold cut-off',
      out: 'a chosen forecaster + its out-of-sample error',
      note: '8 approaches, rolling-origin backtest, MASE' },
    { n: '3', title: 'Estimate elasticity',
      inp: 'the history + a randomised price arm',
      out: 'a chosen estimator + β for each zone × peak',
      note: '7 estimators, graded on bias against the known truth' },
    { n: '4', title: 'Choose a pricing policy',
      inp: 'forecast error from 2, elasticity from 3',
      out: 'a chosen policy + its welfare, rides and wait times',
      note: '6 policies, including a grid-searched constant fare' },
    { n: '5', title: 'Design the experiment',
      inp: 'the policy from 4',
      out: 'a chosen design + the measurement error of each',
      note: '5 designs × N randomisation draws vs. a computable truth' },
    { n: '6', title: 'Match riders to drivers',
      inp: 'an identical, pre-generated rider stream',
      out: 'a chosen matcher + fill rate and wait times',
      note: '3 policies on a discrete-event city' },
  ];
  return (
    <div className="flow-detail">
      {rows.map((r, i) => (
        <div className="flow-row" key={r.n}>
          <div className="flow-row-n">{r.n}</div>
          <div className="flow-row-body">
            <div className="flow-row-title">{r.title}</div>
            <div className="flow-row-note">{r.note}</div>
            <div className="flow-io">
              <span className="flow-io-tag">in</span>
              <span>{r.inp}</span>
            </div>
            <div className="flow-io">
              <span className="flow-io-tag out">out</span>
              <span>{r.out}</span>
            </div>
          </div>
          {i < rows.length - 1 && <div className="flow-row-arrow">↓</div>}
        </div>
      ))}
    </div>
  );
}
