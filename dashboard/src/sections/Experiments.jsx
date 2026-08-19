import React from 'react';
import {
  ResponsiveContainer, BarChart, Bar, ComposedChart, Line, Area, XAxis, YAxis,
  CartesianGrid, Tooltip, ReferenceLine, Cell, ErrorBar,
} from 'recharts';
import { Card, Tiles, Tile, Callout, Table, Legend, Verdict, ChartTooltip } from '../components/ui';
import { SERIES_LIGHT, SERIES_DARK, GRID_PROPS, fmtPct } from '../theme';
import ex from '../data/experiment.json';

export default function Experiments({ dark }) {
  const S = dark ? SERIES_DARK : SERIES_LIGHT;
  const truth = ex.truth.rides;
  const D = ex.designs;
  const user = D[0];
  const geo = D[1];
  const sb6 = D.find((d) => d.design === 'Switchback, 6h blocks');
  const sb1 = D.find((d) => d.design === 'Switchback, 1h blocks');
  const cuped = D.find((d) => d.design.includes('CUPED'));
  const burn = D.find((d) => d.design.includes('burn-in'));

  // The naive geo split is excluded from the chart and shown in the table
  // instead: its interval is ~40x wider than every other design, so plotting
  // it compresses the arms that actually matter into a single pixel column.
  const chart = D.filter((d) => !d.design.startsWith('Geo split (3 of 6')).map((d) => ({
    ...d,
    short: d.design
      .replace('Rider-level split (50/50 within each region-hour)', 'Rider-level split')
      .replace('Geo split (3 of 6 regions treated, naive means)', 'Geo split, naive')
      .replace('Geo split + pre-period normalisation', 'Geo split, normalised')
      .replace('Switchback, ', 'Switchback ')
      .replace(' blocks', ''),
    est_pct: d.mean_estimate * 100,
    err: [1.96 * d.sd_across_draws * 100, 1.96 * d.sd_across_draws * 100],
    kind: d.design.startsWith('Switchback') ? 'switchback'
      : d.design.startsWith('Geo') ? 'geo' : 'user',
  }));

  // Slots 1-3 of the validated palette are the only trio that clears the
  // all-pairs colour-vision gates in BOTH light and dark modes.
  const kindColor = (k) => (k === 'switchback' ? S[0] : k === 'geo' ? S[1] : S[2]);

  const bc = ex.block_curve.map((r) => ({
    ...r,
    abs_bias_pp: Math.abs(r.bias) * 100,
    sd_pp: r.sd * 100,
    rmse_pp: r.rmse * 100,
  }));

  const carryT = ex.carryover.filter((c) => c.arm === 'treatment');
  const carryC = ex.carryover.filter((c) => c.arm === 'control');
  const carry = carryT.map((t) => {
    const c = carryC.find((x) => x.hours_since_switch === t.hours_since_switch);
    return {
      hours_since_switch: t.hours_since_switch,
      treatment: t.gap_pct,
      treatment_band: [t.gap_pct - 1.96 * t.gap_se, t.gap_pct + 1.96 * t.gap_se],
      control: c?.gap_pct,
      control_band: c
        ? [c.gap_pct - 1.96 * c.gap_se, c.gap_pct + 1.96 * c.gap_se]
        : undefined,
    };
  });

  return (
    <>
      <div className="eyebrow">05 · Experiment design</div>
      <h1>How do we measure a pricing change without fooling ourselves?</h1>
      <p className="lede">
        The treatment is a real decision: tighten PTv2's service target from a
        4.5-minute wait to 3.2 minutes — surge harder to protect wait times. Because
        this is a simulator, the counterfactual is computable: run the same demand path
        entirely on control and entirely on treatment. That global effect is the answer
        every design below is graded against.
      </p>

      <Verdict
        points={[
          { value: `${(truth * 100).toFixed(2)}%`, label: 'true effect on rides' },
          { value: `${(user.mean_estimate * 100).toFixed(2)}%`,
            label: 'what a rider-level A/B reports', tone: 'var(--bad)' },
          { value: `${(sb1.mean_estimate * 100).toFixed(2)}%`,
            label: 'what a 1-hour switchback reports', tone: 'var(--good)' },
          { value: fmtPct(cuped.variance_reduction_vs_base, 0),
            label: 'variance removed by CUPED', tone: 'var(--good)' },
        ]}
      >
        <strong>Randomise on time, not on riders or on geography.</strong> A rider-level
        split reports {(user.mean_estimate / truth).toFixed(1)}× the true effect and its
        95% interval covers the truth {fmtPct(user.coverage_95, 0)} of the time; a naive
        geo split gets the <em>sign</em> wrong {fmtPct(1 - geo.sign_correct, 0)} of the
        time. Switchbacks work, and CUPED makes them{' '}
        {(sb6.mde_80 / cuped.mde_80).toFixed(1)}× more sensitive.
      </Verdict>

      <Tiles cols={4}>
        <Tile
          label="True effect on rides"
          value={`${(truth * 100).toFixed(2)}%`}
          note={`± ${(ex.truth.rides_sd * 100).toFixed(2)}pp across 4 market seeds`}
        />
        <Tile
          label="True effect on bookings"
          value={`+${(ex.truth.gross_bookings * 100).toFixed(2)}%`}
          note="the trade the treatment is making"
        />
        <Tile
          label="True effect on wait time"
          value={`${ex.truth.eta_minutes.toFixed(2)} min`}
          note="what the treatment was for"
        />
        <Tile
          label="Rider-level A/B says"
          value={`${(user.mean_estimate * 100).toFixed(2)}%`}
          note={`${(user.mean_estimate / truth).toFixed(1)}× the truth, 95% CI covers it ${fmtPct(user.coverage_95, 0)} of the time`}
          tone="var(--bad)"
        />
      </Tiles>

      <Callout>
        <strong>Why rider-level randomisation cannot work here.</strong> Both arms draw
        on one driver pool. Treated riders see a higher surge, take fewer rides, and
        thereby free up drivers — which shortens the wait for the <em>control</em> arm
        too. The contrast that comes out is a within-cell price effect measured at a
        contaminated wait time, not the effect of running the policy. Lyft reports that
        user-split designs account for about 90% of its randomised studies, and
        Chamandy's worked example put the resulting error at 6×.
      </Callout>

      <h2>Eleven designs, one true answer</h2>
      <Card
        title={`Estimated effect on rides, ±1.96 SD across ${ex.meta.n_draws} randomisation draws`}
        sub="Every draw re-randomises both the treatment assignment and the market's stochastic realisation on a fixed latent-demand path, so the whiskers are the estimator's sampling distribution. Ten of the eleven designs are plotted; the naive geo split is in the table below."
      >
        <Legend
          items={[
            { label: 'Rider-level split', color: S[2] },
            { label: 'Geo split', color: S[1] },
            { label: 'Switchback', color: S[0] },
          ]}
        />
        <ResponsiveContainer width="100%" height={340}>
          <BarChart
            data={chart} layout="vertical"
            margin={{ top: 12, right: 26, left: 142, bottom: 6 }}
          >
            <CartesianGrid {...GRID_PROPS} horizontal={false} vertical />
            <XAxis
              type="number" tick={{ fontSize: 10.5 }} tickLine={false}
              axisLine={{ stroke: 'var(--axis)' }}
              tickFormatter={(v) => `${Math.round(v)}%`}
            />
            <YAxis
              type="category" dataKey="short" width={140}
              tick={{ fontSize: 10.5 }} tickLine={false} axisLine={false}
            />
            <Tooltip
              content={
                <ChartTooltip
                  valueFormatter={(v) => (typeof v === 'number' ? `${v.toFixed(2)}%` : v)}
                />
              }
            />
            <ReferenceLine x={0} stroke="var(--axis)" />
            <ReferenceLine
              x={truth * 100} stroke="var(--accent)" strokeWidth={1.5} strokeDasharray="4 3"
              label={{ value: `truth ${(truth * 100).toFixed(2)}%`, position: 'top',
                fontSize: 10.5, fill: 'var(--accent)' }}
            />
            <Bar isAnimationActive={false} dataKey="est_pct" name="Estimated effect" barSize={14} radius={[0, 4, 4, 0]}>
              {chart.map((c, i) => <Cell key={i} fill={kindColor(c.kind)} />)}
              <ErrorBar dataKey="err" width={4} strokeWidth={1.4} stroke="var(--text-2)" />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
        <div className="card-foot">
          The naive geo split is left off this chart because it would flatten
          everything else: its interval spans ±{(1.96 * geo.sd_across_draws * 100).toFixed(0)}{' '}
          percentage points, about{' '}
          {(geo.sd_across_draws / cuped.sd_across_draws).toFixed(0)}× the width of the
          CUPED-adjusted switchback. It is off the scale in the wrong direction: with six zones
          differing by an order of magnitude in size, whichever three land in treatment
          determines the answer. It reports a mean effect of{' '}
          <strong>+{(geo.mean_estimate * 100).toFixed(0)}%</strong> on a true effect of{' '}
          {(truth * 100).toFixed(2)}%, and gets the <em>sign</em> right only{' '}
          {fmtPct(geo.sign_correct, 0)} of the time — a coin flip.
        </div>
      </Card>

      <Card
        title="Full results"
        sub="Bias is mean estimate minus truth, with its own Monte-Carlo standard error over 60 draws. Coverage is the share of draws whose 95% interval contains the truth — it should be 0.95. MDE is the effect size detectable at 80% power."
      >
        <Table
          highlight={(r) => r.design.includes('CUPED')}
          columns={[
            { key: 'design', label: 'Design' },
            { key: 'mean_estimate', label: 'Mean est.', num: true,
              render: (r) => (
                <span className="cell-strong">{(r.mean_estimate * 100).toFixed(2)}%</span>
              ) },
            { key: 'bias', label: 'Bias (pp)', num: true,
              render: (r) => (
                <span className={Math.abs(r.bias) > 0.01 ? 'down' : undefined}>
                  {r.bias >= 0 ? '+' : ''}{(r.bias * 100).toFixed(2)}
                  <span style={{ color: 'var(--muted)' }}>
                    {' '}± {(1.96 * r.bias_mcse * 100).toFixed(2)}
                  </span>
                </span>
              ) },
            { key: 'sd_across_draws', label: 'SD (pp)', num: true,
              render: (r) => (r.sd_across_draws * 100).toFixed(2) },
            { key: 'rmse', label: 'RMSE (pp)', num: true,
              render: (r) => (r.rmse * 100).toFixed(2) },
            { key: 'coverage_95', label: 'Coverage', num: true,
              render: (r) => (
                <span className={r.coverage_95 >= 0.85 ? 'up' : 'down'}>
                  {fmtPct(r.coverage_95, 0)}
                </span>
              ) },
            { key: 'sign_correct', label: 'Sign right', num: true,
              render: (r) => fmtPct(r.sign_correct, 0) },
            { key: 'mde_80', label: 'MDE @80%', num: true,
              render: (r) => `${(r.mde_80 * 100).toFixed(2)}%` },
          ]}
          rows={D}
        />
        <div className="card-foot">
          <strong>A note on the analysis unit.</strong> Every switchback here is analysed
          at the <em>block</em> level, not the region-hour level, because the block is
          the randomisation unit. DoorDash published what happens if you get this wrong:
          a delivery-level t-test on a switchback produced a false-positive rate of 0.62
          against a nominal 0.05. The coverage column above is the same diagnostic run
          on this design — it sits near 0.95 for the switchbacks and at{' '}
          {fmtPct(user.coverage_95, 0)} for the rider-level split.
        </div>
      </Card>

      <h2>Choosing the block length</h2>
      <div className="grid grid-2">
        <Card
          title="The bias–variance dial"
          sub="Short blocks give many independent units but let state carry across boundaries; long blocks are cleaner per block and there are far fewer of them."
        >
          <Legend
            items={[
              { label: '|bias| (pp)', color: S[1] },
              { label: 'SD across draws (pp)', color: S[0] },
              { label: 'RMSE (pp)', color: S[6] },
            ]}
          />
          <ResponsiveContainer width="100%" height={250}>
            <ComposedChart data={bc} margin={{ top: 8, right: 12, left: -14, bottom: 4 }}>
              <CartesianGrid {...GRID_PROPS} />
              <XAxis
                dataKey="block_hours" tick={{ fontSize: 10.5 }} tickLine={false}
                axisLine={{ stroke: 'var(--axis)' }}
                tickFormatter={(v) => `${v}h`}
              />
              <YAxis tick={{ fontSize: 10.5 }} axisLine={false} tickLine={false} width={44} />
              <Tooltip
                content={
                  <ChartTooltip
                    labelFormatter={(v) => `${v}-hour blocks`}
                    valueFormatter={(v) => `${v.toFixed(2)} pp`}
                  />
                }
              />
              <Line isAnimationActive={false} type="monotone" dataKey="abs_bias_pp" name="|bias| (pp)"
                stroke={S[1]} strokeWidth={2} dot={{ r: 3.5 }} />
              <Line isAnimationActive={false} type="monotone" dataKey="sd_pp" name="SD across draws (pp)"
                stroke={S[0]} strokeWidth={2} dot={{ r: 3.5 }} />
              <Line isAnimationActive={false} type="monotone" dataKey="rmse_pp" name="RMSE (pp)"
                stroke={S[6]} strokeWidth={2.5} dot={{ r: 4 }} />
            </ComposedChart>
          </ResponsiveContainer>
          <div className="card-foot">
            Bias climbs monotonically from 1-hour to 12-hour blocks — that is the
            carryover cost — while variance climbs with it, because longer blocks mean
            fewer independent units. Two points are worth naming. The <strong>24-hour
            block breaks the pattern</strong>: a block that spans a whole day contains a
            complete demand profile, so hour-of-day and day-of-week balance themselves
            and both bias and variance fall back. And <strong>no single block's bias is
            individually distinguishable from zero</strong> at 60 draws — the largest
            |t| across the six is{' '}
            {Math.max(...bc.map((r) => r.bias_t)).toFixed(1)}. The trend is the finding;
            no individual point is. On RMSE the two winners are{' '}
            {bc.slice().sort((a, b) => a.rmse_pp - b.rmse_pp).slice(0, 2)
              .map((r) => `${r.block_hours}h`).join(' and ')} — short blocks, or blocks
            aligned to the daily cycle. The awkward middle is where a design goes wrong.
          </div>
        </Card>

        <Card
          title="How long the market takes to settle after a flip"
          sub={`Hours since the arm actually changed, against the steady-state level of the arm now running, averaged over ${ex.carryover_draws} independent randomisations of a ${ex.carryover_block_hours}-hour switchback. Bands are 95% intervals. Zero means fully adjusted.`}
        >
          <Legend
            items={[
              { label: 'Treatment blocks', color: S[0] },
              { label: 'Control blocks', color: S[1] },
            ]}
          />
          <ResponsiveContainer width="100%" height={250}>
            <ComposedChart data={carry} margin={{ top: 8, right: 12, left: -12, bottom: 4 }}>
              <CartesianGrid {...GRID_PROPS} />
              <XAxis
                dataKey="hours_since_switch" tick={{ fontSize: 10.5 }} tickLine={false}
                axisLine={{ stroke: 'var(--axis)' }}
                label={{ value: 'hours since switch', position: 'insideBottom',
                  offset: -2, fontSize: 10.5, fill: 'var(--muted)' }}
              />
              <YAxis tick={{ fontSize: 10.5 }} axisLine={false} tickLine={false} width={48}
                tickFormatter={(v) => `${v > 0 ? '+' : ''}${v.toFixed(0)}%`} />
              <Tooltip
                content={
                  <ChartTooltip
                    labelFormatter={(v) => `${v}h since switch`}
                    valueFormatter={(v) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`}
                  />
                }
              />
              <ReferenceLine y={0} stroke="var(--axis)" />
              <Area isAnimationActive={false} type="monotone" dataKey="treatment_band"
                name="Treatment 95%" stroke="none" fill={S[0]} fillOpacity={0.15} />
              <Area isAnimationActive={false} type="monotone" dataKey="control_band"
                name="Control 95%" stroke="none" fill={S[1]} fillOpacity={0.15} />
              <Line isAnimationActive={false} type="monotone" dataKey="treatment" name="Treatment"
                stroke={S[0]} strokeWidth={2} dot={{ r: 3.5 }} />
              <Line isAnimationActive={false} type="monotone" dataKey="control" name="Control"
                stroke={S[1]} strokeWidth={2} dot={{ r: 3.5 }} />
            </ComposedChart>
          </ResponsiveContainer>
          <div className="card-foot">
            Only blocks where the arm actually <em>flipped</em> are counted — a block
            that repeats the previous arm is not a switch. Each cell is compared with the
            same zone and hour-of-day in a full-horizon run of whichever arm is in force,
            so zero means "already at steady state". The first hour after a flip is
            displaced by {carryT[0].gap_pct.toFixed(1)}% on the treatment side and{' '}
            {carryC[0].gap_pct.toFixed(1)}% on the control side — five to six standard
            errors — and both relax toward zero within about two hours. That is the
            carryover which biases switchbacks, and the empirical version of Hu &amp;
            Wager's result that it slows convergence from T<sup>−1/2</sup> to
            T<sup>−1/3</sup>.
          </div>
        </Card>
      </div>

      <h2>Buying back power</h2>
      <div className="grid grid-2">
        <Card
          title={`CUPED cuts variance by ${(cuped.variance_reduction_vs_base * 100).toFixed(0)}% on this design`}
          sub="Regression adjustment on the pre-period mean of the same zone × day-of-week × hour cell, applied at the block level."
        >
          <Table
            columns={[
              { key: 'k', label: '' },
              { key: 'base', label: '6h switchback', num: true },
              { key: 'burn', label: '+ 1h burn-in', num: true },
              { key: 'cuped', label: '+ CUPED', num: true },
            ]}
            rows={[
              {
                k: 'Mean estimate',
                base: `${(sb6.mean_estimate * 100).toFixed(2)}%`,
                burn: `${(burn.mean_estimate * 100).toFixed(2)}%`,
                cuped: <span className="cell-strong">{(cuped.mean_estimate * 100).toFixed(2)}%</span>,
              },
              {
                k: 'SD across draws (pp)',
                base: (sb6.sd_across_draws * 100).toFixed(2),
                burn: (burn.sd_across_draws * 100).toFixed(2),
                cuped: <span className="cell-strong up">{(cuped.sd_across_draws * 100).toFixed(2)}</span>,
              },
              {
                k: 'Variance reduction',
                base: '—',
                burn: fmtPct(burn.variance_reduction_vs_base, 0),
                cuped: <span className="up">{fmtPct(cuped.variance_reduction_vs_base, 0)}</span>,
              },
              {
                k: 'RMSE (pp)',
                base: (sb6.rmse * 100).toFixed(2),
                burn: (burn.rmse * 100).toFixed(2),
                cuped: <span className="cell-strong up">{(cuped.rmse * 100).toFixed(2)}</span>,
              },
              {
                k: 'Detectable effect @80% power',
                base: `${(sb6.mde_80 * 100).toFixed(2)}%`,
                burn: `${(burn.mde_80 * 100).toFixed(2)}%`,
                cuped: <span className="cell-strong">{(cuped.mde_80 * 100).toFixed(2)}%</span>,
              },
            ]}
          />
          <div className="card-foot">
            Deng, Xu, Kohavi &amp; Walker report roughly 50% variance reduction from CUPED
            on Bing metrics; the {fmtPct(cuped.variance_reduction_vs_base, 0)} seen here
            is higher because a marketplace's zone × hour-of-week profile is far more
            predictable than a search user's session. Note the bias column too: it drops
            from {(sb6.bias * 100).toFixed(2)}pp to {(cuped.bias * 100).toFixed(2)}pp.
            That is not CUPED correcting the design — the adjustment is orthogonal to
            treatment in expectation — it is the same draws with less noise in them, so
            the residual bias estimate lands closer to its own expectation. CUPED
            sharpens an unbiased design; it cannot rescue a biased one.
          </div>
        </Card>

        <Card
          title="Why the burn-in did not help here"
          sub="An honest negative result, and a reason it is the right thing to have tested."
        >
          <p style={{ marginBottom: 10 }}>
            Dropping the first hour of every 6-hour block left the bias essentially
            unchanged ({(sb6.bias * 100).toFixed(2)}pp →{' '}
            {(burn.bias * 100).toFixed(2)}pp, well inside Monte-Carlo error) and{' '}
            <em>raised</em> the standard deviation from {(sb6.sd_across_draws * 100).toFixed(2)}pp
            to {(burn.sd_across_draws * 100).toFixed(2)}pp — a net loss of{' '}
            {Math.abs(burn.variance_reduction_vs_base * 100).toFixed(0)}% in variance.
          </p>
          <p style={{ marginBottom: 10 }}>
            The carryover chart explains why, and the explanation is worth following.
            In the first hour after a flip the two arms are displaced in{' '}
            <em>opposite</em> directions — treatment {carryT[0].gap_pct.toFixed(1)}%
            above its steady state, control {carryC[0].gap_pct.toFixed(1)}% below.
            That inflates the measured contrast in exactly the hour a burn-in throws
            away. Since this switchback's residual bias is <em>positive</em> (it
            under-states a negative effect), removing the one component that pushed the
            contrast the other way makes the bias slightly worse, and costs{' '}
            {(100 / 6).toFixed(0)}% of the sample on top. Burn-in is the right tool when
            carryover attenuates; here it amplifies, and the tool backfires.
          </p>
          <Callout neutral>
            The general point: burn-in, CUPED, cluster choice and block length are four
            separate dials, and only one of them (block length) touches bias. Reaching
            for a variance-reduction technique when the problem is interference is the
            most common way a well-run experiment programme still ships the wrong answer.
          </Callout>
        </Card>
      </div>

      <Callout>
        <strong>The design decision this section supports.</strong> For a marketplace-wide
        pricing change: randomise on time, not on riders or on geography; keep blocks
        short or aligned to the daily cycle, and avoid the 6–12 hour middle; analyse at
        the block level; apply CUPED with a pre-period covariate; and expect a minimum
        detectable effect around{' '}
        {(cuped.mde_80 * 100).toFixed(1)}% on rides at {ex.meta.n_days} days and{' '}
        {ex.meta.n_regions} zones. If the effect you are hunting is smaller than that,
        the honest answer is to change the design — a longer horizon, more markets, or a
        shadow-price estimator — rather than to run it and read the p-value.
      </Callout>
    </>
  );
}
