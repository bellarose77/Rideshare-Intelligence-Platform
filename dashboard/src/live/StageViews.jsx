/* oxlint-disable react/only-export-components -- STAGE_VIEWS is the lookup
   table these components exist for */
import React from 'react';
import {
  ResponsiveContainer, ComposedChart, BarChart, Bar, Line, Area, XAxis, YAxis,
  CartesianGrid, Tooltip, Cell, ReferenceLine, LabelList,
} from 'recharts';
import { Legend, Table, ChartTooltip } from '../components/ui';
import { SERIES_LIGHT, SERIES_DARK, SEQ, STATUS, GRID_PROPS, fmtNum, fmtPct, fmtCompact }
  from '../theme';

/**
 * One view per stage, rendered the moment that stage's result lands.
 * Every number here comes from the live run, not from a shipped file.
 */

const pal = (dark) => (dark ? SERIES_DARK : SERIES_LIGHT);

// ------------------------------------------------------------------ 1 -----
export function GenerateView({ r, dark }) {
  const S = pal(dark);
  const prof = r.hourly_profile.map((x) => ({ ...x, label: String(x.hod).padStart(2, '0') }));
  return (
    <>
      <div className="grid grid-2">
        <div>
          <div style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 2 }}>
            Requests arriving per zone-hour, averaged over the run
          </div>
          <ResponsiveContainer width="100%" height={150}>
            <ComposedChart data={prof} margin={{ top: 4, right: 8, left: -18, bottom: 0 }}>
              <CartesianGrid {...GRID_PROPS} />
              <XAxis dataKey="label" tick={{ fontSize: 10 }} interval={3} tickLine={false}
                axisLine={{ stroke: 'var(--axis)' }} />
              <YAxis tick={{ fontSize: 10 }} axisLine={false} tickLine={false} width={44} />
              <Tooltip content={<ChartTooltip labelFormatter={(v) => `${v}:00`}
                valueFormatter={(v) => fmtNum(v, 1)} />} />
              <Area isAnimationActive={false} type="monotone" dataKey="demand"
                name="Requests / hour" stroke={S[0]} fill={S[0]} fillOpacity={0.16}
                strokeWidth={2} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
        <div>
          <div style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 2 }}>
            Rider wait time and the surge multiplier that produced it
          </div>
          <Legend items={[{ label: 'Wait (min)', color: S[1] },
            { label: 'Multiplier ×10', color: S[3] }]} />
          <ResponsiveContainer width="100%" height={128}>
            <ComposedChart data={prof.map((x) => ({ ...x, m10: x.multiplier * 10 }))}
              margin={{ top: 4, right: 8, left: -18, bottom: 0 }}>
              <CartesianGrid {...GRID_PROPS} />
              <XAxis dataKey="label" tick={{ fontSize: 10 }} interval={3} tickLine={false}
                axisLine={{ stroke: 'var(--axis)' }} />
              <YAxis tick={{ fontSize: 10 }} axisLine={false} tickLine={false} width={44} />
              <Tooltip content={<ChartTooltip labelFormatter={(v) => `${v}:00`}
                valueFormatter={(v) => v.toFixed(2)} />} />
              <Line isAnimationActive={false} type="monotone" dataKey="eta" name="Wait (min)"
                stroke={S[1]} strokeWidth={2} dot={false} />
              <Line isAnimationActive={false} type="monotone" dataKey="m10"
                name="Multiplier ×10" stroke={S[3]} strokeWidth={2} dot={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div style={{ marginTop: 12 }}>
        <Table
          columns={[
            { key: 'region', label: 'Zone' },
            { key: 'requests_hr', label: 'Requests/hr', num: true,
              render: (x) => fmtNum(x.requests_hr, 1) },
            { key: 'rides_hr', label: 'Rides/hr', num: true,
              render: (x) => fmtNum(x.rides_hr, 1) },
            { key: 'conversion', label: 'Conversion', num: true,
              render: (x) => fmtPct(x.conversion, 1) },
            { key: 'wait_min', label: 'Wait', num: true,
              render: (x) => `${x.wait_min.toFixed(1)}m` },
            { key: 'multiplier', label: 'Avg mult', num: true,
              render: (x) => `${x.multiplier.toFixed(3)}×` },
            { key: 'drivers', label: 'Drivers online', num: true,
              render: (x) => fmtNum(x.drivers, 1) },
          ]}
          rows={r.zone_summary}
        />
      </div>
      <div className="card-foot">
        {fmtNum(r.rows)} rows · {r.days} days × 24 hours × {r.zones} zones ·{' '}
        {fmtCompact(r.totals.rides)} rides on {fmtCompact(r.totals.requests)} requests
        ({fmtPct(r.totals.conversion, 1)} conversion) · average fare $
        {r.totals.avg_fare.toFixed(2)} · average wait {r.totals.avg_wait.toFixed(2)} min.
        This is the dataset every later step reads.
      </div>
    </>
  );
}

