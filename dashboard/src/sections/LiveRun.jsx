import React, { useState } from 'react';
import { Card, Callout, Table, Tiles, Tile } from '../components/ui';
import PipelineFlow from '../components/PipelineFlow';
import { useRun } from '../live/RunContext';
import staticCatalogue from '../data/catalogue.json';
import { STAGE_VIEWS } from '../live/StageViews';
import { fmtNum, fmtPct } from '../theme';

const STAGE_TITLE = {
  generate: 'Generate the market',
  forecast: 'Forecast demand',
  elasticity: 'Estimate price elasticity',
  pricing: 'Choose a pricing policy',
  experiment: 'Design the experiment',
  dispatch: 'Match riders to drivers',
};

// how each stage's ladder is scored, and which columns to show
const LADDER_COLS = {
  forecast: [
    { key: 'mase', label: 'MASE', fmt: (m) => m.mase?.toFixed(4), best: 'min' },
    { key: 'mae', label: 'MAE', fmt: (m) => m.mae?.toFixed(2) },
    { key: 'rmse', label: 'RMSE', fmt: (m) => m.rmse?.toFixed(2) },
    { key: 'bias', label: 'Bias', fmt: (m) => (m.bias >= 0 ? '+' : '') + m.bias?.toFixed(2) },
  ],
  elasticity: [
    { key: 'estimate', label: 'Estimate', fmt: (m) => m.estimate?.toFixed(4) },
    { key: 'se', label: 'SE', fmt: (m) => m.se?.toFixed(4) },
    { key: 'bias_pct', label: 'Bias', fmt: (m) => `${m.bias_pct >= 0 ? '+' : ''}${m.bias_pct?.toFixed(1)}%`, best: 'absmin' },
    { key: 'covers_truth', label: 'CI covers truth',
      fmt: (m) => (m.covers_truth ? 'yes' : 'no'), tone: (m) => (m.covers_truth ? 'up' : 'down') },
  ],
  pricing: [
    { key: 'rides', label: 'Rides', fmt: (m) => fmtNum(m.rides) },
    { key: 'gross_bookings', label: 'Bookings', fmt: (m) => `$${fmtNum(m.gross_bookings)}` },
    { key: 'avg_wait', label: 'Wait', fmt: (m) => `${m.avg_wait?.toFixed(2)}m` },
    { key: 'unavailability', label: 'Unavail.', fmt: (m) => fmtPct(m.unavailability, 2) },
    { key: 'welfare', label: 'Welfare', fmt: (m) => `$${fmtNum(m.welfare)}`, best: 'max' },
  ],
  experiment: [
    { key: 'mean_estimate', label: 'Estimate', fmt: (m) => `${(m.mean_estimate * 100)?.toFixed(2)}%` },
    { key: 'bias', label: 'Bias (pp)', best: 'absmin',
      fmt: (m) => `${m.bias >= 0 ? '+' : ''}${(m.bias * 100)?.toFixed(2)}`
        + (typeof m.bias_se === 'number' ? ` ± ${(m.bias_se * 100).toFixed(2)}` : '') },
    { key: 'sd', label: 'SD (pp)', fmt: (m) => (m.sd * 100)?.toFixed(2) },
    { key: 'coverage_95', label: 'Coverage',
      fmt: (m) => fmtPct(m.coverage_95, 0), tone: (m) => (m.coverage_95 >= 0.8 ? 'up' : 'down') },
    { key: 'rmse', label: 'RMSE (pp)', fmt: (m) => (m.rmse * 100)?.toFixed(2), best: 'min' },
  ],
  dispatch: [
    { key: 'fill_rate', label: 'Requests served', fmt: (m) => fmtPct(m.fill_rate, 2), best: 'max' },
    { key: 'unavailability', label: 'Gave up', fmt: (m) => fmtPct(m.unavailability, 2) },
    { key: 'pickup_min', label: 'Pickup', fmt: (m) => `${m.pickup_min?.toFixed(2)}m` },
    { key: 'total_wait_min', label: 'Total wait', fmt: (m) => `${m.total_wait_min?.toFixed(2)}m` },
    { key: 'driver_earnings_hr', label: 'Driver $/hr', fmt: (m) => `$${m.driver_earnings_hr?.toFixed(2)}` },
  ],
};

