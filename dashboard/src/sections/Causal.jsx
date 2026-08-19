import React from 'react';
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ReferenceLine, Cell, ScatterChart, Scatter, ErrorBar, ZAxis, LabelList,
} from 'recharts';
import { Card, Tiles, Tile, Callout, Table, Legend, Verdict, ChartTooltip } from '../components/ui';
import { SERIES_LIGHT, SERIES_DARK, GRID_PROPS, fmtNum } from '../theme';
import el from '../data/elasticity.json';

export default function Causal({ dark }) {
  const S = dark ? SERIES_DARK : SERIES_LIGHT;
  const truth = el.truth.structural;
  const gold = el.estimators.find((e) => e.family === 'experimental');
  const naive = el.estimators[0];
  const rd = el.estimators.find((e) => e.method.startsWith('Fuzzy RD'));
  const supplyBad = el.estimators.find((e) => e.method.includes('no wait control'));
  const hs = el.heterogeneity_summary;
  const dec = el.decomposition;

  const bars = el.estimators.map((e) => ({
    ...e,
    short: e.method
      .replace(' (cross-fitted LightGBM)', '')
      .replace(' (2SLS)', '')
      .replace(' - ', ' — '),
    err: [e.estimate - e.ci_lo, e.ci_hi - e.estimate],
  }));

  const het = el.heterogeneity.filter((r) => Number.isFinite(r.estimate));
  const hetRows = [...het].sort((a, b) => a.truth - b.truth);

  const pv = el.policy_value;
  const bestBelief = pv.reduce((a, b) => (b.gb_vs_default > a.gb_vs_default ? b : a));

  const ladder = el.three_estimands;

  // Slots 1-3 of the validated palette are the only trio that clears the
  // all-pairs colour-vision gates, which is what a three-way categorical
  // comparison needs.
  const colorFor = (fam) =>
    fam === 'experimental' ? S[2] : fam === 'quasi-experimental' ? S[0] : S[1];

  return (
    <>
      <div className="eyebrow">04 · Price elasticity &amp; causal inference</div>
      <h1>How much does demand actually respond to price?</h1>
      <p className="lede">
        The elasticity is the single parameter a PrimeTime-style controller cannot run
        without: it is what you invert to turn a service target into a price. It is also
        the parameter observational data struggles to identify, because the surge engine
        raises the price precisely when demand is high. Eight estimators, one known
        ground truth, and a couple of uncomfortable surprises.
      </p>

      <Verdict
        points={[
          { value: `${naive.bias_pct >= 0 ? '+' : ''}${naive.bias_pct.toFixed(0)}%`,
            label: 'bias, naive OLS', tone: 'var(--bad)' },
          { value: `${supplyBad.bias_pct >= 0 ? '+' : ''}${supplyBad.bias_pct.toFixed(0)}%`,
            label: 'bias, textbook supply-shifter IV', tone: 'var(--bad)' },
          { value: `${gold.bias_pct >= 0 ? '+' : ''}${gold.bias_pct.toFixed(1)}%`,
            label: 'bias, randomised price experiment', tone: 'var(--good)' },
          { value: `${(el.truth.structural / el.truth.global_equilibrium).toFixed(1)}×`,
            label: 'spread between four valid elasticities' },
        ]}
      >
        <strong>Only randomisation gets it right — and the textbook instrument is
        invalid here.</strong> A driver-supply shock is the classic way to identify a
        demand curve; in a congested marketplace supply also moves conversion directly
        through wait time, so the exclusion restriction fails by construction. Worse,
        there is no single elasticity to find: four legitimate definitions span{' '}
        {el.truth.global_equilibrium.toFixed(2)}–{el.truth.structural.toFixed(2)}, and
        quoting the wrong one to a finance team is a{' '}
        {(el.truth.structural / el.truth.global_equilibrium).toFixed(1)}× error.
      </Verdict>

      <Callout>
        <strong>The setup.</strong> The simulator's true elasticity is heterogeneous by
        construction — it varies by zone and between peak and off-peak, spanning{' '}
        {Math.min(...het.map((r) => r.truth)).toFixed(2)}–
        {Math.max(...het.map((r) => r.truth)).toFixed(2)}. The peak-hour values
        straddle the 0.9–1.4 band List, Muir, Pope &amp; Sun estimate for Lyft Standard
        rides on 21M passengers — five of six sit inside it, the Airport a little below
        — and off-peak trips are scaled 1.18× more elastic on the reasoning that
        discretionary travel is more price-sensitive than a commute, which pushes the
        upper half of the range above the band. That scaling is a modelling choice, not
        a published figure. The
        observation-weighted average is <strong>{truth.toFixed(4)}</strong>. Because we
        know it, each estimator can be scored on bias rather than on how tight its
        standard errors look.
      </Callout>

      <h2>Eight estimators, one answer</h2>
      <Tiles cols={4}>
        <Tile label="Ground truth" value={truth.toFixed(3)} note="observation-weighted mean elasticity" />
        <Tile
          label="Naive OLS"
          value={naive.estimate.toFixed(3)}
          note={`${naive.bias_pct >= 0 ? '+' : ''}${naive.bias_pct.toFixed(1)}% bias · CI excludes truth`}
          tone="var(--bad)"
        />
        <Tile
          label="Textbook supply-shifter IV"
          value={supplyBad.estimate.toFixed(3)}
          note={`${supplyBad.bias_pct >= 0 ? '+' : ''}${supplyBad.bias_pct.toFixed(0)}% bias · exclusion restriction fails`}
          tone="var(--bad)"
        />
        <Tile
          label="Randomised price experiment"
          value={gold.estimate.toFixed(3)}
          note={`${gold.bias_pct >= 0 ? '+' : ''}${gold.bias_pct.toFixed(2)}% bias · first-stage F ≈ ${fmtNum(gold.first_stage_f)}`}
          tone="var(--good)"
        />
      </Tiles>

      <Card
        title="Estimate with 95% confidence interval, against the true value"
        sub="Standard errors clustered by day throughout (2SLS via linearmodels, so the second stage uses the actual regressor rather than its fitted values). The dashed line is ground truth; an interval that does not cross it is an estimator that would have been confidently wrong."
      >
        <Legend
          items={[
            { label: 'Observational', color: S[1] },
            { label: 'Quasi-experimental', color: S[0] },
            { label: 'Experimental', color: S[2] },
          ]}
        />
        <ResponsiveContainer width="100%" height={290}>
          <BarChart data={bars} margin={{ top: 10, right: 20, left: 152, bottom: 6 }} layout="vertical">
            <CartesianGrid {...GRID_PROPS} horizontal={false} vertical />
            <XAxis
              type="number" domain={[0, 1.9]} tick={{ fontSize: 10.5 }}
              ticks={[0, 0.4, 0.8, 1.2, 1.6]}
              tickFormatter={(v) => v.toFixed(1)}
              tickLine={false} axisLine={{ stroke: 'var(--axis)' }}
            />
            <YAxis
              type="category" dataKey="short" width={150}
              tick={{ fontSize: 10.5 }} tickLine={false} axisLine={false}
            />
            <Tooltip
              content={
                <ChartTooltip valueFormatter={(v) => (typeof v === 'number' ? v.toFixed(4) : v)} />
              }
            />
            <ReferenceLine
              x={truth} stroke="var(--accent)" strokeWidth={1.5} strokeDasharray="4 3"
              label={{ value: `truth ${truth.toFixed(2)}`, position: 'top',
                fontSize: 10.5, fill: 'var(--accent)' }}
            />
            <Bar isAnimationActive={false} dataKey="estimate" name="Estimate" radius={[0, 4, 4, 0]} barSize={16}>
              {bars.map((b, i) => (
                <Cell key={i} fill={colorFor(b.family)} />
              ))}
              <ErrorBar dataKey="err" width={5} strokeWidth={1.5} stroke="var(--text-2)" />
              <LabelList
                dataKey="estimate" position="right" fontSize={10.5}
                fill="var(--text-2)" formatter={(v) => v.toFixed(3)}
              />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </Card>

      <Card
        title="Why each one lands where it does"
        sub="The interesting failures are the ones that look most rigorous."
      >
        <Table
          highlight={(r) => r.family === 'experimental'}
          columns={[
            { key: 'method', label: 'Estimator',
              render: (r) => (
                <>
                  <div className="cell-strong">{r.method}</div>
                  <span className={`pill ${r.family === 'experimental' ? 'exp'
                    : r.family === 'quasi-experimental' ? 'quasi' : ''}`}>
                    {r.family}
                  </span>
                </>
              ) },
            { key: 'estimate', label: 'Estimate', num: true,
              render: (r) => (
                <span className="cell-strong">{r.estimate.toFixed(4)}</span>
              ) },
            { key: 'se', label: 'SE', num: true, render: (r) => r.se.toFixed(4) },
            { key: 'bias_pct', label: 'Bias', num: true,
              render: (r) => (
                <span className={Math.abs(r.bias_pct) > 5 ? 'down' : 'up'}>
                  {r.bias_pct >= 0 ? '+' : ''}{r.bias_pct.toFixed(1)}%
                </span>
              ) },
            { key: 'covers_truth', label: 'CI covers truth', num: true,
              render: (r) => (r.covers_truth
                ? <span className="up">yes</span>
                : <span className="down">no</span>) },
            { key: 'note', label: 'What is going on',
              render: (r) => <span style={{ fontSize: 12 }}>{r.note}</span> },
          ]}
          rows={el.estimators}
        />
        <div className="card-foot">
          Three results deserve to be read twice. <strong>The textbook instrument
          fails outright</strong>: a driver-supply shock is the classic supply shifter
          for identifying a demand curve, but in a congested marketplace supply{' '}
          <em>also</em> moves rider conversion directly through wait time. The exclusion
          restriction is violated by the physics of the problem, and the estimate lands{' '}
          {supplyBad.bias_pct.toFixed(0)}% high. <strong>Blocking that channel repairs
          it</strong> — but only because we happen to know the true structural equation;
          conditioning on a post-treatment variable is not a design you could defend on
          data alone. And <strong>double machine learning lands close, for a reason
          worth being nervous about</strong>: once calendar, weather, events and realised
          wait time are flexibly partialled out, most of the price variation left over is
          the pricing engine's own demand-forecast error, which happens to be exogenous.
          DML is exploiting an accidental natural experiment. Orthogonalisation removes
          regularisation bias; it never removes omitted-variable bias, and here it looks
          right by luck rather than by design.
        </div>
      </Card>

      <h2>There is no such thing as "the" elasticity</h2>
      <Callout>
        <strong>Four different numbers, differing by{' '}
        {(el.truth.structural / el.truth.global_equilibrium).toFixed(1)}×, all correctly
        called "the price elasticity of demand".</strong> Which one you need depends
        entirely on the decision. Quoting the structural elasticity to a finance team
        sizing a city-wide fare change overstates the volume impact by exactly that
        factor.
      </Callout>

      <Card>
        <Table
          columns={[
            { key: 'estimand', label: 'Estimand',
              render: (r, i) => (
                <>
                  <div className="cell-strong">
                    <span className="swatch" style={{ background: S[i] }} />
                    {r.estimand}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-2)', marginTop: 3,
                    maxWidth: '52ch' }}>{r.detail}</div>
                </>
              ) },
            { key: 'use', label: 'The decision it answers',
              render: (r) => <span style={{ fontSize: 12.5 }}>{r.use}</span> },
            { key: 'truth', label: 'True value', num: true,
              render: (r) => (r.truth === null || r.truth === undefined
                ? <span style={{ color: 'var(--muted)' }}>defined by the design</span>
                : <span className="cell-strong">{r.truth.toFixed(3)}</span>) },
            { key: 'estimate', label: 'Recovered here', num: true,
              render: (r) => (r.estimate === null || r.estimate === undefined
                ? <span style={{ color: 'var(--muted)' }}>—</span>
                : r.estimate.toFixed(3)) },
          ]}
          rows={ladder}
        />
        <div className="card-foot">
          <strong>The arithmetic closes.</strong> Since rides = demand × C(price, wait)
          and conversion falls in wait, the total price effect is
          β<sub>total</sub> = β + β<sub>wait</sub> · (∂wait/∂ log p) — and because
          raising the price frees drivers, ∂wait/∂ log p is negative, so the feedback
          term shrinks the measured elasticity. Estimating
          the wait-time response from the same experiment gives ∂wait/∂ log p ={' '}
          {dec.d_eta_d_logp.toFixed(2)} minutes, so the feedback term is −{' '}
          {dec.feedback_term.toFixed(3)} and the implied total is{' '}
          {dec.implied_total.toFixed(3)} against a directly measured{' '}
          {dec.measured_total.toFixed(3)} — agreement to within{' '}
          {(100 * Math.abs(dec.implied_total / dec.measured_total - 1)).toFixed(0)}%, the
          remainder being second-order terms and capacity censoring.
        </div>
      </Card>

      <Card
        title="Estimand C, zone by zone — and why the average hides the story"
        sub="Holding one zone's price 12% up or down for 200 simulated days and measuring that zone's rides, averaged over two market seeds. Drivers are free to relocate between zones in response."
      >
        <Table
          columns={[
            { key: 'region', label: 'Zone' },
            { key: 'elasticity', label: 'Sustained own-price elasticity', num: true,
              render: (r) => (
                <span className={r.elasticity < 0 ? 'down cell-strong' : 'cell-strong'}>
                  {r.elasticity.toFixed(3)}
                </span>
              ) },
          ]}
          rows={el.truth.region_elasticities}
        />
        <div className="card-foot">
          The Airport comes out <strong>negative</strong>: holding its price up for
          months there raises its rides. That is not a bug, it is the wild goose chase
          from the supply side. The Airport is the least price-sensitive zone in the
          simulator (structural β {Math.min(...het.map((r) => r.truth)).toFixed(2)}), so
          a sustained price rise costs it little demand while pulling drivers in from
          neighbouring zones, and the shorter wait wins back more than the price lost.
          Averaging these six numbers into a single "sustained elasticity" of{' '}
          {el.truth.sustained_region.toFixed(3)} is exactly the kind of aggregation that
          makes a marketplace metric look well-behaved when it is not — which is why the
          per-zone values are printed rather than buried.
        </div>
      </Card>

      <h2>Heterogeneity: one number is not enough either</h2>
      <div className="grid grid-2">
        <Card
          title="Segment-level estimates against segment-level truth"
          sub="Instrumented separately in each zone × peak/off-peak cell using the randomised price perturbation. Perfect recovery would put every point on the diagonal."
        >
          <ResponsiveContainer width="100%" height={280}>
            <ScatterChart margin={{ top: 12, right: 16, left: -8, bottom: 12 }}>
              <CartesianGrid {...GRID_PROPS} vertical />
              <XAxis
                type="number" dataKey="truth" name="True elasticity"
                domain={[0.8, 1.75]} tick={{ fontSize: 10.5 }} tickLine={false}
                axisLine={{ stroke: 'var(--axis)' }}
                label={{ value: 'true elasticity', position: 'insideBottom',
                  offset: -4, fontSize: 10.5, fill: 'var(--muted)' }}
              />
              <YAxis
                type="number" dataKey="estimate" name="Estimated"
                domain={[0.8, 1.75]} tick={{ fontSize: 10.5 }} tickLine={false}
                axisLine={false} width={46}
                label={{ value: 'estimated', angle: -90, position: 'insideLeft',
                  offset: 16, fontSize: 10.5, fill: 'var(--muted)' }}
              />
              <ZAxis range={[70, 70]} />
              <Tooltip
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const d = payload[0].payload;
                  return (
                    <div className="tooltip">
                      <div className="tooltip-label">{d.region} · {d.segment}</div>
                      <div className="tooltip-row">
                        <span style={{ color: 'var(--text-2)' }}>true</span>
                        <span>{d.truth.toFixed(3)}</span>
                      </div>
                      <div className="tooltip-row">
                        <span style={{ color: 'var(--text-2)' }}>estimate</span>
                        <span>{d.estimate.toFixed(3)} ± {(1.96 * d.se).toFixed(3)}</span>
                      </div>
                      <div className="tooltip-row">
                        <span style={{ color: 'var(--text-2)' }}>n</span>
                        <span>{fmtNum(d.n)}</span>
                      </div>
                    </div>
                  );
                }}
              />
              <ReferenceLine
                segment={[{ x: 0.8, y: 0.8 }, { x: 1.75, y: 1.75 }]}
                stroke="var(--axis)" strokeDasharray="4 3"
              />
              <ReferenceLine
                y={hs.pooled_estimate} stroke={S[1]} strokeDasharray="3 3"
                label={{ value: 'single pooled estimate', fontSize: 10,
                  fill: S[1], position: 'insideTopLeft' }}
              />
              <Scatter isAnimationActive={false} data={het.filter((r) => r.segment === 'peak')} name="Peak"
                fill={S[0]} />
              <Scatter isAnimationActive={false} data={het.filter((r) => r.segment === 'off-peak')} name="Off-peak"
                fill={S[2]} />
            </ScatterChart>
          </ResponsiveContainer>
          <Legend
            items={[
              { label: 'Peak (weekday commute)', color: S[0] },
              { label: 'Off-peak', color: S[2] },
            ]}
          />
          <div className="card-foot">
            Correlation with truth <strong>{hs.corr_with_truth.toFixed(3)}</strong>.
            Mean absolute error <strong>{hs.mae_segment.toFixed(3)}</strong> per segment,
            against <strong>{hs.mae_pooled.toFixed(3)}</strong> if a single pooled number
            is applied everywhere — a {hs.improvement_pct.toFixed(0)}% reduction. The true
            spread across segments is {hs.spread_true.toFixed(2)}; a pooled estimate
            throws all of it away.
          </div>
        </Card>

        <Card
          title="Segment detail"
          sub="Sorted by true elasticity. Commute trips in dense zones are the least price-sensitive; discretionary off-peak trips in outlying zones the most."
        >
          <Table
            columns={[
              { key: 'region', label: 'Zone' },
              { key: 'segment', label: 'Segment',
                render: (r) => (
                  <span className="pill" style={{
                    borderColor: r.segment === 'peak' ? S[0] : S[2],
                    color: r.segment === 'peak' ? S[0] : S[2],
                  }}>{r.segment}</span>
                ) },
              { key: 'truth', label: 'True', num: true, render: (r) => r.truth.toFixed(3) },
              { key: 'estimate', label: 'Estimated', num: true,
                render: (r) => (
                  <span className="cell-strong">{r.estimate.toFixed(3)}</span>
                ) },
              { key: 'se', label: '± 95%', num: true,
                render: (r) => (1.96 * r.se).toFixed(3) },
              { key: 'n', label: 'n', num: true, render: (r) => fmtNum(r.n) },
            ]}
            rows={hetRows}
          />
        </Card>
      </div>

      <h2>What a better estimate is worth</h2>
      <Card
        title="Feeding each estimate back into the pricing engine"
        sub="120 days, PTv2 with a 4.5-minute target, identical demand. The only thing that changes is what the controller believes the elasticity to be. Control error is the RMSE of realised wait against the target in busy hours — the controller's own job."
      >
        <Table
          highlight={(r) => r.belief.includes('per region')}
          columns={[
            { key: 'belief', label: 'What the engine believes',
              render: (r, i) => (
                <span className="cell-strong">
                  <span className="swatch" style={{ background: S[i] }} />
                  {r.belief}
                </span>
              ) },
            { key: 'rides_vs_default', label: 'Rides', num: true,
              render: (r) => (
                <span className={r.rides_vs_default >= 0 ? 'up' : 'down'}>
                  {r.rides_vs_default >= 0 ? '+' : ''}{(r.rides_vs_default * 100).toFixed(2)}%
                </span>
              ) },
            { key: 'gb_vs_default', label: 'Bookings', num: true,
              render: (r) => (
                <span className={r.gb_vs_default >= 0 ? 'up' : 'down'}>
                  {r.gb_vs_default >= 0 ? '+' : ''}{(r.gb_vs_default * 100).toFixed(2)}%
                </span>
              ) },
            { key: 'cs_vs_default', label: 'Rider surplus', num: true,
              render: (r) => (
                <span className={r.cs_vs_default >= 0 ? 'up' : 'down'}>
                  {r.cs_vs_default >= 0 ? '+' : ''}{(r.cs_vs_default * 100).toFixed(2)}%
                </span>
              ) },
            { key: 'eta_target_rmse', label: 'Control error', num: true,
              render: (r) => r.eta_target_rmse.toFixed(3) },
            { key: 'control_error_vs_default', label: 'vs. default', num: true,
              render: (r) => (
                <span className={r.control_error_vs_default <= 0 ? 'up' : 'down'}>
                  {r.control_error_vs_default >= 0 ? '+' : ''}
                  {(r.control_error_vs_default * 100).toFixed(1)}%
                </span>
              ) },
            { key: 'avg_multiplier', label: 'Avg mult', num: true,
              render: (r) => `${r.avg_multiplier.toFixed(3)}×` },
          ]}
          rows={pv}
        />
        <div className="card-foot">
          Acting on the naive OLS estimate is <em>worse than the engine's untuned
          default</em>: {(pv[1].gb_vs_default * 100).toFixed(1)}% bookings,{' '}
          {(pv[1].cs_vs_default * 100).toFixed(1)}% rider surplus, and{' '}
          {(pv[1].control_error_vs_default * 100).toFixed(0)}% more control error. The
          segment-level experimental estimates deliver{' '}
          +{(bestBelief.gb_vs_default * 100).toFixed(2)}% bookings and{' '}
          +{(bestBelief.cs_vs_default * 100).toFixed(2)}% rider surplus — the same
          low-single-digit territory as feeding the engine its true parameters, and in
          this particular run slightly ahead of it. Do not read anything into that
          ordering: each row is a single deterministic simulation, not a replicated
          experiment, so a gap of a few tenths of a percent between the last two rows is
          noise. The finding that survives is the sign and the magnitude — a
          well-identified elasticity is worth about a percent, a badly identified one
          costs about three. That is the right order: Lyft's own published
          incentive-optimisation work reports +0.5% incremental bookings for a lever of
          comparable scope.
        </div>
      </Card>

      <Callout neutral>
        <strong>Limitations.</strong> The randomised arm perturbs prices by a log-normal
        shock with σ = {el.meta.jitter_sd} — a real platform would need to justify that
        rider-experience cost, and would more likely lean on the surge-rounding
        discontinuity, which is exactly why the fuzzy RD arm is included (it lands{' '}
        {rd.bias_pct.toFixed(1)}% off with an interval that does cover the truth, at{' '}
        {fmtNum(rd.n_in_band)} observations inside the bandwidth — and note that its
        running variable has to be centred on the rounding BOUNDARY, not on the displayed
        surge level; centre it wrongly and both sides of the "discontinuity" face the
        identical price, which identifies nothing while still returning a plausible
        number). All of this is
        conditional on the simulator's functional form being right; the defensible claim
        is about the <em>relative ordering</em> of estimators under a known confounding
        structure, not about the numeric value of any elasticity in the real world.
      </Callout>
    </>
  );
}