// ------------------------------------------------------------------ 2 -----
export function ForecastView({ r, dark }) {
  const S = pal(dark);
  const q = r.quantile;
  const series = r.series ?? [];
  const imp = r.importance ?? [];
  return (
    <>
      <div className="grid grid-2">
        <div>
          <div style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 2 }}>
            One zone, one held-out week: actual requests against the winning forecast
            and its calibrated 80% band
          </div>
          <Legend items={[{ label: 'Actual', color: 'var(--text-1)' },
            { label: 'Forecast', color: S[0] }, { label: '80% band', color: S[0] }]} />
          <ResponsiveContainer width="100%" height={180}>
            <ComposedChart data={series} margin={{ top: 4, right: 8, left: -14, bottom: 0 }}>
              <CartesianGrid {...GRID_PROPS} />
              <XAxis dataKey="i" tick={{ fontSize: 10 }} interval={23} tickLine={false}
                axisLine={{ stroke: 'var(--axis)' }}
                tickFormatter={(v) => `d${Math.floor(v / 24) + 1}`} />
              <YAxis tick={{ fontSize: 10 }} axisLine={false} tickLine={false} width={42} />
              <Tooltip content={<ChartTooltip
                labelFormatter={(v) => `hour ${v}`}
                valueFormatter={(v) => fmtNum(v, 1)} />} />
              <Area isAnimationActive={false} type="monotone" dataKey="hi" name="upper"
                stroke="none" fill={S[0]} fillOpacity={0.16} />
              <Area isAnimationActive={false} type="monotone" dataKey="lo" name="lower"
                stroke="none" fill="var(--surface)" fillOpacity={1} />
              <Line isAnimationActive={false} type="monotone" dataKey="pred" name="Forecast"
                stroke={S[0]} strokeWidth={2} dot={false} />
              <Line isAnimationActive={false} type="monotone" dataKey="actual" name="Actual"
                stroke="var(--text-1)" strokeWidth={2} dot={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
        <div>
          <div style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 2 }}>
            Where the winning model spends its splits
          </div>
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={imp} layout="vertical"
              margin={{ top: 4, right: 40, left: 82, bottom: 4 }}>
              <CartesianGrid {...GRID_PROPS} horizontal={false} vertical />
              <XAxis type="number" tick={{ fontSize: 10 }} tickLine={false}
                axisLine={{ stroke: 'var(--axis)' }}
                tickFormatter={(v) => `${(v * 100).toFixed(0)}%`} />
              <YAxis type="category" dataKey="feature" width={80} interval={0}
                tick={{ fontSize: 9.5 }} tickLine={false} axisLine={false} />
              <Tooltip content={<ChartTooltip valueFormatter={(v) => fmtPct(v, 1)} />} />
              <Bar isAnimationActive={false} dataKey="importance" name="share of splits"
                fill={S[0]} radius={[0, 3, 3, 0]} barSize={11} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
      {q && (
        <div className="card-foot">
          <strong>Uncertainty, calibrated.</strong> Raw quantile regression claimed an 80%
          interval and delivered {fmtPct(q.coverage_raw, 1)}. Conformalising it on a
          held-out window moved that to <strong>{fmtPct(q.coverage_conformal, 1)}</strong>,
          at the cost of a {((q.width_conformal / q.width_raw - 1) * 100).toFixed(0)}%
          wider band. A surge controller that believes an over-confident interval
          under-positions supply exactly when it matters.
        </div>
      )}
    </>
  );
}

