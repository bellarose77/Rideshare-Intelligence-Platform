import React from 'react';
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  Cell, LabelList,
} from 'recharts';
import { Card, Tiles, Tile, Callout, Table, ChartTooltip } from '../components/ui';
import { SERIES_LIGHT, SERIES_DARK, STATUS, GRID_PROPS, fmtPct } from '../theme';
import pricing from '../data/pricing.json';
import forecast from '../data/forecast.json';
import elasticity from '../data/elasticity.json';
import experiment from '../data/experiment.json';
import dispatch from '../data/dispatch.json';

export default function Summary({ onNavigate, dark }) {
  const S = dark ? SERIES_DARK : SERIES_LIGHT;

  // ---------------------------------------------------------------- data
  const ptv1 = pricing.summary.find((r) => r.policy.startsWith('PTv1'));
  const stat = pricing.summary.find((r) => r.policy.startsWith('Best static'));

  const fBest = forecast.headline[0];
  const fNaive = forecast.headline.find((r) => r.model.startsWith('Seasonal naive'));

  const eGold = elasticity.estimators.find((e) => e.family === 'experimental');
  const eNaive = elasticity.estimators[0];
  const eSupply = elasticity.estimators.find((e) => e.method.includes('no wait control'));

  const xTruth = experiment.truth.rides;
  const xUser = experiment.designs[0];
  const xBest = experiment.designs.find((d) => d.design.includes('CUPED'));

  const dGreedy = dispatch.policies.find((p) => p.policy === 'greedy');
  const dHung = dispatch.policies.find((p) => p.policy === 'hungarian');
  const dVal = dispatch.policies.find((p) => p.policy === 'value');

  // ------------------------------------------- "cost of the obvious choice"
  const cost = [
    {
      id: 'pricing',
      label: 'One well-chosen flat price',
      metric: 'rides forgone vs. dynamic pricing',
      value: 100 * (1 - stat.rides / ptv1.rides),
    },
    {
      id: 'forecast',
      label: 'Repeat last week (seasonal naive)',
      metric: 'more forecast error than a tuned GBM',
      value: 100 * (fNaive.mase / fBest.mase - 1),
    },
    {
      id: 'causal',
      label: 'Regress rides on price (naive OLS)',
      metric: 'elasticity overstated — prices set too timidly',
      value: Math.abs(eNaive.bias_pct),
    },
    {
      id: 'experiments',
      label: 'A/B test riders 50/50',
      metric: 'treatment effect overstated',
      value: 100 * Math.abs(xUser.mean_estimate / xTruth - 1),
    },
    {
      id: 'dispatch',
      label: 'Send the nearest free driver',
      metric: 'fewer riders matched than the best batch policy',
      value: 100 * (1 - dGreedy.matched / dVal.matched),
    },
  ].sort((a, b) => b.value - a.value);

  // ------------------------------------------------ "how wrong" ladders
  const elasticityLadder = elasticity.estimators
    .map((e) => ({
      name: e.method
        .replace(' (cross-fitted LightGBM)', '')
        .replace(' (2SLS)', '')
        .replace('2SLS - ', '')
        .replace(' - ', ' — '),
      err: Math.abs(e.bias_pct),
      family: e.family,
      covers: e.covers_truth,
    }))
    .sort((a, b) => a.err - b.err);

  const designLadder = experiment.designs
    .map((d) => ({
      name: d.design
        .replace('Rider-level split (50/50 within each region-hour)', 'Rider-level split')
        .replace('Geo split (3 of 6 regions treated, naive means)', 'Geo split, naive')
        .replace('Geo split + pre-period normalisation', 'Geo split, normalised')
        .replace('Switchback, ', 'Switchback ')
        .replace(' blocks', ''),
      err: Math.abs(d.bias_pct_of_truth),
      coverage: d.coverage_95,
    }))
    .sort((a, b) => a.err - b.err);

  const familyColour = (f) =>
    f === 'experimental' ? S[2] : f === 'quasi-experimental' ? S[0] : S[1];

  // -------------------------------------------------------------- verdicts
  const verdicts = [
    {
      id: 'pricing',
      n: '02',
      area: 'Surge pricing',
      instead: 'PrimeTime-style controller that inverts a conversion curve',
      of: 'a single optimised flat fare',
      gain: `+${(100 * (ptv1.rides / stat.rides - 1)).toFixed(0)}% rides, +${(100 * (ptv1.gross_bookings / stat.gross_bookings - 1)).toFixed(1)}% bookings`,
      conf: 'High',
      why: '150 days, one shared demand path across all six arms, six-fold intraday demand swing',
    },
    {
      id: 'forecast',
      n: '03',
      area: 'Demand forecasting',
      instead: 'LightGBM with a Poisson objective on lag + calendar + weather features',
      of: 'a seasonal-naive baseline',
      gain: `${(100 * (1 - fBest.mase / fNaive.mase)).toFixed(0)}% lower error (MASE ${fBest.mase.toFixed(3)})`,
      conf: 'High',
      why: '4 rolling-origin folds, 6 horizons, ordering matches the M5 competition result',
    },
    {
      id: 'causal',
      n: '04',
      area: 'Price elasticity',
      instead: 'a randomised price perturbation, estimated per zone × peak',
      of: 'regression on observational surge data',
      gain: `bias ${eNaive.bias_pct.toFixed(1)}% → ${eGold.bias_pct.toFixed(1)}%; +${(100 * elasticity.policy_value.find((r) => r.belief.includes('per region')).gb_vs_default).toFixed(1)}% bookings when fed back to the engine`,
      conf: 'High on the ordering, Medium on the magnitude',
      why: 'graded against a known parameter; the policy replay is a single run per belief',
    },
    {
      id: 'experiments',
      n: '05',
      area: 'Experiment design',
      instead: 'a switchback on short or day-aligned blocks, analysed at the block level, with CUPED',
      of: 'a rider-level A/B test',
      gain: `bias ${(100 * xUser.bias).toFixed(2)}pp → ${(100 * xBest.bias).toFixed(2)}pp; 95% CI coverage ${fmtPct(xUser.coverage_95, 0)} → ${fmtPct(xBest.coverage_95, 0)}`,
      conf: 'High',
      why: '60 randomisation draws per design against an independently computed ground truth',
    },
    {
      id: 'dispatch',
      n: '06',
      area: 'Dispatch',
      instead: 'batch bipartite matching; a learned value function on top',
      of: 'first-come-first-served nearest driver',
      gain: `+${(100 * (dHung.matched / dGreedy.matched - 1)).toFixed(1)}% rides from batching, +${(100 * (dVal.matched / dHung.matched - 1)).toFixed(1)}% more from the value function`,
      conf: 'High on batching, Low on the value function',
      why: 'value-function edge is a fraction of a percent and this city has only six coarse zones',
    },
  ];

  return (
    <>
      <div className="eyebrow">00 · Executive summary</div>
      <h1>The 60-second version</h1>
      <p className="lede">
        I rebuilt a ride-hail marketplace from published rideshare-industry equations,
        so that the true answer is known by construction, and then asked five questions
        a pricing
        team actually has to answer. In every one, the obvious approach is not just
        imprecise — it is <em>wrong in a specific, measurable direction</em>, and the
        simulator says by how much.
      </p>

      <Tiles cols={5}>
        <Tile
          label="Dynamic pricing vs. best flat fare"
          value={`+${(100 * (ptv1.rides / stat.rides - 1)).toFixed(0)}%`}
          note="rides, at higher bookings too"
          tone="var(--good)"
        />
        <Tile
          label="Forecast error vs. seasonal naive"
          value={`−${(100 * (1 - fBest.mase / fNaive.mase)).toFixed(0)}%`}
          note={`MASE ${fBest.mase.toFixed(3)}`}
          tone="var(--good)"
        />
        <Tile
          label="Naive elasticity, error"
          value={`+${eNaive.bias_pct.toFixed(0)}%`}
          note={`experiment: ${eGold.bias_pct >= 0 ? '+' : ''}${eGold.bias_pct.toFixed(1)}%`}
          tone="var(--bad)"
        />
        <Tile
          label="Rider-level A/B, error"
          value={`${(xUser.mean_estimate / xTruth).toFixed(1)}×`}
          note={`says ${(100 * xUser.mean_estimate).toFixed(1)}%, truth ${(100 * xTruth).toFixed(2)}%`}
          tone="var(--bad)"
        />
        <Tile
          label="Batch matching vs. greedy"
          value={`+${(100 * (dHung.matched / dGreedy.matched - 1)).toFixed(1)}%`}
          note="rides served, same fleet"
          tone="var(--good)"
        />
      </Tiles>

      <Callout>
        <strong>The one idea underneath all five.</strong> In a marketplace the thing you
        measure is not the thing you changed. Price moves wait time, wait time moves
        demand, demand moves driver earnings, and driver earnings move supply. Every
        naive method below fails in the same way: it attributes the whole loop to the one
        arrow it can see.
      </Callout>

      <h2>What the obvious approach costs</h2>
      <Card
        title="Each bar is the penalty for taking the default route, on that study's own metric"
        sub="One quantity — how far the default lands from the better option — so one colour. Units differ by row and are spelled out underneath; this is a ranking of how much is at stake, not a single common measure. All five come from the simulation outputs shipped with this dashboard."
      >
        <ResponsiveContainer width="100%" height={250}>
          <BarChart
            data={cost} layout="vertical"
            margin={{ top: 8, right: 92, left: 178, bottom: 8 }}
          >
            <CartesianGrid {...GRID_PROPS} horizontal={false} vertical />
            <XAxis
              type="number" tick={{ fontSize: 10.5 }} tickLine={false}
              axisLine={{ stroke: 'var(--axis)' }}
              tickFormatter={(v) => `${v}%`}
            />
            <YAxis
              type="category" dataKey="label" width={176}
              tick={{ fontSize: 10.5 }} tickLine={false} axisLine={false}
            />
            <Tooltip
              content={
                <ChartTooltip
                  valueFormatter={(v, p) => `${v.toFixed(1)}% ${p.payload.metric}`}
                />
              }
            />
            <Bar
              isAnimationActive={false} dataKey="value" name="Penalty"
              barSize={20} radius={[0, 4, 4, 0]} fill={S[0]}
            >
              <LabelList
                dataKey="value" position="right" fontSize={11}
                fill="var(--text-1)" fontWeight={600}
                formatter={(v) => `${v.toFixed(0)}%`}
              />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
        <div className="tbl-wrap" style={{ marginTop: 6 }}>
          <table>
            <tbody>
              {cost.map((c) => (
                <tr key={c.id}>
                  <td className="cell-strong" style={{ whiteSpace: 'nowrap' }}>
                    {c.value.toFixed(1)}%
                  </td>
                  <td>{c.metric}</td>
                  <td style={{ textAlign: 'right' }}>
                    <button className="theme-toggle" onClick={() => onNavigate(c.id)}>
                      see the working →
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <h2>Two questions, every method ranked by how wrong it is</h2>
      <p>
        These are the two places where a competent-looking analysis quietly produces a
        confidently wrong number. Both are graded against a ground truth computed from a
        separate counterfactual simulation, so "wrong" here means bias, not noise.
      </p>

      <div className="grid grid-2">
        <Card
          title="“How much does demand respond to price?”"
          sub="Absolute bias against the known structural elasticity, lower is better. Colour marks the identification strategy."
        >
          <div className="legend">
            <span className="legend-item">
              <span className="swatch" style={{ background: S[1] }} />Observational
            </span>
            <span className="legend-item">
              <span className="swatch" style={{ background: S[0] }} />Quasi-experimental
            </span>
            <span className="legend-item">
              <span className="swatch" style={{ background: S[2] }} />Experimental
            </span>
          </div>
          <ResponsiveContainer width="100%" height={266}>
            <BarChart
              data={elasticityLadder} layout="vertical"
              margin={{ top: 4, right: 56, left: 156, bottom: 6 }}
            >
              <CartesianGrid {...GRID_PROPS} horizontal={false} vertical />
              <XAxis
                type="number" tick={{ fontSize: 10.5 }} tickLine={false}
                axisLine={{ stroke: 'var(--axis)' }}
                tickFormatter={(v) => `${v}%`}
              />
              <YAxis
                type="category" dataKey="name" width={154}
                tick={{ fontSize: 10 }} tickLine={false} axisLine={false}
              />
              <Tooltip
                content={<ChartTooltip valueFormatter={(v) => `${v.toFixed(1)}% bias`} />}
              />
              <Bar isAnimationActive={false} dataKey="err" name="Absolute bias"
                barSize={14} radius={[0, 3, 3, 0]}>
                {elasticityLadder.map((r, i) => (
                  <Cell key={i} fill={familyColour(r.family)} />
                ))}
                <LabelList
                  dataKey="err" position="right" fontSize={10.5}
                  fill="var(--text-2)" formatter={(v) => `${v.toFixed(1)}%`}
                />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
          <div className="card-foot">
            The bottom four have confidence intervals that <em>exclude</em> the truth —
            they are precisely wrong. Note where double ML lands: close, but by accident
            rather than by design (the section explains why), which is the difference
            between a number you can defend and one you got away with.
          </div>
        </Card>

        <Card
          title="“Did this pricing change work?”"
          sub="Absolute bias as a percentage of the true treatment effect, over 60 randomisation draws each. Lower is better."
        >
          <div className="legend">
            <span className="legend-item">
              <span className="swatch" style={{ background: STATUS.good }} />
              95% interval covers the truth
            </span>
            <span className="legend-item">
              <span className="swatch" style={{ background: STATUS.critical }} />
              it does not
            </span>
          </div>
          <ResponsiveContainer width="100%" height={266}>
            <BarChart
              data={designLadder} layout="vertical"
              margin={{ top: 4, right: 60, left: 156, bottom: 6 }}
            >
              <CartesianGrid {...GRID_PROPS} horizontal={false} vertical />
              <XAxis
                type="number" tick={{ fontSize: 10.5 }} tickLine={false}
                axisLine={{ stroke: 'var(--axis)' }} scale="sqrt"
                domain={[0, 'dataMax']}
                ticks={[0, 25, 100, 250, 500, 900]}
                tickFormatter={(v) => `${v}%`}
              />
              <YAxis
                type="category" dataKey="name" width={154}
                tick={{ fontSize: 10 }} tickLine={false} axisLine={false}
              />
              <Tooltip
                content={<ChartTooltip valueFormatter={(v) => `${v.toFixed(0)}% of the true effect`} />}
              />
              <Bar isAnimationActive={false} dataKey="err" name="Absolute bias"
                barSize={14} radius={[0, 3, 3, 0]}>
                {designLadder.map((r, i) => (
                  <Cell key={i} fill={r.coverage >= 0.85 ? STATUS.good : STATUS.critical} />
                ))}
                <LabelList
                  dataKey="err" position="right" fontSize={10.5}
                  fill="var(--text-2)" formatter={(v) => `${v.toFixed(0)}%`}
                />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
          <div className="card-foot">
            The x-axis is square-root scaled, because the worst design is{' '}
            {(designLadder[designLadder.length - 1].err / designLadder[0].err).toFixed(0)}×
            worse than the best and a linear axis would collapse everything else into the
            left margin. Colour is a second channel, so the pass/fail read does not
            depend on reading the bar length.
          </div>
        </Card>
      </div>

      <h2>What I would actually do</h2>
      <Card
        title="Five recommendations, each with the evidence behind it"
        sub="“Confidence” is my own read of how far each result would travel outside this simulator — stated rather than implied."
      >
        <Table
          columns={[
            {
              key: 'area',
              label: 'Area',
              render: (r) => (
                <>
                  <span className="mono" style={{ color: 'var(--accent)', fontSize: 11 }}>
                    {r.n}
                  </span>{' '}
                  <span className="cell-strong">{r.area}</span>
                </>
              ),
            },
            {
              key: 'instead',
              label: 'Do this',
              render: (r) => (
                <span style={{ fontSize: 12.5 }}>
                  <span className="cell-strong">{r.instead}</span>
                  <br />
                  <span style={{ color: 'var(--muted)' }}>instead of {r.of}</span>
                </span>
              ),
            },
            {
              key: 'gain',
              label: 'Measured here',
              render: (r) => <span style={{ fontSize: 12.5 }}>{r.gain}</span>,
            },
            {
              key: 'conf',
              label: 'Confidence',
              render: (r) => (
                <span style={{ fontSize: 12.5 }}>
                  <span
                    className="pill"
                    style={
                      r.conf.startsWith('High')
                        ? { borderColor: 'var(--good)', color: 'var(--good)' }
                        : r.conf.startsWith('Low')
                          ? { borderColor: 'var(--bad)', color: 'var(--bad)' }
                          : undefined
                    }
                  >
                    {r.conf}
                  </span>
                  <br />
                  <span style={{ color: 'var(--muted)', fontSize: 11.5 }}>{r.why}</span>
                </span>
              ),
            },
          ]}
          rows={verdicts}
        />
      </Card>

      <div className="grid grid-2">
        <Card title="Three findings I did not expect">
          <ul className="tight">
            <li>
              <strong>Under-pricing destroys trips, it does not just leave money on the
              table.</strong> In a stressed zone, raising the price from 1.00× to{' '}
              {pricing.wgc_peak.multiplier.toFixed(2)}× took completed trips from{' '}
              {pricing.wgc_curve.find((r) => Math.abs(r.multiplier - 1) < 1e-9)
                .rides_per_hr.toFixed(0)}{' '}
              to {pricing.wgc_peak.rides_per_hr.toFixed(0)} per hour. Cheap rides nobody
              can be matched to are not rides.
            </li>
            <li>
              <strong>The textbook instrument is invalid here.</strong> A driver-supply
              shock is the classic way to identify a demand curve, and in a congested
              marketplace it fails — supply also moves conversion directly through wait
              time. It lands {eSupply.bias_pct.toFixed(0)}% high.
            </li>
            <li>
              <strong>There is no single price elasticity.</strong> Four legitimate
              definitions differ by{' '}
              {(elasticity.truth.structural / elasticity.truth.global_equilibrium).toFixed(1)}×.
              Quoting the structural one to a finance team sizing a fare change
              overstates the volume impact by exactly that factor.
            </li>
          </ul>
        </Card>

        <Card title="Three things that did not work">
          <ul className="tight">
            <li>
              <strong>Burn-in periods made the switchback worse</strong> — no bias
              improvement and{' '}
              {Math.abs(
                100 *
                  experiment.designs.find((d) => d.design.includes('burn-in'))
                    .variance_reduction_vs_base,
              ).toFixed(0)}
              % more variance. The theory says they should help; the carryover here
              amplifies rather than attenuates, and the section works through why.
            </li>
            <li>
              <strong>A finer value-function state space made dispatch worse.</strong>{' '}
              Most fine cells never accumulate enough transitions, so their value stays
              at its initialisation and the policy refuses to send drivers there.
            </li>
            <li>
              <strong>The value-function dispatch gain is an order of magnitude below
              a major rideshare platform's published −13% unavailability.</strong> Same
              mechanism, far less headroom — six coarse zones and no repositioning
              lever. Worth knowing before building it.
            </li>
          </ul>
        </Card>
      </div>

      <Callout neutral>
        <strong>What this is and is not.</strong> No proprietary or real rideshare
        company data is used; everything is synthetic, and none of it is a claim about
        any real rideshare platform's actual marketplace. The value of a simulator is
        the opposite one — it is the only
        setting in which a causal estimator can be <em>graded</em>, because it is the
        only setting where the answer is known in advance. Every structural choice is
        taken from a published source and cited in the methods section, and the project
        was put through two adversarial correctness reviews; three real bugs were found
        and fixed, and the corrected numbers are the ones shown here.
      </Callout>
    </>
  );
}