function StageCard({ index, stageKey, stage, catalogue, register, dark }) {
  const meta = catalogue?.stages?.find((s) => s.key === stageKey);
  const ladder = catalogue?.ladders?.[stageKey] ?? [];
  const [detail, setDetail] = useState(false);
  const View = STAGE_VIEWS[stageKey];
  const cols = LADDER_COLS[stageKey];

  const rows = ladder.map((a) => {
    const live = stage.approaches[a.id];
    return { ...a, live, metrics: live?.metrics, state: live?.state ?? 'pending' };
  });
  const chosenId = stage.result?.chosen?.id;
  const chosenLevel = stage.result?.chosen?.level;

  // Best value per scored column, so a reader can see when a losing approach
  // still won on some individual measure - which is the interesting case.
  const bestByCol = {};
  (cols ?? []).forEach((c) => {
    if (!c.best) return;
    const vals = rows
      .map((r) => r.metrics?.[c.key])
      .filter((v) => typeof v === 'number' && Number.isFinite(v));
    if (!vals.length) return;
    bestByCol[c.key] = c.best === 'max' ? Math.max(...vals)
      : c.best === 'absmin' ? vals.reduce((a, b) => (Math.abs(b) < Math.abs(a) ? b : a))
        : Math.min(...vals);
  });

  return (
    <section
      className={`stage${stage.status === 'running' ? ' is-running' : ''}${stage.status === 'done' ? ' is-done' : ''}`}
      ref={register}
      id={`stage-${stageKey}`}
    >
      <div className="stage-head">
        <div className="stage-num">{index}</div>
        <div style={{ minWidth: 0 }}>
          <h3>{STAGE_TITLE[stageKey]}</h3>
          <div className="stage-sub">{meta?.short}</div>
        </div>
        <div className="stage-status">
          {stage.status === 'pending' && 'queued'}
          {stage.status === 'running' && <><span className="spin" /> running</>}
          {stage.status === 'done' && `done · ${stage.elapsed}s`}
          {stage.status === 'failed' && <span className="down">failed</span>}
        </div>
      </div>

      <div className="stage-body">
        {stage.status === 'running' && (
          <>
            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${stage.pct}%` }} />
            </div>
            <div className="progress-note">{stage.note ?? 'working…'}</div>
          </>
        )}

        {meta && (
          <div className="explain">
            <p>
              <span className="explain-tag">In plain terms</span>
              {meta.simple}
            </p>
            {detail && (
              <>
                <p style={{ color: 'var(--text-2)' }}>
                  <span className="explain-tag">Technically</span>
                  {meta.advanced}
                </p>
                <p style={{ color: 'var(--text-2)' }}>
                  <span className="explain-tag">Why it is here</span>
                  {meta.why}
                </p>
              </>
            )}
            <button className="theme-toggle" onClick={() => setDetail((d) => !d)}>
              {detail ? 'Hide the technical version' : 'Show the technical version'}
            </button>
          </div>
        )}

        {ladder.length > 0 && (
          <>
            <Table
              highlight={(r) => r.id === chosenId && r.level === chosenLevel}
              columns={[
                {
                  key: 'name',
                  label: `Approach (${ladder.length}, simplest first)`,
                  render: (r) => (
                    <>
                      <span className="level-chip">L{r.level}</span>
                      <span className={r.metrics ? 'cell-strong' : undefined}>{r.name}</span>
                      {r.state === 'running' && <> <span className="spin" /></>}
                      {detail && (
                        <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 2,
                          paddingLeft: 25, maxWidth: '58ch' }}>
                          {r.advanced} <em>Fails when:</em> {r.fails}
                        </div>
                      )}
                      {!detail && (
                        <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 1,
                          paddingLeft: 25, maxWidth: '58ch' }}>
                          {r.simple}
                        </div>
                      )}
                    </>
                  ),
                },
                ...cols.map((c) => ({
                  key: c.key, label: c.label, num: true,
                  render: (r) => {
                    if (!r.metrics) return <span style={{ color: 'var(--muted)' }}>—</span>;
                    const isBest = c.key in bestByCol && r.metrics[c.key] === bestByCol[c.key];
                    return (
                      <span
                        className={[c.tone ? c.tone(r.metrics) : null,
                          isBest ? 'cell-best' : null].filter(Boolean).join(' ')}
                        title={isBest ? `best ${c.label.toLowerCase()} in this ladder` : undefined}
                      >
                        {c.fmt(r.metrics)}
                      </span>
                    );
                  },
                })),
              ]}
              rows={rows}
            />
            {stage.result?.chosen && (
              <>
                <div className="winner">
                  <span className="explain-tag" style={{ marginRight: 0 }}>Chosen</span>
                  <b>{stage.result.chosen.name}</b>
                  {stage.result.metric_label && (
                    <span style={{ color: 'var(--text-2)' }}>
                      selected on {stage.result.metric_label}
                    </span>
                  )}
                </div>
                {stage.result.selection_rule && (
                  <div className={`rule-note${stage.result.met_bar === false ? ' rule-note-warn' : ''}`}>
                    Selection rule: {stage.result.selection_rule}.
                  </div>
                )}
              </>
            )}
          </>
        )}

        {stage.result && View && (
          <div style={{ marginTop: 14 }}>
            <View r={stage.result} dark={dark} />
          </div>
        )}
      </div>
    </section>
  );
}

export default function LiveRun({ dark, onNavigate }) {
  const run = useRun();
  const {
    engine, probe, catalogue: liveCatalogue, stages, stageOrder, status, mode, setMode,
    summary, elapsed, error, isRunning, start, runId, seed,
  } = run;
  const [active, setActive] = useState(null);
  const [seedText, setSeedText] = useState('');
  // the ladders and their explanations are bundled, so the page still reads as
  // a document with the engine down
  const catalogue = liveCatalogue ?? staticCatalogue;
  const refs = React.useRef({});

  const jump = (key) => {
    setActive(key);
    refs.current[key]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const modes = engine.info?.modes ?? {};

  return (
    <>
      <div className="eyebrow">01 · Live pipeline</div>
      <h1>Run the whole study, end to end, right now</h1>
      <p className="lede">
        Press run and the engine generates a fresh marketplace, then works through six
        steps on it. At every step it tries a ladder of approaches from the simplest
        thing that could work up to the most sophisticated, scores them, picks a winner,
        and hands that winner to the next step. Nothing below is pre-computed.
      </p>

      {engine.state === 'offline' && (
        <div className="offline-panel">
          <h3 style={{ marginBottom: 6 }}>The live engine is not running</h3>
          <p style={{ marginBottom: 8 }}>
            The models are Python — LightGBM, statsmodels, linearmodels — so the
            computation happens in a small local service rather than in the browser.
            Everything else in this dashboard works without it.
          </p>
          <p style={{ marginBottom: 8 }}>
            <strong>Windows:</strong> close this and double-click <code>start.bat</code>,
            which launches the engine and the front end together.
          </p>
          <p style={{ marginBottom: 8 }}>
            <strong>macOS / Linux:</strong>{' '}
            <code>pip install -r server/requirements.txt</code> then{' '}
            <code>python -m uvicorn app:app --port 8000 --app-dir server</code>
          </p>
          <button className="btn-primary" onClick={probe}>Check again</button>
          {engine.error && (
            <div className="rule-note" style={{ marginTop: 8 }}>
              Last error: {engine.error}
            </div>
          )}
        </div>
      )}

      <div className="run-bar">
        <span className={`engine-chip engine-${isRunning ? 'busy' : engine.state}`}>
          <span className="engine-dot" />
          {engine.state === 'online' && (isRunning ? 'engine running' : 'engine ready')}
          {engine.state === 'offline' && 'engine offline'}
          {engine.state === 'checking' && 'checking engine'}
        </span>

        <div className="seg" role="group" aria-label="Run depth">
          {['quick', 'full'].map((m) => (
            <button key={m} aria-pressed={mode === m} disabled={isRunning}
              onClick={() => setMode(m)}>
              {modes[m]?.label ?? m}
              {modes[m] ? ` · ~${modes[m].approx_seconds}s` : ''}
            </button>
          ))}
        </div>

        <label className="seed-field">
          seed
          <input
            type="text" inputMode="numeric" value={seedText} disabled={isRunning}
            placeholder="20260819"
            onChange={(e) => setSeedText(e.target.value.replace(/[^0-9]/g, '').slice(0, 9))}
            aria-label="Random seed (blank for the default)"
          />
        </label>

        <button className="btn-primary" disabled={engine.state !== 'online' || isRunning}
          onClick={() => start(mode, seedText.trim() === '' ? null : Number(seedText))}>
          {isRunning ? 'Running…' : status === 'completed' ? 'Run again' : 'Run the pipeline'}
        </button>

        <span className="spacer" />
        <span className="run-meta">
          {modes[mode]?.detail}
          {seed ? ' · ' : ''}
          {seed ? (
            <button className="linkish" onClick={() => setSeedText(String(seed))}
              title="Put this seed in the box to reproduce this run exactly">
              seed {seed}
            </button>
          ) : null}
          {runId ? ` · run ${runId.slice(0, 6)}` : ''}
          {elapsed ? ` · ${elapsed.toFixed(1)}s` : ''}
        </span>
      </div>

      {error && (
        <Callout>
          <strong>The run stopped.</strong> {error}
        </Callout>
      )}

      <PipelineFlow stages={stages} onSelect={jump} active={active} />

      {status === 'idle' && engine.state === 'online' && (
        <Callout>
          <strong>Nothing has run yet.</strong> A quick run takes about{' '}
          {modes.quick?.approx_seconds ?? 35} seconds and is enough to see every step
          and every result. Full depth widens the backtest and the randomisation draws,
          which mainly tightens the experiment-design numbers.
        </Callout>
      )}

      {summary && (
        <>
          <h2>What this run found</h2>
          <Tiles cols={5}>
            {summary.headline.map((h) => (
              <Tile
                key={h.stage}
                label={h.label}
                value={h.format === 'pp'
                  ? `${h.value >= 0 ? '+' : ''}${h.value.toFixed(1)}pp`
                  : `${h.value >= 0 ? '+' : ''}${(h.value * 100).toFixed(1)}%`}
                tone={(h.good_when_negative ? h.value <= 0 : h.value >= 0)
                  ? 'var(--good)' : 'var(--bad)'}
              />
            ))}
          </Tiles>
          <Card
            title="The chain, and what it was worth"
            sub="Every stage handed something to the next one. Re-running the winning pricing policy on deliberately naive inputs is the counterfactual that prices the whole chain."
          >
            <Table
              columns={[
                { key: 'k', label: 'Step' },
                { key: 'v', label: 'What it chose' },
                { key: 'h', label: 'What it handed on' },
              ]}
              rows={[
                { k: 'Forecast', v: summary.chosen.forecast,
                  h: `demand-forecast error σ = ${stages.forecast.result?.handoff.value.toFixed(3)} (a seasonal-naive baseline would hand on ${stages.forecast.result?.handoff.baseline_value.toFixed(3)})` },
                { k: 'Elasticity', v: summary.chosen.elasticity,
                  h: `β for 12 zone × peak cells, mean ${stages.elasticity.result?.handoff.value.toFixed(3)}` },
                { k: 'Pricing', v: summary.chosen.pricing,
                  h: 'the policy the experiment stage then tests' },
                { k: 'Experiment', v: summary.chosen.experiment,
                  h: `a measurement you can trust: ${fmtPct(stages.experiment.result?.chosen.coverage_95 ?? 0, 0)} interval coverage` },
                { k: 'Dispatch', v: summary.chosen.dispatch,
                  h: `${fmtPct(stages.dispatch.result?.chosen.fill_rate ?? 0, 1)} of requests served` },
              ]}
            />
            <div className="card-foot">
              Running the winning policy on a seasonal-naive forecast and the uncorrected
              OLS elasticity instead costs{' '}
              <strong>{(summary.chain.rides_gain * 100).toFixed(2)}% of rides</strong> and{' '}
              {(summary.chain.welfare_gain * 100).toFixed(2)}% of welfare. That is the
              value of the first three steps, measured on this run rather than assumed.
            </div>
          </Card>
        </>
      )}

      <h2>The run, step by step</h2>
      {stageOrder.map((key, i) => (
        <StageCard
          key={key}
          index={i + 1}
          stageKey={key}
          stage={stages[key]}
          catalogue={catalogue}
          dark={dark}
          register={(el) => { refs.current[key] = el; }}
        />
      ))}

      <Callout neutral>
        <strong>Reproducibility.</strong> Every run is seeded, so the same mode and seed
        give the same numbers. The heavier offline study — 400-day backtests, 60
        randomisation draws per design, the full estimand ladder — lives in the deep-dive
        pages; this live run is the same simulator and the same estimators at a depth
        that fits in a coffee break.{' '}
        <button className="theme-toggle" onClick={() => onNavigate?.('guide')}>
          How it all works →
        </button>
      </Callout>
    </>
  );
}