// ------------------------------------------------------------------ 3 -----
export function ElasticityView({ r, dark }) {
  const S = pal(dark);
  const fam = (f) => (f === 'experimental' ? S[2] : f === 'quasi-experimental' ? S[0] : S[1]);
  const bars = r.approaches.map((a) => ({
    ...a, short: a.name.replace('Instrument with a driver-supply shock', 'Supply-shock IV')
      .replace('Fuzzy RD at the surge rounding boundary', 'Fuzzy RD, rounding')
      .replace('Randomised price perturbation', 'Randomised experiment')
      .replace('OLS with zone / hour / day fixed effects', 'OLS + fixed effects')
      .replace('Naive OLS: rides on price', 'Naive OLS'),
  }));
  const seg = (r.segments ?? []).filter((x) => x.truth != null);
  const pooledCells = seg.filter((x) => x.pooled).length;
  return (
    <>
      <Legend items={[{ label: 'Observational', color: S[1] },
        { label: 'Quasi-experimental', color: S[0] },
        { label: 'Experimental', color: S[2] }]} />
      <ResponsiveContainer width="100%" height={210}>
        <BarChart data={bars} layout="vertical"
          margin={{ top: 10, right: 60, left: 138, bottom: 6 }}>
          <CartesianGrid {...GRID_PROPS} horizontal={false} vertical />
          <XAxis type="number" tick={{ fontSize: 10 }} tickLine={false}
            axisLine={{ stroke: 'var(--axis)' }} domain={[0, 'dataMax']}
            tickFormatter={(v) => v.toFixed(1)} />
          <YAxis type="category" dataKey="short" width={136} tick={{ fontSize: 10 }}
            tickLine={false} axisLine={false} />
          <Tooltip content={<ChartTooltip valueFormatter={(v) => v.toFixed(4)} />} />
          <ReferenceLine x={r.truth} stroke="var(--accent)" strokeDasharray="4 3"
            label={{ value: `truth ${r.truth.toFixed(2)}`, position: 'top',
              fontSize: 10, fill: 'var(--accent)' }} />
          <Bar isAnimationActive={false} dataKey="estimate" name="estimate"
            barSize={13} radius={[0, 3, 3, 0]}>
            {bars.map((b, i) => <Cell key={i} fill={fam(b.family)} />)}
            <LabelList dataKey="estimate" position="right" fontSize={10}
              fill="var(--text-2)" formatter={(v) => v.toFixed(3)} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
      {seg.length > 0 && (
        <div className="card-foot">
          <strong>Handed downstream:</strong> {seg.length} zone × peak elasticities, mean{' '}
          {r.handoff.value.toFixed(3)}. The pricing controller in the next step inverts
          these to turn a service target into a price, so a biased estimate here becomes
          a mis-priced market there.
          {pooledCells > 0 && (
            <>
              {' '}{pooledCells} of them had too few rows to identify on their own and
              fall back to the pooled estimate — peak cells are the thin ones, since
              peak is 7 hours of 24 on weekdays only.
            </>
          )}
        </div>
      )}
    </>
  );
}

