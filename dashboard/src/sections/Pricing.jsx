import React from 'react';
import {
  ResponsiveContainer, ComposedChart, Line, Area, Bar, XAxis, YAxis,
  CartesianGrid, Tooltip, ReferenceLine, ReferenceDot,
} from 'recharts';
import { Card, Tiles, Tile, Callout, Table, Legend, Verdict, ChartTooltip, DeepRef } from '../components/ui';
import { SERIES_LIGHT, SERIES_DARK, GRID_PROPS, fmtPct, fmtCompact } from '../theme';
import pricing from '../data/pricing.json';

const GENS = [
  {
    v: 'PTv0',
    name: 'M/M/c utilisation',
    idea:
      'Treat the local market as an M/M/c queue. Surge when projected driver ' +
      'utilisation crosses a threshold. No model of how riders respond to price, so ' +
      'it over- and under-shoots.',
  },
  {
    v: 'PTv1',
    name: 'Conversion inversion',
    idea:
      'Estimate the price-response curve C(p) and invert it: solve for the price ' +
      'that leaves exactly the utilisation you want. The first version that is ' +
      'actually a controller rather than a trigger.',
  },
  {
    v: 'PTv2',
    name: 'ETA targeting',
    idea:
      'Target wait time instead of utilisation, using ETA(a) = √(π/γa) from a spatial ' +
      'Poisson process. Riders experience wait time, not utilisation, so this is the ' +
      'variable worth controlling.',
  },
  {
    v: 'PTv3',
    name: 'Network constrained',
    idea:
      'Zones share one driver pool, so a uniform ETA target is wasteful: covering ' +
      '26 km² of suburb to 4.5 minutes costs far more idle driver-hours than covering ' +
      '7 km² downtown. PTv3 spends the same coverage budget where it retains the most ' +
      'demand.',
  },
];

