import React from 'react';
import {
  ResponsiveContainer, ComposedChart, Bar, Line, XAxis, YAxis,
  CartesianGrid, Tooltip,
} from 'recharts';
import { Card, Tiles, Tile, Callout, Table, Legend, Verdict, ChartTooltip, DeepRef } from '../components/ui';
import { SERIES_LIGHT, SERIES_DARK, SEQ, GRID_PROPS, fmtNum, fmtPct } from '../theme';
import dp from '../data/dispatch.json';

const LABELS = {
  greedy: 'Greedy nearest (FCFS)',
  hungarian: 'Bipartite matching on wait time',
  value: 'Value-function matching (online TD)',
};

export default function Dispatch({ dark, onNavigate }) {
  const S = dark ? SERIES_DARK : SERIES_LIGHT;
  const pol = dp.policies;
  const greedy = pol.find((p) => p.policy === 'greedy');
  const hung = pol.find((p) => p.policy === 'hungarian');
  const val = pol.find((p) => p.policy === 'value');

  const cmp = pol.map((p) => ({
    ...p,
    label: LABELS[p.policy],
    fill_pct: p.fill_rate * 100,
    abandon_pct: p.abandon_rate * 100,
  }));

  const vs = dp.value_surface;
  const zones = dp.meta.zones;
  const vmax = Math.max(...vs.map((r) => r.value));
  const vmin = Math.min(...vs.map((r) => r.value));
  // Rank (quantile) mapping rather than linear: the value surface is heavily
  // skewed by a handful of very low cells, and a linear ramp would render 90%
  // of the grid in one indistinguishable shade.
  const sorted = [...vs.map((r) => r.value)].sort((a, b) => a - b);
  const rankOf = (v) => sorted.findIndex((x) => x >= v) / (sorted.length - 1);
  const cellColor = (v) => {
    const t = rankOf(v);
    return SEQ[Math.min(SEQ.length - 1, Math.max(0, Math.round(t * (SEQ.length - 1))))];
  };

  const hourly = greedy.hourly.map((g, i) => ({
    hod: i,
    requests: g.requests,
    greedy_pickup: g.avg_pickup,
    hungarian_pickup: hung.hourly[i].avg_pickup,
    value_pickup: val.hourly[i].avg_pickup,
  }));

  return (
    <>
      <div className="eyebrow">09 · Dispatch &amp; matching</div>
      <h1>Which driver should take this ride?</h1>
      <p className="lede">
        A separate, finer-grained simulator: a 14×14-cell city, {dp.meta.n_drivers}{' '}
        individual drivers with locations and busy-until times, riders who give up after{' '}
        {dp.meta.patience_min} minutes, and matching run in {dp.meta.batch_min}-minute
        batches over {dp.meta.n_days} days. Pricing decides how much demand shows up;
        dispatch decides how much of it gets served. All three policies face the{' '}
        <em>identical</em> realised stream of {fmtNum(greedy.requests)} riders — arrival
        times, origins and destinations are drawn from a generator the matcher cannot
        touch, because sharing one random stream would let each policy quietly perturb
        its own demand.
      </p>

      <DeepRef stage="6 — match riders to drivers" depth="a finer 14x14-cell city with individually simulated drivers" onNavigate={onNavigate} />

      <Verdict
        points={[
          { value: `+${((hung.matched / greedy.matched - 1) * 100).toFixed(1)}%`,
            label: 'rides, batch matching vs. greedy', tone: 'var(--good)' },
          { value: `${((hung.avg_pickup_min / greedy.avg_pickup_min - 1) * 100).toFixed(0)}%`,
            label: 'pickup time', tone: 'var(--good)' },
          { value: `+${((val.matched / hung.matched - 1) * 100).toFixed(1)}%`,
            label: 'further gain from the value function' },
          { value: `${((val.abandon_rate / hung.abandon_rate - 1) * 100).toFixed(1)}%`,
            label: 'unavailability from the value function' },
        ]}
      >
        <strong>Almost all of the gain is in batching, not in the clever part.</strong>{' '}
        Solving the whole batch jointly instead of one request at a time serves{' '}
        {((hung.matched / greedy.matched - 1) * 100).toFixed(1)}% more riders with the
        same fleet. The learned value function adds a genuine but small further{' '}
        {((val.matched / hung.matched - 1) * 100).toFixed(1)}% — an order of magnitude
        less than the industry reports in production, and this section is mostly about
        why that gap exists.
      </Verdict>

      <Callout>
        <strong>Three policies, increasing in sophistication.</strong> Greedy hands the
        oldest request its nearest idle driver. Bipartite matching solves the whole batch
        at once for minimum total wait — a major rideshare platform's published
        formulation, a maximum-weight bipartite matching whose LP relaxation is integral,
        so the Hungarian method solves it exactly. Value-function matching keeps that
        solver but changes the edge weight to{' '}
        <code>fare − pickup cost + γ<sup>d</sup>V(destination) − V(origin)</code>,
        where V is learned online by temporal-difference updates — the structure
        reported in production at more than $30M/year by a major rideshare platform.
      </Callout>

      <h2>Solving the batch beats solving the request</h2>
      <Tiles cols={4}>
        <Tile
          label="Requests served — greedy"
          value={fmtPct(greedy.fill_rate, 1)}
          note={`${greedy.avg_pickup_min.toFixed(2)} min average pickup`}
        />
        <Tile
          label="Bipartite matching"
          value={fmtPct(hung.fill_rate, 1)}
          note={`${((hung.matched / greedy.matched - 1) * 100).toFixed(1)}% more rides, pickup ${((hung.avg_pickup_min / greedy.avg_pickup_min - 1) * 100).toFixed(0)}%`}
          tone="var(--good)"
        />
        <Tile
          label="Value-function matching"
          value={fmtPct(val.fill_rate, 1)}
          note={`+${((val.matched / hung.matched - 1) * 100).toFixed(2)}% rides over bipartite`}
          tone="var(--good)"
        />
        <Tile
          label="Requests over the run"
          value={fmtNum(greedy.requests)}
          note={`${dp.meta.n_days} days, identical stream for all three policies`}
        />
      </Tiles>

      <Card
        title="All three policies, all metrics"
        sub={`${fmtNum(greedy.requests)} requests over ${dp.meta.n_days} days. Same demand seed, same fleet, same fares — only the matching rule differs.`}
      >
        <Table
          highlight={(r) => r.policy === 'value'}
          columns={[
            { key: 'label', label: 'Policy',
              render: (r, i) => (
                <span className="cell-strong">
                  <span className="swatch" style={{ background: S[i] }} />
                  {LABELS[r.policy]}
                </span>
              ) },
            { key: 'matched', label: 'Rides matched', num: true,
              render: (r) => fmtNum(r.matched) },
            { key: 'fill_rate', label: 'Fill rate', num: true,
              render: (r) => <span className="cell-strong">{fmtPct(r.fill_rate, 2)}</span> },
            { key: 'abandon_rate', label: 'Unavailability', num: true,
              render: (r) => fmtPct(r.abandon_rate, 2) },
            { key: 'avg_pickup_min', label: 'Pickup', num: true,
              render: (r) => `${r.avg_pickup_min.toFixed(2)}m` },
            { key: 'avg_total_wait_min', label: 'Total wait', num: true,
              render: (r) => `${r.avg_total_wait_min.toFixed(2)}m` },
            { key: 'utilization', label: 'Driver util.', num: true,
              render: (r) => fmtPct(r.utilization, 1) },
            { key: 'pickup_share_of_driving', label: 'Deadhead share', num: true,
              render: (r) => fmtPct(r.pickup_share_of_driving, 1) },
            { key: 'driver_earnings_hr', label: 'Driver $/hr', num: true,
              render: (r) => `$${r.driver_earnings_hr.toFixed(2)}` },
          ]}
          rows={cmp}
        />
        <div className="card-foot">
          The jump from greedy to bipartite is the big one — a{' '}
          {((hung.matched / greedy.matched - 1) * 100).toFixed(1)}% increase in rides
          served and a {(-(hung.avg_pickup_min / greedy.avg_pickup_min - 1) * 100).toFixed(0)}%
          cut in pickup time, purely from solving the batch jointly instead of one
          request at a time. Greedy sends the wrong driver on a long chase and then has
          no one left nearby; the deadhead share tells that story directly
          ({fmtPct(greedy.pickup_share_of_driving, 1)} of driving is unpaid pickup under
          greedy, {fmtPct(hung.pickup_share_of_driving, 1)} under bipartite).
        </div>
      </Card>

      <div className="grid grid-2">
        <Card
          title="Where each policy loses time"
          sub="Two panels on one hour-of-day axis. Greedy's failure is concentrated exactly where it costs most — the evening peak."
        >
          <div style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 2 }}>
            Requests per hour
          </div>
          <ResponsiveContainer width="100%" height={92}>
            <ComposedChart data={hourly} margin={{ top: 4, right: 12, left: -14, bottom: 0 }}>
              <CartesianGrid {...GRID_PROPS} />
              <XAxis dataKey="hod" tick={false} tickLine={false} height={4}
                axisLine={{ stroke: 'var(--axis)' }} />
              <YAxis tick={{ fontSize: 10 }} axisLine={false} tickLine={false} width={44} />
              <Tooltip
                content={
                  <ChartTooltip
                    labelFormatter={(v) => `${String(v).padStart(2, '0')}:00`}
                    valueFormatter={(v) => fmtNum(v)}
                  />
                }
              />
              <Bar isAnimationActive={false} dataKey="requests" name="Requests / hour"
                fill={S[3]} fillOpacity={0.34} radius={[3, 3, 0, 0]} />
            </ComposedChart>
          </ResponsiveContainer>

          <div style={{ fontSize: 11, color: 'var(--muted)', margin: '10px 0 2px' }}>
            Average pickup time, minutes
          </div>
          <Legend
            items={[
              { label: 'Greedy', color: S[0] },
              { label: 'Bipartite', color: S[1] },
              { label: 'Value function', color: S[2] },
            ]}
          />
          <ResponsiveContainer width="100%" height={150}>
            <ComposedChart data={hourly} margin={{ top: 4, right: 12, left: -14, bottom: 0 }}>
              <CartesianGrid {...GRID_PROPS} />
              <XAxis
                dataKey="hod" tick={{ fontSize: 10 }} interval={2} tickLine={false}
                axisLine={{ stroke: 'var(--axis)' }}
                tickFormatter={(v) => `${String(v).padStart(2, '0')}`}
              />
              <YAxis tick={{ fontSize: 10 }} axisLine={false} tickLine={false} width={44} />
              <Tooltip
                content={
                  <ChartTooltip
                    labelFormatter={(v) => `${String(v).padStart(2, '0')}:00`}
                    valueFormatter={(v) => `${v.toFixed(2)} min`}
                  />
                }
              />
              <Line isAnimationActive={false} type="monotone" dataKey="greedy_pickup"
                name="Greedy" stroke={S[0]} strokeWidth={2} dot={false} />
              <Line isAnimationActive={false} type="monotone" dataKey="hungarian_pickup"
                name="Bipartite" stroke={S[1]} strokeWidth={2} dot={false} />
              <Line isAnimationActive={false} type="monotone" dataKey="value_pickup"
                name="Value function" stroke={S[2]} strokeWidth={2} dot={false} />
            </ComposedChart>
          </ResponsiveContainer>
          <div className="card-foot">
            Greedy's pickup time peaks at roughly double the batch solvers' exactly when
            request volume peaks: the moment the market is thickest is the moment
            first-come-first-served is worst, because every early commitment removes a
            driver the next request needed more.
          </div>
        </Card>

        <Card
          title="The learned value of being somewhere, at some hour"
          sub="V(zone, hour) after online temporal-difference learning — expected discounted future earnings for a driver idle in that state. Darker is more valuable."
        >
          <div style={{ overflowX: 'auto' }}>
            <table style={{ fontSize: 10.5, borderCollapse: 'separate', borderSpacing: 1 }}>
              <thead>
                <tr>
                  <th style={{ padding: '0 8px 6px 0' }}></th>
                  {Array.from({ length: 24 }, (_, h) => (
                    <th key={h} style={{ padding: '0 0 6px', textAlign: 'center',
                      fontSize: 9, fontWeight: 500 }}>
                      {h % 3 === 0 ? h : ''}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {zones.map((z) => (
                  <tr key={z}>
                    <td style={{ padding: '0 8px 0 0', whiteSpace: 'nowrap',
                      borderBottom: 'none', fontSize: 11 }}>{z}</td>
                    {Array.from({ length: 24 }, (_, h) => {
                      const cell = vs.find((r) => r.zone === z && r.hod === h);
                      return (
                        <td key={h} style={{ padding: 0, borderBottom: 'none' }}>
                          <div
                            title={`${z} · ${String(h).padStart(2, '0')}:00 · V = ${cell.value.toFixed(1)}`}
                            style={{
                              width: 16, height: 17, borderRadius: 2,
                              background: cellColor(cell.value),
                            }}
                          />
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 10,
            fontSize: 11, color: 'var(--muted)' }}>
            <span>{vmin.toFixed(0)}</span>
            <div style={{ display: 'flex', flex: 1, maxWidth: 200, height: 8,
              borderRadius: 4, overflow: 'hidden' }}>
              {SEQ.map((c) => (
                <div key={c} style={{ flex: 1, background: c }} />
              ))}
            </div>
            <span>{vmax.toFixed(0)}</span>
            <span style={{ marginLeft: 6 }}>
              expected future earnings ($), shaded by rank
            </span>
          </div>
          <div className="card-foot">
            One hue, light to dark — a sequential encoding for a magnitude, never a
            rainbow, and shaded by rank because the surface is skewed. Read it honestly:
            the variation is <strong>overwhelmingly hour-of-day, not zone</strong>. Zone
            means span only {(100 * (Math.max(...zones.map((z) => vs.filter((r) => r.zone === z)
              .reduce((a, b) => a + b.value, 0) / 24))
              / Math.min(...zones.map((z) => vs.filter((r) => r.zone === z)
              .reduce((a, b) => a + b.value, 0) / 24)) - 1)).toFixed(0)}% top to bottom,
            with the Airport consistently lowest — it is a corner of the grid with few
            outbound trips, so a driver who lands there waits. That few-percent spread is
            the entire edge the value term has to work with, and it is why the gain over
            plain bipartite matching below is measured in fractions of a percent rather
            than in the double digits the industry reports.
          </div>
        </Card>
      </div>

      <h2>Two levers that are not the algorithm</h2>
      <div className="grid grid-2">
        <Card
          title="Batch window: thickness versus staleness"
          sub="Holding matching fixed and varying only how long the system waits before solving. Longer batches see more of the market at once; riders pay for the wait."
        >
          <Legend
            items={[
              { label: 'Pickup time (min)', color: S[0] },
              { label: 'Total rider wait (min)', color: S[1] },
              { label: 'Unavailability (%)', color: S[7] },
            ]}
          />
          <ResponsiveContainer width="100%" height={235}>
            <ComposedChart data={dp.batch_sweep.map((r) => ({ ...r, ab: r.abandon_rate * 100 }))}
              margin={{ top: 8, right: 12, left: -14, bottom: 4 }}>
              <CartesianGrid {...GRID_PROPS} />
              <XAxis
                dataKey="batch_min" tick={{ fontSize: 10.5 }} tickLine={false}
                axisLine={{ stroke: 'var(--axis)' }}
                tickFormatter={(v) => `${v}m`}
              />
              <YAxis tick={{ fontSize: 10.5 }} axisLine={false} tickLine={false} width={44} />
              <Tooltip
                content={
                  <ChartTooltip
                    labelFormatter={(v) => `${v}-minute batch window`}
                    valueFormatter={(v) => v.toFixed(2)}
                  />
                }
              />
              <Line isAnimationActive={false} type="monotone" dataKey="avg_pickup_min" name="Pickup time (min)"
                stroke={S[0]} strokeWidth={2} dot={{ r: 3.5 }} />
              <Line isAnimationActive={false} type="monotone" dataKey="avg_total_wait_min" name="Total rider wait (min)"
                stroke={S[1]} strokeWidth={2} dot={{ r: 3.5 }} />
              <Line isAnimationActive={false} type="monotone" dataKey="ab" name="Unavailability (%)"
                stroke={S[7]} strokeWidth={2} dot={{ r: 3.5 }} strokeDasharray="5 3" />
            </ComposedChart>
          </ResponsiveContainer>
          <div className="card-foot">
            Pickup time falls as the window lengthens up to about five minutes — a
            thicker market really does match better — and then turns back up, because
            past the {dp.meta.patience_min}-minute patience limit the riders who would
            have been easy matches have already left. Total rider wait{' '}
            <em>includes</em> the batching delay
            (riders arrive uniformly through the window and wait for it to close), so it
            is U-shaped: it bottoms at{' '}
            {dp.batch_sweep.reduce((a, b) =>
              (b.avg_total_wait_min < a.avg_total_wait_min ? b : a)).batch_min}{' '}
            minutes and then rises as unavailability climbs — past the{' '}
            {dp.meta.patience_min}-minute patience limit riders give up before the solver
            ever considers them. All three quantities are in minutes or percent on one
            axis; the shapes, not the levels, are the point.
          </div>
        </Card>

        <Card
          title="Fleet size: the same wild goose chase, from the supply side"
          sub="Varying only the number of drivers. Fill rate and driver productivity move in opposite directions — this is the trade a pricing engine is really managing."
        >
          <Legend
            items={[
              { label: 'Fill rate (%)', color: S[0] },
              { label: 'Driver utilisation (%)', color: S[2] },
              { label: 'Rides per driver-hour ×10', color: S[3] },
            ]}
          />
          <ResponsiveContainer width="100%" height={235}>
            <ComposedChart
              data={dp.fleet_sweep.map((r) => ({
                ...r,
                fill_pct: r.fill_rate * 100,
                util_pct: r.utilization * 100,
                rph10: r.rides_per_driver_hour * 10,
              }))}
              margin={{ top: 8, right: 12, left: -14, bottom: 4 }}
            >
              <CartesianGrid {...GRID_PROPS} />
              <XAxis
                dataKey="drivers" tick={{ fontSize: 10.5 }} tickLine={false}
                axisLine={{ stroke: 'var(--axis)' }}
              />
              <YAxis tick={{ fontSize: 10.5 }} axisLine={false} tickLine={false} width={44} />
              <Tooltip
                content={
                  <ChartTooltip
                    labelFormatter={(v) => `${v} drivers`}
                    valueFormatter={(v) => v.toFixed(1)}
                  />
                }
              />
              <Line isAnimationActive={false} type="monotone" dataKey="fill_pct" name="Fill rate (%)"
                stroke={S[0]} strokeWidth={2} dot={{ r: 3.5 }} />
              <Line isAnimationActive={false} type="monotone" dataKey="util_pct" name="Driver utilisation (%)"
                stroke={S[2]} strokeWidth={2} dot={{ r: 3.5 }} />
              <Line isAnimationActive={false} type="monotone" dataKey="rph10" name="Rides per driver-hour ×10"
                stroke={S[3]} strokeWidth={2} dot={{ r: 3.5 }} />
            </ComposedChart>
          </ResponsiveContainer>
          <div className="card-foot">
            Going from 120 to 280 drivers lifts the fill rate from{' '}
            {fmtPct(dp.fleet_sweep[0].fill_rate, 0)} to{' '}
            {fmtPct(dp.fleet_sweep[dp.fleet_sweep.length - 1].fill_rate, 0)} while rides
            per driver-hour fall {(
              (1 - dp.fleet_sweep[dp.fleet_sweep.length - 1].rides_per_driver_hour
                / dp.fleet_sweep[0].rides_per_driver_hour) * 100).toFixed(0)}%. Rides per
            driver-hour is scaled ×10 so it shares the percentage axis rather than
            requiring a second scale.
          </div>
        </Card>
      </div>

      <Card
        title="Tuning the value policy"
        sub="Hyper-parameters were selected on a held-out validation seed and applied unchanged to the reported run. Shown for transparency, not as a result."
      >
        <Table
          columns={[
            { key: 'pickup_cost', label: 'Pickup cost ($/min)', num: true,
              render: (r) => r.pickup_cost.toFixed(2) },
            { key: 'value_weight', label: 'Weight on value term', num: true,
              render: (r) => r.value_weight.toFixed(2) },
            { key: 'fill_rate', label: 'Fill rate', num: true,
              render: (r) => fmtPct(r.fill_rate, 2) },
            { key: 'avg_pickup_min', label: 'Pickup', num: true,
              render: (r) => `${r.avg_pickup_min.toFixed(2)}m` },
            { key: 'driver_earnings_hr', label: 'Driver $/hr', num: true,
              render: (r) => `$${r.driver_earnings_hr.toFixed(2)}` },
            { key: 'utilization', label: 'Utilisation', num: true,
              render: (r) => fmtPct(r.utilization, 1) },
          ]}
          rows={dp.value_tuning}
        />
      </Card>

      <Callout neutral>
        <strong>Honest scoping, and a result that changed once a bug was fixed.</strong>{' '}
        The value-function gain here — {((val.matched / hung.matched - 1) * 100).toFixed(1)}%
        more rides and {((val.abandon_rate / hung.abandon_rate - 1) * 100).toFixed(1)}%
        unavailability against bipartite matching — is a fraction of the −13%
        unavailability the industry reports in production. The mechanism is the same;
        the headroom is not. This city has six coarse zones, no driver-repositioning lever,
        no heterogeneous vehicle types, and a value function over 144 states rather than
        millions of geohashes. Two things are worth saying out loud. First, an earlier
        version of this benchmark had the matcher and the demand process sharing one
        random number generator, so each policy drew a slightly different set of riders
        and the comparison was not paired at all. Fixing that — together with a
        retune of the value weight and a redesign of the trip-destination matrix — moved
        the measured gain down by about a fifth; the RNG fix alone cannot be credited
        with the whole delta, but a comparison that is not paired is not a comparison.
        Second, a finer state space was tried and
        performed <em>worse</em> — most fine cells never accumulate enough transitions,
        so their value stays at its initialisation and the policy refuses to send drivers
        there. That is the coverage problem which makes function approximation and coarse
        coding necessary rather than optional.
      </Callout>
    </>
  );
}