// ------------------------------------------------------------------ 4 -----
export function PricingView({ r, dark }) {
  const S = pal(dark);
  const best = Math.max(...r.approaches.map((a) => a.welfare));
  const bars = r.approaches.map((a) => ({
    ...a,
    short: a.name.replace(' - ', ' — ').replace('Bipartite', ''),
    welfare_idx: (100 * a.welfare) / best,
    rides_idx: (100 * a.rides) / Math.max(...r.approaches.map((x) => x.rides)),
  }));
  const curve = r.static_curve ?? [];
  const curveMax = {
    welfare: Math.max(1, ...curve.map((c) => c.welfare ?? 0)),
    rides: Math.max(1, ...curve.map((c) => c.rides ?? 0)),
    gross_bookings: Math.max(1, ...curve.map((c) => c.gross_bookings ?? 0)),
  };
  const curveIdx = curve.map((c) => ({
    ...c,
    welfare_idx: (100 * (c.welfare ?? 0)) / curveMax.welfare,
    rides_idx: (100 * c.rides) / curveMax.rides,
    bookings_idx: (100 * c.gross_bookings) / curveMax.gross_bookings,
  }));
  const chain = r.chain_value;
  return (
    <>
      <div className="grid grid-2">
        <div>
          <div style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 2 }}>
            Welfare and rides, indexed to the best arm on each measure
          </div>
          <Legend items={[{ label: 'Welfare', color: S[0] }, { label: 'Rides', color: S[2] }]} />
          <ResponsiveContainer width="100%" height={196}>
            <BarChart data={bars} layout="vertical"
              margin={{ top: 4, right: 44, left: 138, bottom: 4 }}>
              <CartesianGrid {...GRID_PROPS} horizontal={false} vertical />
              <XAxis type="number" domain={[60, 102]} tick={{ fontSize: 10 }}
                tickLine={false} axisLine={{ stroke: 'var(--axis)' }} />
              <YAxis type="category" dataKey="short" width={136} tick={{ fontSize: 10 }}
                tickLine={false} axisLine={false} />
              <Tooltip content={<ChartTooltip valueFormatter={(v) => `${v.toFixed(1)} (index)`} />} />
              <Bar isAnimationActive={false} dataKey="welfare_idx" name="Welfare"
                fill={S[0]} barSize={9} radius={[0, 3, 3, 0]} />
              <Bar isAnimationActive={false} dataKey="rides_idx" name="Rides"
                fill={S[2]} barSize={9} radius={[0, 3, 3, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div>
          <div style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 2 }}>
            The constant-fare grid search — each measure indexed to its own best,
            so one axis carries all three
          </div>
          <Legend items={[{ label: 'Welfare', color: S[0] },
            { label: 'Rides', color: S[2] }, { label: 'Bookings', color: S[1] }]} />
          <ResponsiveContainer width="100%" height={172}>
            <ComposedChart data={curveIdx} margin={{ top: 8, right: 10, left: -12, bottom: 4 }}>
              <CartesianGrid {...GRID_PROPS} />
              <XAxis dataKey="multiplier" tick={{ fontSize: 10 }} tickLine={false}
                axisLine={{ stroke: 'var(--axis)' }} tickFormatter={(v) => `${v.toFixed(2)}×`} />
              <YAxis tick={{ fontSize: 10 }} axisLine={false} tickLine={false} width={44}
                domain={['auto', 100]} tickFormatter={(v) => `${v.toFixed(0)}`} />
              <Tooltip content={<ChartTooltip
                labelFormatter={(v) => `constant fare ${Number(v).toFixed(2)}×`}
                valueFormatter={(v) => `${v.toFixed(1)} / 100`} />} />
              <Line isAnimationActive={false} type="monotone" dataKey="welfare_idx"
                name="Welfare" stroke={S[0]} strokeWidth={2} dot={{ r: 3 }} />
              <Line isAnimationActive={false} type="monotone" dataKey="rides_idx"
                name="Rides" stroke={S[2]} strokeWidth={2} dot={{ r: 3 }} />
              <Line isAnimationActive={false} type="monotone" dataKey="bookings_idx"
                name="Bookings" stroke={S[1]} strokeWidth={2} dot={{ r: 3 }}
                strokeDasharray="4 3" />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>
      {chain && (
        <div className="card-foot">
          <strong>What the first three steps were worth.</strong> Running the same winning
          policy on deliberately naive inputs — a seasonal-naive demand forecast and the
          uncorrected OLS elasticity — costs{' '}
          <strong>{(chain.rides_gain * 100).toFixed(2)}% of rides</strong>,{' '}
          {(chain.bookings_gain * 100).toFixed(2)}% of bookings and{' '}
          {(chain.welfare_gain * 100).toFixed(2)}% of welfare. That gap is the pipeline
          paying for itself, measured rather than asserted.
        </div>
      )}
    </>
  );
}