export default function Pricing({ dark, onNavigate }) {
  const S = dark ? SERIES_DARK : SERIES_LIGHT;
  const sum = pricing.summary;
  const flat = sum[0];
  const stat = sum[1];
  const ptv1 = sum.find((r) => r.policy.startsWith('PTv1'));
  const ptv2 = sum.find((r) => r.policy.startsWith('PTv2'));

  const wgc = pricing.wgc_curve.filter((r) => r.multiplier <= 3.0);
  const supply = pricing.wgc_supply_curve;
  const peak = pricing.wgc_peak;
  const speak = pricing.wgc_supply_peak;
  const lowPrice = wgc.find((r) => Math.abs(r.multiplier - 1.0) < 1e-6);

  const devRaw = pricing.deviation_curve.map((r) => ({
    ...r,
    pct: Math.round(r.deviation * 100),
  }));
  const devBest = devRaw.reduce((a, b) => (b.total_welfare > a.total_welfare ? b : a));
  // Index both series to 100 at the optimum so welfare and trips share one
  // honest scale instead of needing a second y-axis.
  const dev = devRaw.map((r) => ({
    ...r,
    welfare_idx: (100 * r.total_welfare) / devBest.total_welfare,
    rides_idx: (100 * r.rides) / devBest.rides,
  }));
  const under30 = dev.find((r) => r.pct === -30);
  const over30 = dev.find((r) => r.pct === 30);
  const lossUnder = 100 * (1 - under30.total_welfare / devBest.total_welfare);
  const lossOver = 100 * (1 - over30.total_welfare / devBest.total_welfare);

  const fr = pricing.eta_frontier;
  const frBase = {
    rides: Math.max(...fr.map((r) => r.rides)),
    surplus: Math.max(...fr.map((r) => r.rider_surplus)),
    eta: Math.min(...fr.map((r) => r.avg_eta)),
  };
  const frontier = fr.map((r) => ({
    ...r,
    rides_idx: (100 * r.rides) / frBase.rides,
    surplus_idx: (100 * r.rider_surplus) / frBase.surplus,
    eta_idx: (100 * r.avg_eta) / frBase.eta,
  }));

  const prof = pricing.hourly_profile.map((r) => ({
    ...r,
    hour: `${String(r.hod).padStart(2, '0')}`,
  }));


  return (
    <>
      <div className="eyebrow">05 · Surge pricing engine</div>
      <h1>What should the price be right now?</h1>
      <p className="lede">
        Lyft has published the structure of its pricing engine across four
        generations, but no impact numbers. This section rebuilds all four from the
        published equations, runs them against the same 150 days of simulated demand,
        and adds the arm that makes the comparison honest: a grid-searched optimal
        static price.
      </p>

      <DeepRef stage="4 — choose a pricing policy" depth="the same six policies over 150 days, plus the wild-goose-chase curves and the ETA-target frontier" onNavigate={onNavigate} />

      <Verdict
        points={[
          { value: `+${((ptv1.rides / stat.rides - 1) * 100).toFixed(0)}%`,
            label: 'rides vs. best flat fare', tone: 'var(--good)' },
          { value: `+${((ptv1.gross_bookings / stat.gross_bookings - 1) * 100).toFixed(1)}%`,
            label: 'gross bookings', tone: 'var(--good)' },
          { value: `${flat.avg_eta.toFixed(1)} → ${ptv2.avg_eta.toFixed(1)} min`,
            label: 'average wait, no surge → PTv2' },
          { value: `${lossUnder.toFixed(0)}% vs ${lossOver.toFixed(0)}%`,
            label: 'welfare lost pricing 30% under vs. over' },
        ]}
      >
        <strong>Dynamic pricing beats an optimised flat fare on every axis</strong> — not
        just on revenue, which the standard theory says should be a wash, but on volume
        and service level too, because this market is anything but stationary. And in a
        supply-starved zone, <strong>raising</strong> the price from 1.00× to{' '}
        {peak.multiplier.toFixed(2)}× takes completed trips from{' '}
        {lowPrice.rides_per_hr.toFixed(0)} to {peak.rides_per_hr.toFixed(0)} an hour.
      </Verdict>

      <h2>The four generations, as published</h2>
      <div className="grid grid-4">
        {GENS.map((g, i) => (
          <Card key={g.v}>
            <div
              className="mono"
              style={{ color: S[i], fontWeight: 700, fontSize: 12, marginBottom: 4 }}
            >
              {g.v}
            </div>
            <h3 style={{ marginBottom: 5 }}>{g.name}</h3>
            <div style={{ fontSize: 12.5, color: 'var(--text-2)' }}>{g.idea}</div>
          </Card>
        ))}
      </div>
      <div className="footnote" style={{ marginBottom: 8 }}>
        Structure from Crapis &amp; Sholley,{' '}
        <a href="https://eng.lyft.com/dynamic-pricing-to-sustain-marketplace-balance-1d23a8d1be90">
          Dynamic Pricing to Sustain Marketplace Balance
        </a>{' '}
        (Lyft Engineering, 2020). The PTv3 allocation rule here is one concrete way to
        implement the network optimisation the post describes; Lyft has not published
        its own.
      </div>

      <h2>Head-to-head: 150 days, 21,600 region-hours, one demand path</h2>
      <Tiles cols={4}>
        <Tile
          label="Best static price found"
          value={`${pricing.best_static_revenue.multiplier.toFixed(2)}×`}
          note="revenue-maximising constant multiplier"
        />
        <Tile
          label="Hours PTv2 actually surges"
          value={fmtPct(ptv2.pct_hours_surged, 0)}
          note={`p95 multiplier ${ptv2.p95_multiplier.toFixed(2)}×`}
        />
        <Tile
          label="P95 wait, no surge → PTv2"
          value={`${flat.p95_eta.toFixed(0)} → ${ptv2.p95_eta.toFixed(1)} min`}
          note="the tail is where riders abandon"
          tone="var(--good)"
        />
        <Tile
          label="Requests that never see a driver"
          value={`${(flat.unavailability * 100).toFixed(2)}% → ${(ptv2.unavailability * 100).toFixed(3)}%`}
          note="mean unavailability, flat vs PTv2"
          tone="var(--good)"
        />
      </Tiles>

      <Card
        title="Every arm, every metric"
        sub="Same latent demand path for all six arms; only the pricing rule differs. Rider surplus is the money-metric integral of the demand curve above price, net of the model-implied value of waiting."
      >
        <Table
          highlight={(r) => r.policy.startsWith('PTv1')}
          columns={[
            { key: 'policy', label: 'Pricing policy',
              render: (r, i) => (
                <span className="cell-strong">
                  <span className="swatch" style={{ background: S[i] }} />
                  {r.policy}
                </span>
              ) },
            { key: 'rides', label: 'Rides', num: true,
              render: (r) => fmtCompact(r.rides) },
            { key: 'gross_bookings', label: 'Bookings', num: true,
              render: (r) => `$${fmtCompact(r.gross_bookings)}` },
            { key: 'avg_price', label: 'Avg fare', num: true,
              render: (r) => `$${r.avg_price.toFixed(2)}` },
            { key: 'avg_multiplier', label: 'Avg mult', num: true,
              render: (r) => `${r.avg_multiplier.toFixed(3)}×` },
            { key: 'pct_hours_surged', label: '% hrs surged', num: true,
              render: (r) => fmtPct(r.pct_hours_surged, 0) },
            { key: 'avg_eta', label: 'Wait', num: true,
              render: (r) => `${r.avg_eta.toFixed(2)}m` },
            { key: 'p95_eta', label: 'P95 wait', num: true,
              render: (r) => `${r.p95_eta.toFixed(1)}m` },
            { key: 'unavailability', label: 'Unavail.', num: true,
              render: (r) => `${(r.unavailability * 100).toFixed(3)}%` },
            { key: 'driver_earnings_hr', label: 'Driver $/hr', num: true,
              render: (r) => `$${r.driver_earnings_hr.toFixed(2)}` },
            { key: 'rider_surplus', label: 'Rider surplus', num: true,
              render: (r) => `$${fmtCompact(r.rider_surplus)}` },
          ]}
          rows={sum}
        />
        <div className="card-foot">
          The revenue-optimal static price ({pricing.best_static_revenue.multiplier.toFixed(2)}×)
          charges {(100 * (stat.avg_price / ptv1.avg_price - 1)).toFixed(0)}% more per
          ride than PTv1 and serves{' '}
          {((1 - stat.rides / ptv1.rides) * 100).toFixed(0)}% fewer riders to do it.
          Banerjee, Riquelme &amp; Johari prove that in a <em>stationary</em> queueing
          model no dynamic policy can beat the optimal static price; this market is
          emphatically not stationary — demand swings{' '}
          {(Math.max(...pricing.hourly_profile.map((r) => r.demand))
            / Math.min(...pricing.hourly_profile.map((r) => r.demand))).toFixed(1)}× over
          a day and is shocked by weather and events — and that is precisely the regime
          in which their result says dynamic pricing earns its keep. Here PTv1 beats the
          best static price on every axis at once:{' '}
          <strong>+{((ptv1.rides / stat.rides - 1) * 100).toFixed(0)}% rides</strong>,{' '}
          +{((ptv1.gross_bookings / stat.gross_bookings - 1) * 100).toFixed(1)}% bookings
          and +{((ptv1.rider_surplus / stat.rider_surplus - 1) * 100).toFixed(0)}% rider
          surplus. The gap is the value of reacting to a forecast, not of charging more.
        </div>
      </Card>

      <h2>The wild goose chase</h2>
      <Callout>
        <strong>Under-pricing does not just leave money on the table — it destroys
        matching capacity.</strong> A driver on a 20-minute pickup is not available for
        anyone. Since a driver's hour is split between trip time <em>t</em> and pickup
        time <em>T</em>, trips per hour are (L − idle)/(t + T): too few idle drivers and
        every dispatch is a chase.
      </Callout>

      <div className="grid grid-2">
        <Card
          title="Raising the price raises the number of trips"
          sub={`One stressed zone held fixed — 46 drivers, 520 requests/hour, 14 km². Sweeping the price level and solving the market to equilibrium at each point.`}
        >
          <Legend
            items={[
              { label: 'Completed trips / hour', color: S[0] },
              { label: 'Wait time (min)', color: S[1] },
            ]}
          />
          <ResponsiveContainer width="100%" height={250}>
            <ComposedChart data={wgc} margin={{ top: 6, right: 10, left: -14, bottom: 4 }}>
              <CartesianGrid {...GRID_PROPS} />
              <XAxis
                dataKey="multiplier" tick={{ fontSize: 10.5 }} tickLine={false}
                axisLine={{ stroke: 'var(--axis)' }}
                ticks={[0.5, 1.0, 1.5, 2.0, 2.5, 3.0]}
                tickFormatter={(v) => `${v.toFixed(1)}×`}
              />
              <YAxis tick={{ fontSize: 10.5 }} axisLine={false} tickLine={false} width={44} />
              <Tooltip
                content={
                  <ChartTooltip
                    labelFormatter={(v) => `Price ${Number(v).toFixed(2)}× reference`}
                    valueFormatter={(v) => v.toFixed(1)}
                  />
                }
              />
              <ReferenceLine
                x={peak.multiplier} stroke="var(--accent)" strokeDasharray="4 3"
                label={{
                  value: `peak ${peak.multiplier.toFixed(2)}×`,
                  fontSize: 10.5, fill: 'var(--accent)', position: 'top',
                }}
              />
              <Area isAnimationActive={false}
                type="monotone" dataKey="rides_per_hr" name="Trips / hour"
                stroke={S[0]} fill={S[0]} fillOpacity={0.14} strokeWidth={2}
              />
              <Line isAnimationActive={false}
                type="monotone" dataKey="eta" name="Wait (min)"
                stroke={S[1]} strokeWidth={2} dot={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
          <div className="card-foot">
            At 1.00× the market is saturated: every driver is on a pickup, the wait sits
            at the 30-minute ceiling, and it completes{' '}
            <strong>{lowPrice.rides_per_hr.toFixed(0)} trips/hour</strong>. At{' '}
            {peak.multiplier.toFixed(2)}× it completes{' '}
            <strong>{peak.rides_per_hr.toFixed(0)}</strong> — a{' '}
            {((peak.rides_per_hr / lowPrice.rides_per_hr - 1) * 100).toFixed(0)}% increase
            in <em>trips</em> from a price <em>increase</em>. Fewer riders want a ride, and
            far more of them get one.
          </div>
        </Card>

        <Card
          title="Why: trip supply is single-peaked in idle drivers"
          sub="Q(I) = (L − I)/(t + T(I)) for the same 46-driver zone. Too few idle drivers and every match is a long chase; too many and capacity sits unused."
        >
          <ResponsiveContainer width="100%" height={250}>
            <ComposedChart data={supply} margin={{ top: 6, right: 10, left: -14, bottom: 4 }}>
              <CartesianGrid {...GRID_PROPS} />
              <XAxis
                dataKey="idle_drivers" type="number" tick={{ fontSize: 10.5 }}
                tickLine={false} axisLine={{ stroke: 'var(--axis)' }}
                domain={[0, 26]}
                label={{ value: 'idle drivers', position: 'insideBottom',
                  offset: -2, fontSize: 10.5, fill: 'var(--muted)' }}
              />
              <YAxis tick={{ fontSize: 10.5 }} axisLine={false} tickLine={false} width={44} />
              <Tooltip
                content={
                  <ChartTooltip
                    labelFormatter={(v) => `${Number(v).toFixed(1)} idle drivers`}
                    valueFormatter={(v) => v.toFixed(1)}
                  />
                }
              />
              <Area isAnimationActive={false}
                type="monotone" dataKey="rides_per_hr" name="Trips / hour"
                stroke={S[0]} fill={S[0]} fillOpacity={0.14} strokeWidth={2}
              />
              <Line isAnimationActive={false}
                type="monotone" dataKey="eta" name="Wait (min)"
                stroke={S[1]} strokeWidth={2} dot={false}
              />
              <ReferenceDot
                x={speak.idle_drivers} y={speak.rides_per_hr} r={5}
                fill="var(--accent)" stroke="var(--surface)" strokeWidth={2}
              />
            </ComposedChart>
          </ResponsiveContainer>
          <div className="card-foot">
            The peak sits at <strong>{speak.idle_drivers.toFixed(2)} idle drivers</strong>{' '}
            and <strong>{speak.rides_per_hr.toFixed(1)} trips/hour</strong>. The
            price-sweep optimum on the left independently lands at{' '}
            {peak.rides_per_hr.toFixed(1)} trips/hour — the two curves agree to within
            0.01%, which is the check that the pricing engine really is choosing a point
            on the physical supply curve rather than fitting noise.
          </div>
        </Card>
      </div>

      <Card
        title="The loss from getting the price wrong is wildly asymmetric"
        sub="A two-pass sweep: first grid-search the welfare-maximising city-wide price level, then move ±40% away from THAT point while PTv2 keeps running. Both series are indexed to 100 at the optimum, so welfare and trips share one honest scale."
      >
        <Legend
          items={[
            { label: 'Total welfare (index)', color: S[0] },
            { label: 'Rides (index)', color: S[2] },
          ]}
        />
        <ResponsiveContainer width="100%" height={230}>
          <ComposedChart data={dev} margin={{ top: 10, right: 14, left: -12, bottom: 4 }}>
            <CartesianGrid {...GRID_PROPS} />
            <XAxis
              dataKey="pct" tick={{ fontSize: 10.5 }} tickLine={false}
              axisLine={{ stroke: 'var(--axis)' }}
              tickFormatter={(v) => `${v > 0 ? '+' : ''}${v}%`}
            />
            <YAxis tick={{ fontSize: 10.5 }} axisLine={false} tickLine={false} width={44}
              domain={[30, 105]} tickFormatter={(v) => v.toFixed(0)} />
            <Tooltip
              content={
                <ChartTooltip
                  labelFormatter={(v) => `Price level ${v > 0 ? '+' : ''}${v}%`}
                  valueFormatter={(v) => `${v.toFixed(1)} (index)`}
                />
              }
            />
            <ReferenceLine
              x={devBest.pct} stroke="var(--accent)" strokeDasharray="4 3"
              label={{ value: 'optimum', fontSize: 10.5, fill: 'var(--accent)', position: 'top' }}
            />
            <Area isAnimationActive={false}
              type="monotone" dataKey="welfare_idx" name="Total welfare"
              stroke={S[0]} fill={S[0]} fillOpacity={0.14} strokeWidth={2}
              dot={{ r: 3 }}
            />
            <Line isAnimationActive={false}
              type="monotone" dataKey="rides_idx" name="Rides"
              stroke={S[2]} strokeWidth={2} dot={{ r: 3 }}
            />
          </ComposedChart>
        </ResponsiveContainer>
        <div className="card-foot">
          The optimum sits at{' '}
          {pricing.deviation_optimum_scale.toFixed(2)}× the price PTv2 would otherwise
          set — the sweep scales the engine's own output, it does not replace it.
          Pricing{' '}
          <strong>30% below</strong> it costs <strong>{lossUnder.toFixed(0)}%</strong> of
          welfare; pricing <strong>30% above</strong> costs only{' '}
          <strong>{lossOver.toFixed(1)}%</strong> — a{' '}
          {(lossUnder / lossOver).toFixed(1)}× asymmetry. Castillo, Knoepfle &amp; Weyl
          report the same shape on Uber data, more extreme still (41% versus under 4%).
          The practical consequence: when the demand forecast is uncertain, a surge
          engine should err high. The cost of being 30% too expensive is a rounding
          error next to the cost of being 30% too cheap.
        </div>
      </Card>

      <h2>The service-level dial</h2>
      <div className="grid grid-2">
        <Card
          title="Tightening the ETA target trades rides for wait time"
          sub="Sweeping PTv2's target from 2.5 to 10 minutes over 60 days. There is no free lunch — only a frontier, and a choice about where on it to sit."
        >
          <Legend
            items={[
              { label: 'Rides (index, best = 100)', color: S[0] },
              { label: 'Rider surplus (index)', color: S[2] },
            ]}
          />
          <ResponsiveContainer width="100%" height={128}>
            <ComposedChart
              data={frontier}
              margin={{ top: 6, right: 10, left: -12, bottom: 0 }}
            >
              <CartesianGrid {...GRID_PROPS} />
              <XAxis dataKey="eta_target" tick={false} tickLine={false} height={4}
                axisLine={{ stroke: 'var(--axis)' }} />
              <YAxis tick={{ fontSize: 10 }} axisLine={false} tickLine={false}
                width={44} domain={[93, 101]} ticks={[93, 95, 97, 99, 101]}
                tickFormatter={(v) => v.toFixed(0)} />
              <Tooltip
                content={
                  <ChartTooltip
                    labelFormatter={(v) => `ETA target ${v} min`}
                    valueFormatter={(v) => `${v.toFixed(2)} (index)`}
                  />
                }
              />
              <ReferenceLine y={100} stroke="var(--axis)" strokeDasharray="3 3" />
              <Line isAnimationActive={false} type="monotone" dataKey="rides_idx"
                name="Rides" stroke={S[0]} strokeWidth={2} dot={{ r: 3 }} />
              <Line isAnimationActive={false} type="monotone" dataKey="surplus_idx"
                name="Rider surplus" stroke={S[2]} strokeWidth={2} dot={{ r: 3 }} />
            </ComposedChart>
          </ResponsiveContainer>

          <div style={{ fontSize: 11, color: 'var(--muted)', margin: '10px 0 2px' }}>
            Realised average wait, minutes
          </div>
          <ResponsiveContainer width="100%" height={112}>
            <ComposedChart
              data={frontier}
              margin={{ top: 4, right: 10, left: -12, bottom: 0 }}
            >
              <CartesianGrid {...GRID_PROPS} />
              <XAxis dataKey="eta_target" tick={{ fontSize: 10 }} tickLine={false}
                axisLine={{ stroke: 'var(--axis)' }}
                tickFormatter={(v) => `${v}m`} />
              <YAxis tick={{ fontSize: 10 }} axisLine={false} tickLine={false} width={44} />
              <Tooltip
                content={
                  <ChartTooltip
                    labelFormatter={(v) => `ETA target ${v} min`}
                    valueFormatter={(v) => `${v.toFixed(2)} min`}
                  />
                }
              />
              <Area isAnimationActive={false} type="monotone" dataKey="avg_eta"
                name="Realised avg wait" stroke={S[1]} fill={S[1]} fillOpacity={0.15}
                strokeWidth={2} dot={{ r: 3 }} />
            </ComposedChart>
          </ResponsiveContainer>
          <div className="card-foot">
            Rides peak at a{' '}
            {fr.reduce((a, b) => (b.rides > a.rides ? b : a)).eta_target}-minute target
            and rider surplus at{' '}
            {fr.reduce((a, b) => (b.rider_surplus > a.rider_surplus ? b : a)).eta_target}{' '}
            minutes — tighter than that and the surge needed to protect the wait costs
            more demand than the shorter wait wins back; looser and the wait itself
            starts driving riders away. Note the axis on the top panel: the whole
            frontier spans about six index points, so this is a real but small trade,
            visible only because the two panels are scaled separately. The realised wait
            always sits well under the target, which only binds in the busiest hours.
          </div>
        </Card>

        <Card
          title="Where surge actually fires"
          sub="Two panels on one hour-of-day axis: the demand PTv2 is responding to, and the multiplier it chooses in response."
        >
          <div style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 2 }}>
            Requests per hour, per region
          </div>
          <ResponsiveContainer width="100%" height={112}>
            <ComposedChart data={prof} margin={{ top: 4, right: 10, left: -12, bottom: 0 }}>
              <CartesianGrid {...GRID_PROPS} />
              <XAxis dataKey="hour" tick={false} tickLine={false} height={4}
                axisLine={{ stroke: 'var(--axis)' }} />
              <YAxis tick={{ fontSize: 10 }} axisLine={false} tickLine={false} width={44} />
              <Tooltip
                content={
                  <ChartTooltip
                    labelFormatter={(v) => `${v}:00`}
                    valueFormatter={(v) => v.toFixed(1)}
                  />
                }
              />
              <Bar isAnimationActive={false} dataKey="demand" name="Requests / hour"
                fill={S[0]} fillOpacity={0.32} radius={[3, 3, 0, 0]} />
            </ComposedChart>
          </ResponsiveContainer>

          <div style={{ fontSize: 11, color: 'var(--muted)', margin: '10px 0 2px' }}>
            PTv2 multiplier chosen
          </div>
          <ResponsiveContainer width="100%" height={116}>
            <ComposedChart data={prof} margin={{ top: 4, right: 10, left: -12, bottom: 0 }}>
              <CartesianGrid {...GRID_PROPS} />
              <XAxis dataKey="hour" tick={{ fontSize: 10 }} interval={2} tickLine={false}
                axisLine={{ stroke: 'var(--axis)' }} />
              <YAxis tick={{ fontSize: 10 }} axisLine={false} tickLine={false} width={44}
                domain={[1, 'auto']} tickFormatter={(v) => `${v.toFixed(2)}×`} />
              <Tooltip
                content={
                  <ChartTooltip
                    labelFormatter={(v) => `${v}:00`}
                    valueFormatter={(v) => `${v.toFixed(3)}×`}
                  />
                }
              />
              <Area isAnimationActive={false} type="monotone" dataKey="ptv2_multiplier"
                name="PTv2 multiplier" stroke={S[3]} fill={S[3]} fillOpacity={0.18}
                strokeWidth={2.5} />
            </ComposedChart>
          </ResponsiveContainer>
          <div className="card-foot">
            The multiplier peaks in the 07–09 commute, as expected. What is less
            obvious is the overnight flank: surge rises steadily from 01:00 to 06:00 and
            sits <em>higher</em> at 04:00 ({prof[4].ptv2_multiplier.toFixed(2)}×) than in
            the 18:00 evening peak ({prof[18].ptv2_multiplier.toFixed(2)}×), even though
            demand at 04:00 is a fifth as large. Driver supply is thinner still at that
            hour, so holding a 4.5-minute wait costs more price pressure there. A
            controller responds to the RATIO of demand to supply, not to demand; a
            blanket peak-hour price rise would surge the wrong hours entirely.
          </div>
        </Card>
      </div>

      <Callout neutral>
        <strong>What a hiring manager should take from this section.</strong> The
        interesting result is not that surge beats no-surge — that is trivially true.
        It is that (a) the honest comparison is against an <em>optimised</em> static
        price, not a naive one; (b) against that benchmark surge buys throughput and
        service level rather than revenue; and (c) the cost of erring is deeply
        asymmetric, which is a concrete argument for how a controller should behave
        when its demand forecast is uncertain — the subject of the next section.
      </Callout>
    </>
  );
}
