import React from 'react';
import {
  ResponsiveContainer, ComposedChart, Line, Area, Bar, BarChart, XAxis, YAxis,
  CartesianGrid, Tooltip, ReferenceLine, Cell,
} from 'recharts';
import { Card, Tiles, Tile, Callout, Table, Legend, Verdict, ChartTooltip } from '../components/ui';
import { SERIES_LIGHT, SERIES_DARK, GRID_PROPS, fmtNum, fmtPct } from '../theme';
import forecast from '../data/forecast.json';

// Five series, not eight: the palette's adjacent-pair guarantees hold to eight
// slots but a line chart stops being readable long before that. The models left
// out are in the table above.
const CURVE_MODELS = [
  'Seasonal naive (t-168)',
  'Historical mean (r,dow,hod)',
  'Ridge regression',
  'LightGBM',
  'LightGBM (no weather/events)',
];
// Explicit slot assignment rather than 0..4, so the two series the caption
// compares get the two strongest colours. This ordering was run through the
// palette validator and clears every adjacent-pair gate in both modes.
const CURVE_SLOTS = [1, 6, 2, 0, 7];

export default function Forecasting({ dark }) {
  const S = dark ? SERIES_DARK : SERIES_LIGHT;
  const h = forecast.headline;
  const best = h[0];
  const snaive = h.find((r) => r.model.startsWith('Seasonal naive'));
  const noexo = h.find((r) => r.model.includes('no weather'));
  const withexo = h.find((r) => r.model === 'LightGBM');
  const q = forecast.quantile;

  const worstMase = Math.max(...h.map((r) => r.mase));
  const series = forecast.example_series.map((r, i) => ({ ...r, i }));

  const curve = forecast.horizon_curve;
  const curveModels = CURVE_MODELS.filter((m) => m in (curve[0] || {}));

  const imp = forecast.importance.slice(0, 12);

  return (
    <>
      <div className="eyebrow">03 · Demand forecasting</div>
      <h1>How many requests are coming, and how sure are we?</h1>
      <p className="lede">
        A surge controller is only as good as the demand forecast it prices against.
        Nine models (eight of them at every horizon), six horizons, four
        rolling-origin folds over 400 simulated days
        of six-zone hourly demand — scored on MASE against a seasonal-naive baseline,
        then extended to prediction intervals that are calibrated rather than hoped for.
      </p>

      <Verdict
        points={[
          { value: best.mase.toFixed(3), label: `MASE · ${best.model}` },
          { value: `−${((1 - best.mase / snaive.mase) * 100).toFixed(0)}%`,
            label: 'error vs. seasonal naive', tone: 'var(--good)' },
          { value: fmtPct(best.wape, 2), label: 'weighted absolute % error' },
          { value: `${fmtPct(q.coverage_80, 0)} → ${fmtPct(q.coverage_80_conformal, 0)}`,
            label: '80% interval coverage, conformalised', tone: 'var(--good)' },
        ]}
      >
        <strong>Gradient boosting on lag, calendar and weather features wins</strong>, in
        the same order the M5 competition found — and the interesting part is not the
        point forecast but the interval: raw quantile regression claims 80% coverage and
        delivers {fmtPct(q.coverage_80, 0)}. Conformalising it on a held-out window fixes
        that, at the cost of a{' '}
        {(((q.mean_interval_width_conformal / q.mean_interval_width) - 1) * 100).toFixed(0)}%
        wider band.
      </Verdict>

      <Callout>
        <strong>Protocol first, models second.</strong> Every number below comes from a
        rolling-origin backtest: train on everything before day <em>T</em>, test on the
        following 14 days, repeat four times. No random splits, because ride-hail demand
        is non-stationary by construction and cross-validation systematically
        understates error when it is (Cerqueira, Torgo &amp; Mozetič). Every lag is
        shifted by at least the forecast horizon, so nothing leaks.
      </Callout>

      <h2>One hour ahead</h2>
      <Tiles cols={4}>
        <Tile
          label="Best model"
          value={best.mase.toFixed(3)}
          note={`MASE · ${best.model}`}
        />
        <Tile
          label="Improvement over seasonal naive"
          value={`−${((1 - best.mase / snaive.mase) * 100).toFixed(0)}%`}
          note={`MASE ${snaive.mase.toFixed(3)} → ${best.mase.toFixed(3)}`}
          tone="var(--good)"
        />
        <Tile
          label="Weighted absolute % error"
          value={fmtPct(best.wape, 2)}
          note={`MAE ${best.mae.toFixed(1)} rides on a mean of ${q.mean_actual.toFixed(0)}`}
        />
        <Tile
          label="80% interval coverage"
          value={fmtPct(q.coverage_80_conformal, 1)}
          note={`up from ${fmtPct(q.coverage_80, 1)} before conformal calibration`}
          tone="var(--good)"
        />
      </Tiles>

      <Card
        title="Model leaderboard, 1-hour horizon"
        sub="Averaged over four rolling-origin folds. MASE is MAE divided by the in-sample MAE of the seasonal-naive benchmark, so 1.0 means 'no better than repeating last week'."
      >
        <Table
          highlight={(r) => r.model === best.model}
          columns={[
            { key: 'model', label: 'Model' },
            { key: 'mase', label: 'MASE', num: true,
              render: (r) => (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8,
                  justifyContent: 'flex-end' }}>
                  <span className="cell-strong">{r.mase.toFixed(4)}</span>
                  <div className="bar-track" style={{ width: 84 }}>
                    <div className="bar-fill" style={{
                      width: `${(r.mase / worstMase) * 100}%`,
                      background: r.model.includes('LightGBM') ? S[0]
                        : r.model.toLowerCase().includes('naive') ? S[1] : S[2],
                    }} />
                  </div>
                </div>
              ) },
            { key: 'mae', label: 'MAE', num: true, render: (r) => r.mae.toFixed(2) },
            { key: 'rmse', label: 'RMSE', num: true, render: (r) => r.rmse.toFixed(2) },
            { key: 'wape', label: 'WAPE', num: true, render: (r) => fmtPct(r.wape, 2) },
            { key: 'bias', label: 'Bias', num: true,
              render: (r) => (
                <span className={Math.abs(r.bias) > 3 ? 'down' : undefined}>
                  {r.bias >= 0 ? '+' : ''}{r.bias.toFixed(2)}
                </span>
              ) },
          ]}
          rows={h}
        />
        <div className="card-foot">
          Three things worth noticing. <strong>One:</strong> the ordering matches the M5
          competition result — gradient boosting on lag features wins on a hierarchical
          demand panel with exogenous drivers, and a Poisson objective helps because the
          target is a non-negative count with variance that grows with the mean.{' '}
          <strong>Two:</strong> the gap between LightGBM and a plain historical
          region×day×hour mean is only{' '}
          {((1 - best.mase / h.find((r) => r.model.startsWith('Historical')).mase) * 100).toFixed(0)}%
          — a reminder that most of ride-hail demand is calendar. <strong>Three:</strong>{' '}
          the bias column is a warning, not a footnote — see below.
        </div>
      </Card>

      <div className="grid grid-2">
        <Card
          title="Accuracy decays with horizon — and context is what decays slowest"
          sub="MASE by forecast horizon. The gap between the two LightGBM variants is the value of knowing the weather forecast and the event calendar."
        >
          <Legend items={curveModels.map((m, i) => ({ label: m, color: S[CURVE_SLOTS[i]] }))} />
          <ResponsiveContainer width="100%" height={250}>
            <ComposedChart data={curve} margin={{ top: 8, right: 12, left: -12, bottom: 4 }}>
              <CartesianGrid {...GRID_PROPS} />
              <XAxis
                dataKey="horizon" tick={{ fontSize: 10.5 }} tickLine={false}
                axisLine={{ stroke: 'var(--axis)' }}
                tickFormatter={(v) => `${v}h`}
              />
              <YAxis tick={{ fontSize: 10.5 }} axisLine={false} tickLine={false}
                width={46} domain={[0.55, 1.0]} />
              <Tooltip
                content={
                  <ChartTooltip
                    labelFormatter={(v) => `${v}-hour horizon`}
                    valueFormatter={(v) => v.toFixed(4)}
                  />
                }
              />
              <ReferenceLine y={1} stroke="var(--axis)" strokeDasharray="3 3" />
              {curveModels.map((m, i) => (
                <Line isAnimationActive={false}
                  key={m} type="monotone" dataKey={m} name={m}
                  stroke={S[CURVE_SLOTS[i]]} strokeWidth={2}
                  strokeDasharray={m.includes('no weather') ? '5 3' : undefined}
                  dot={{ r: 3 }}
                />
              ))}
            </ComposedChart>
          </ResponsiveContainer>
          <div className="card-foot">
            Five of the nine models are drawn; the rest are in the table above.
            The weather feature here is a <em>forecast</em>, not the realised value:
            it carries additive noise growing as √h, so a dry hour can be forecast wet
            and vice versa, and the ablation measures the worth of a weather feed rather
            than of clairvoyance. It is still a generous forecast — a real one is worse
            — so treat this as an upper bound on the value of the feed. Even so, at a
            1-hour horizon dropping weather and events costs{' '}
            {(((noexo.mase - withexo.mase) / withexo.mase) * 100).toFixed(1)}% of
            accuracy; at 24 hours it costs{' '}
            {(() => {
              const r = curve.find((c) => c.horizon === 24);
              return (((r['LightGBM (no weather/events)'] - r['LightGBM']) / r['LightGBM']) * 100).toFixed(1);
            })()}%. Recent history carries the short horizon; when it goes stale, context
            is what is left. That is the argument for wiring a weather feed and an event
            calendar into a pricing forecast rather than treating them as nice-to-haves.
          </div>
        </Card>

        <Card
          title="What the model leans on"
          sub="LightGBM split-count importance, top 12 features, final fold. Not a causal statement — a description of where the tree splits are spent."
        >
          <ResponsiveContainer width="100%" height={310}>
            <BarChart
              data={imp} layout="vertical"
              margin={{ top: 4, right: 16, left: 92, bottom: 4 }}
            >
              <CartesianGrid {...GRID_PROPS} horizontal={false} vertical />
              <XAxis type="number" tick={{ fontSize: 10.5 }} tickLine={false}
                axisLine={{ stroke: 'var(--axis)' }}
                tickFormatter={(v) => `${(v * 100).toFixed(0)}%`} />
              <YAxis
                type="category" dataKey="feature" width={90} interval={0}
                tick={{ fontSize: 10 }} tickLine={false} axisLine={false}
              />
              <Tooltip content={<ChartTooltip valueFormatter={(v) => fmtPct(v, 1)} />} />
              <Bar isAnimationActive={false} dataKey="importance" name="Share of splits" radius={[0, 4, 4, 0]}>
                {imp.map((r, i) => (
                  <Cell
                    key={i}
                    fill={r.feature.includes('rain') || r.feature.includes('event')
                      ? S[1]
                      : r.feature.startsWith('roll') || r.feature.startsWith('lag')
                        ? S[0] : S[2]}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
          <div className="card-foot">
            Lags dominate: the eight <code>lag_*</code> features take{' '}
            {fmtPct(imp.filter((r) => r.feature.startsWith('lag_'))
              .reduce((a, b) => a + b.importance, 0), 0)} of the splits against{' '}
            {fmtPct(imp.filter((r) => r.feature.startsWith('roll'))
              .reduce((a, b) => a + b.importance, 0), 0)} for the rolling statistics, and{' '}
            <code>lag_1</code> is the single largest. Split count is a crude importance
            measure — it rewards features with many usable thresholds — so read this as
            "where the model spends its capacity", not "what matters".
            <span className="swatch" style={{ background: S[1], marginLeft: 8, marginRight: 4 }} />
            The weather feature earns a visible share despite firing rarely, which is why
            removing it costs accuracy out of proportion to its frequency.
          </div>
        </Card>
      </div>

      <h2>Point forecasts are not enough</h2>
      <Callout>
        <strong>Positioning supply is a decision under uncertainty.</strong> A single
        number cannot say "do not send drivers here — the variance is too high". Uber's
        published driver-guidance system predicts a full distribution and deliberately
        suppresses guidance where variance is excessive. So the model here has quantile
        heads — and, because quantile regression carries no coverage guarantee, they are
        conformalised on a held-out calibration window.
      </Callout>

      <Card
        title="One zone, one week: actual demand against a calibrated P10–P90 band"
        sub="Downtown Core, final backtest fold, 1-hour-ahead forecasts. The band is the conformalised 80% interval."
      >
        <Legend
          items={[
            { label: 'P10–P90 interval (conformalised)', color: S[0] },
            { label: 'Actual rides', color: 'var(--text-1)' },
            { label: 'P50 forecast', color: S[0] },
            { label: 'Seasonal naive', color: S[1] },
          ]}
        />
        <ResponsiveContainer width="100%" height={260}>
          <ComposedChart data={series} margin={{ top: 8, right: 12, left: -12, bottom: 4 }}>
            <CartesianGrid {...GRID_PROPS} />
            <XAxis
              dataKey="i" tick={{ fontSize: 10 }} tickLine={false}
              axisLine={{ stroke: 'var(--axis)' }} interval={11}
              tickFormatter={(v) => `d${Math.floor(v / 24) + 1} ${String(series[v]?.hod ?? '').padStart(2, '0')}h`}
            />
            <YAxis tick={{ fontSize: 10.5 }} axisLine={false} tickLine={false} width={44} />
            <Tooltip
              content={
                <ChartTooltip
                  labelFormatter={(v) =>
                    `Day ${Math.floor(v / 24) + 1}, ${String(series[v]?.hod ?? '').padStart(2, '0')}:00`}
                  valueFormatter={(v) => fmtNum(v, 0)}
                />
              }
            />
            <Area isAnimationActive={false}
              type="monotone" dataKey="p90" name="P90"
              stroke="none" fill={S[0]} fillOpacity={0.16}
            />
            <Area isAnimationActive={false}
              type="monotone" dataKey="p10" name="P10"
              stroke="none" fill="var(--surface)" fillOpacity={1}
            />
            <Line isAnimationActive={false} type="monotone" dataKey="p50" name="P50 forecast"
              stroke={S[0]} strokeWidth={2} dot={false} />
            <Line isAnimationActive={false} type="monotone" dataKey="seasonal_naive" name="Seasonal naive"
              stroke={S[1]} strokeWidth={1.5} dot={false} strokeDasharray="4 3" />
            <Line isAnimationActive={false} type="monotone" dataKey="actual" name="Actual"
              stroke="var(--text-1)" strokeWidth={2} dot={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </Card>

      <div className="grid grid-3">
        <Card title="Pinball loss by quantile" sub="Lower is better; the P50 head is the hardest to fit because it carries the most mass.">
          <Table
            columns={[
              { key: 'k', label: 'Quantile' },
              { key: 'v', label: 'Pinball loss', num: true },
            ]}
            rows={[
              { k: 'P10', v: q.pinball_p10.toFixed(3) },
              { k: 'P50', v: q.pinball_p50.toFixed(3) },
              { k: 'P90', v: q.pinball_p90.toFixed(3) },
            ]}
          />
        </Card>
        <Card title="Conformal calibration" sub="Split conformal on a 10-day held-out window inside the training period.">
          <Table
            columns={[
              { key: 'k', label: '' },
              { key: 'raw', label: 'Raw', num: true },
              { key: 'cal', label: 'Conformalised', num: true },
            ]}
            rows={[
              {
                k: 'Coverage of the 80% band',
                raw: fmtPct(q.coverage_80, 1),
                cal: <span className="cell-strong up">{fmtPct(q.coverage_80_conformal, 1)}</span>,
              },
              {
                k: 'Mean interval width (rides)',
                raw: q.mean_interval_width.toFixed(1),
                cal: q.mean_interval_width_conformal.toFixed(1),
              },
              {
                k: 'Adjustment applied',
                raw: '—',
                cal: `±${q.conformal_adjustment.toFixed(2)}`,
              },
            ]}
          />
          <div className="card-foot">
            Raw quantile regression under-covered by{' '}
            {((0.8 - q.coverage_80) * 100).toFixed(1)} points — an interval that claims
            80% and delivers {(q.coverage_80 * 100).toFixed(0)}% will under-position
            supply exactly when it matters. The price of fixing it is a{' '}
            {(((q.mean_interval_width_conformal / q.mean_interval_width) - 1) * 100).toFixed(0)}%
            wider band.
          </div>
        </Card>
        <Card title="Rolling-origin folds" sub="Each fold trains on everything before its test window. All nine models are fitted on all four.">
          <Table
            columns={[
              { key: 'fold', label: 'Fold', render: (r) => `#${r.fold + 1}` },
              { key: 'test_start_day', label: 'Test days', num: true,
                render: (r) => `${r.test_start_day}–${r.test_end_day}` },
              { key: 'n_train', label: 'Train', num: true,
                render: (r) => fmtNum(r.n_train) },
              { key: 'lightgbm_mae', label: 'MAE gbm/naive', num: true,
                render: (r) => `${r.lightgbm_mae.toFixed(1)} / ${r.seasonal_naive_mae.toFixed(1)}` },
            ]}
            rows={forecast.folds}
          />
        </Card>
      </div>

      <Callout neutral>
        <strong>The bias column, honestly.</strong> Every tree-based model here
        under-forecasts by roughly {withexo.bias.toFixed(1)} rides per region-hour on a
        mean of {q.mean_actual.toFixed(0)}. That is not a tuning failure — the simulated
        market grows about 0.035% a day, and a tree cannot extrapolate beyond levels it
        saw in training. Exponentially recency-weighting the training rows cuts the bias
        from {withexo.bias.toFixed(2)} to{' '}
        {h.find((r) => r.model.includes('recency')).bias.toFixed(2)} at a cost in MASE
        ({withexo.mase.toFixed(3)} → {h.find((r) => r.model.includes('recency')).mase.toFixed(3)}).
        Which trade you want depends on the consumer: a surge controller that inverts a
        conversion curve to hit a service target cares about the level, so it should take
        the recency-weighted model; a ranking use case should take the sharper one.
        Notably the model <em>without</em> weather and events has near-zero bias
        ({noexo.bias.toFixed(2)}) and worse accuracy — proof that low bias alone is not a
        quality signal.
      </Callout>
    </>
  );
}