// ------------------------------------------------------------------ 5 -----
export function ExperimentView({ r }) {
  const t = r.truth;
  const bars = r.approaches.map((a) => ({
    ...a,
    short: a.name.replace('Rider-level A/B (50/50)', 'Rider-level A/B')
      .replace('Geo split, difference in means', 'Geo split, naive')
      .replace('Geo split, pre-period normalised', 'Geo split, normalised')
      .replace('Switchback on time blocks', 'Switchback')
      .replace('Switchback + CUPED', 'Switchback + CUPED'),
    est_pct: a.mean_estimate * 100,
    err: [1.96 * a.sd * 100, 1.96 * a.sd * 100],
  }));
  return (
    <>
      <Legend items={[{ label: '95% interval covers the truth', color: STATUS.good },
        { label: 'it does not', color: STATUS.critical }]} />
      <ResponsiveContainer width="100%" height={190}>
        <BarChart data={bars} layout="vertical"
          margin={{ top: 12, right: 30, left: 140, bottom: 6 }}>
          <CartesianGrid {...GRID_PROPS} horizontal={false} vertical />
          <XAxis type="number" tick={{ fontSize: 10 }} tickLine={false}
            axisLine={{ stroke: 'var(--axis)' }}
            tickFormatter={(v) => `${Math.round(v)}%`} />
          <YAxis type="category" dataKey="short" width={138} tick={{ fontSize: 10 }}
            tickLine={false} axisLine={false} />
          <Tooltip content={<ChartTooltip
            valueFormatter={(v) => (typeof v === 'number' ? `${v.toFixed(2)}%` : v)} />} />
          <ReferenceLine x={0} stroke="var(--axis)" />
          <ReferenceLine x={t * 100} stroke="var(--accent)" strokeDasharray="4 3"
            label={{ value: `truth ${(t * 100).toFixed(2)}%`, position: 'top',
              fontSize: 10, fill: 'var(--accent)' }} />
          <Bar isAnimationActive={false} dataKey="est_pct" name="estimate"
            barSize={13} radius={[0, 3, 3, 0]}>
            {bars.map((b, i) => (
              <Cell key={i} fill={b.coverage_95 >= 0.8 ? STATUS.good : STATUS.critical} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
      <div className="card-foot">
        <strong>The treatment:</strong> {r.treatment.description}. The truth is{' '}
        {(t * 100).toFixed(2)}% on completed rides, computed by running both arms over the
        whole city rather than estimated — which is why every design here can be graded
        rather than merely compared with the others.
        {typeof r.truth_se === 'number' && (
          <>
            {' '}That truth is itself an average over {r.truth_draws} paired
            counterfactual runs, so it carries a standard error of{' '}
            {(r.truth_se * 100).toFixed(3)}pp; and each design&apos;s bias is a mean over{' '}
            {r.draws} randomisation draws, so it carries its own. Both are reported
            rather than rounded away, because at this many draws a bias smaller than
            its own error is noise, not a finding.
          </>
        )}
      </div>
    </>
  );
}

// ------------------------------------------------------------------ 6 -----
export function DispatchView({ r, dark }) {
  const S = pal(dark);
  const surface = r.value_surface ?? [];
  const vals = surface.map((x) => x.value);
  const sorted = [...vals].sort((a, b) => a - b);
  const rank = (v) => (sorted.length ? sorted.findIndex((x) => x >= v) / (sorted.length - 1) : 0);
  const colour = (v) => SEQ[Math.min(SEQ.length - 1, Math.max(0, Math.round(rank(v) * (SEQ.length - 1))))];
  const zones = [...new Set(surface.map((x) => x.zone))];
  const hourly = r.hourly ?? {};
  const ids = r.approaches.map((a) => a.id);
  const merged = (hourly[ids[0]] ?? []).map((row, i) => {
    const o = { hod: row.hod, requests: row.requests };
    ids.forEach((id) => { o[id] = hourly[id]?.[i]?.avg_pickup ?? null; });
    return o;
  });
  return (
    <>
      <div className="grid grid-2">
        <div>
          <div style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 2 }}>
            Average pickup minutes by hour of day
          </div>
          <Legend items={r.approaches.map((a, i) => ({
            label: a.name.replace('Bipartite matching + learned value function', 'Learned value function').replace(' matching', ''),
            color: S[i],
          }))} />
          <ResponsiveContainer width="100%" height={172}>
            <ComposedChart data={merged} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
              <CartesianGrid {...GRID_PROPS} />
              <XAxis dataKey="hod" tick={{ fontSize: 10 }} interval={3} tickLine={false}
                axisLine={{ stroke: 'var(--axis)' }}
                tickFormatter={(v) => String(v).padStart(2, '0')} />
              <YAxis tick={{ fontSize: 10 }} axisLine={false} tickLine={false} width={40} />
              <Tooltip content={<ChartTooltip labelFormatter={(v) => `${v}:00`}
                valueFormatter={(v) => `${v.toFixed(2)} min`} />} />
              {ids.map((id, i) => (
                <Line key={id} isAnimationActive={false} type="monotone" dataKey={id}
                  name={id} stroke={S[i]} strokeWidth={2} dot={false} />
              ))}
            </ComposedChart>
          </ResponsiveContainer>
        </div>
        <div>
          <div style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 6 }}>
            The learned value of being in a zone at an hour — shaded by rank
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ fontSize: 10, borderCollapse: 'separate', borderSpacing: 1 }}>
              <tbody>
                {zones.map((z) => (
                  <tr key={z}>
                    <td style={{ padding: '0 8px 0 0', whiteSpace: 'nowrap',
                      borderBottom: 'none', fontSize: 10.5 }}>{z}</td>
                    {Array.from({ length: 24 }, (_, h) => {
                      const cell = surface.find((x) => x.zone === z && x.hod === h);
                      return (
                        <td key={h} style={{ padding: 0, borderBottom: 'none' }}>
                          <div title={`${z} ${String(h).padStart(2, '0')}:00 · ${cell ? cell.value.toFixed(1) : '—'}`}
                            style={{ width: 13, height: 15, borderRadius: 2,
                              background: cell ? colour(cell.value) : 'var(--line)' }} />
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
      <div className="card-foot">
        {fmtNum(r.approaches[0].requests)} individual requests over {r.meta.days} days on a{' '}
        {r.meta.grid}×{r.meta.grid} grid with {r.meta.drivers} drivers, matched in{' '}
        {r.meta.batch_min}-minute batches. All three policies face the identical stream,
        so the comparison is paired rather than merely similar.
      </div>
    </>
  );
}

export const STAGE_VIEWS = {
  generate: GenerateView,
  forecast: ForecastView,
  elasticity: ElasticityView,
  pricing: PricingView,
  experiment: ExperimentView,
  dispatch: DispatchView,
};
