import React from 'react';
import {
  ResponsiveContainer, ComposedChart, Line, Area, XAxis, YAxis,
  CartesianGrid, Tooltip,
} from 'recharts';
import { Card, Tiles, Tile, Callout, Table, Legend, ChartTooltip } from '../components/ui';
import { SERIES_LIGHT, SERIES_DARK, GRID_PROPS, fmtNum, fmtPct } from '../theme';
import pricing from '../data/pricing.json';
import forecast from '../data/forecast.json';
import elasticity from '../data/elasticity.json';
import experiment from '../data/experiment.json';
import dispatch from '../data/dispatch.json';

const CHAPTERS = [
  {
    id: 'pricing',
    n: '01',
    title: 'Surge pricing engine',
    q: 'What should the price be right now?',
    a:
      'Four generations of PrimeTime rebuilt from Lyft\'s published equations and run ' +
      'head-to-head against a grid-searched optimal static price — plus a reproduction ' +
      'of the wild-goose-chase result that makes surge necessary in the first place.',
  },
  {
    id: 'forecast',
    n: '02',
    title: 'Demand forecasting',
    q: 'How many requests are coming, and how sure are we?',
    a:
      'Nine models, four rolling-origin folds, six horizons. MASE against a ' +
      'seasonal-naive baseline, plus quantile heads that are conformalised so the ' +
      '80% interval actually covers 80%.',
  },
  {
    id: 'causal',
    n: '03',
    title: 'Price elasticity',
    q: 'How much does demand actually respond to price?',
    a:
      'Eight estimators scored against a known ground truth — naive OLS, fixed effects, ' +
      'double ML, a supply-shock IV with and without its leaking channel blocked, a ' +
      'fuzzy RD on surge rounding, and a randomised price experiment. Then the finding ' +
      'that there is no single elasticity at all.',
  },
  {
    id: 'experiments',
    n: '04',
    title: 'Experiment design',
    q: 'How do we measure a pricing change without fooling ourselves?',
    a:
      'A real pricing decision measured eleven ways, each over 60 randomisation draws. ' +
      'Rider-level randomisation gets the magnitude wrong by more than 2×; a naive geo ' +
      'split gets the sign wrong about half the time; switchbacks work, and CUPED cuts ' +
      'their variance by more than 90%.',
  },
  {
    id: 'dispatch',
    n: '05',
    title: 'Dispatch & matching',
    q: 'Which driver should take this ride?',
    a:
      'A discrete-event city with individual riders and drivers, all three policies ' +
      'facing the identical realised demand stream. Greedy nearest vs. bipartite ' +
      'matching vs. an online temporal-difference value function.',
  },
];

export default function Overview({ onNavigate, dark }) {
  const S = dark ? SERIES_DARK : SERIES_LIGHT;
  const best = pricing.summary.find((r) => r.policy.startsWith('PTv1'));
  const staticBest = pricing.summary.find((r) => r.policy.startsWith('Best static'));
  const gbm = forecast.headline[0];
  const snaive = forecast.headline.find((r) => r.model.startsWith('Seasonal naive'));
  const gold = elasticity.estimators.find((e) => e.family === 'experimental');
  const naive = elasticity.estimators[0];
  const userSplit = experiment.designs[0];
  const sb = experiment.designs.find((d) => d.design === 'Switchback, 1h blocks');
  const val = dispatch.policies.find((p) => p.policy === 'value');
  const hung = dispatch.policies.find((p) => p.policy === 'hungarian');

  const wgcPeak = pricing.wgc_peak;
  const wgcFlat = pricing.wgc_curve.find((r) => Math.abs(r.multiplier - 1) < 1e-9);

  const profile = pricing.hourly_profile.map((r) => ({
    ...r,
    hour: `${String(r.hod).padStart(2, '0')}:00`,
  }));

  return (
    <>
      <div className="eyebrow">Data science portfolio · marketplace &amp; pricing</div>
      <h1>A ride-hail marketplace, rebuilt from the published record</h1>
      <p className="lede">
        Six city zones, 150 simulated days, 21,600 region-hours of riders, drivers,
        wait times and prices — built on the equations Lyft has actually published,
        calibrated to elasticities from peer-reviewed studies of Lyft and Uber data,
        and then used as a test bed where the right answer is known.
      </p>
      <p>
        Everything on the following pages is computed. The simulator has ground-truth
        parameters, so a forecasting model can be scored on error, a causal estimator
        can be scored on <em>bias</em>, and an experiment design can be scored on
        whether it recovers an effect we can independently calculate. Where a number
        comes from the literature instead of from this code, it is linked to the
        primary source it was read from.
      </p>

      <h2>What the benchmarks found</h2>
      <Tiles cols={4}>
        <Tile
          label="Dynamic vs. best static price"
          value={`+${((best.rides / staticBest.rides - 1) * 100).toFixed(0)}%`}
          note={`rides, at +${((best.gross_bookings / staticBest.gross_bookings - 1) * 100).toFixed(1)}% bookings`}
          tone="var(--good)"
        />
        <Tile
          label="Forecast error vs. seasonal naive"
          value={`−${((1 - gbm.mase / snaive.mase) * 100).toFixed(0)}%`}
          note={`MASE ${gbm.mase.toFixed(3)} · ${gbm.model}`}
          tone="var(--good)"
        />
        <Tile
          label="Naive elasticity estimate error"
          value={`+${naive.bias_pct.toFixed(0)}%`}
          note={`vs. +${gold.bias_pct.toFixed(1)}% from a randomised price experiment`}
          tone="var(--bad)"
        />
        <Tile
          label="Rider-level A/B error"
          value={`${(userSplit.mean_estimate / experiment.truth.rides).toFixed(1)}×`}
          note={`overstates a −${(-experiment.truth.rides * 100).toFixed(1)}% effect as −${(-userSplit.mean_estimate * 100).toFixed(1)}%`}
          tone="var(--bad)"
        />
      </Tiles>

      <Callout>
        <strong>The through-line.</strong> Four of the five sections end at the same
        place: in a marketplace, the thing you measure is not the thing you changed.
        Prices move wait times, wait times move demand, demand moves driver earnings,
        and driver earnings move supply — so a price experiment, a demand forecast and
        an A/B test each measure a different slice of one feedback loop. Most of the
        engineering here is about being explicit about which slice.
      </Callout>

      <h2>The market being simulated</h2>
      <div className="grid grid-2">
        <Card
          title="A day in the simulated city"
          sub="Two panels sharing one hour-of-day axis: what arrives, and what riders wait. Separate panels rather than two y-scales on one chart, because requests and minutes are not comparable quantities."
        >
          <div style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 2 }}>
            Requests per hour, per region
          </div>
          <ResponsiveContainer width="100%" height={112}>
            <ComposedChart data={profile} margin={{ top: 4, right: 8, left: -14, bottom: 0 }}>
              <CartesianGrid {...GRID_PROPS} />
              <XAxis dataKey="hour" tick={false} axisLine={{ stroke: 'var(--axis)' }}
                tickLine={false} height={4} />
              <YAxis tick={{ fontSize: 10 }} axisLine={false} tickLine={false} width={46} />
              <Tooltip content={<ChartTooltip valueFormatter={(v) => fmtNum(v, 0)} />} />
              <Area
                isAnimationActive={false} type="monotone" dataKey="demand"
                name="Requests / hour" stroke={S[0]} fill={S[0]} fillOpacity={0.16}
                strokeWidth={2}
              />
            </ComposedChart>
          </ResponsiveContainer>

          <div style={{ fontSize: 11, color: 'var(--muted)', margin: '10px 0 2px' }}>
            Rider wait time, minutes
          </div>
          <Legend
            items={[
              { label: 'No surge', color: S[1] },
              { label: 'PTv2 surge', color: S[2] },
            ]}
          />
          <ResponsiveContainer width="100%" height={132}>
            <ComposedChart data={profile} margin={{ top: 4, right: 8, left: -14, bottom: 0 }}>
              <CartesianGrid {...GRID_PROPS} />
              <XAxis
                dataKey="hour" tick={{ fontSize: 10 }} interval={2}
                axisLine={{ stroke: 'var(--axis)' }} tickLine={false}
              />
              <YAxis tick={{ fontSize: 10 }} axisLine={false} tickLine={false} width={46} />
              <Tooltip content={<ChartTooltip valueFormatter={(v) => `${v.toFixed(1)} min`} />} />
              <Line
                isAnimationActive={false} type="monotone" dataKey="flat_eta"
                name="No surge" stroke={S[1]} strokeWidth={2} dot={false}
              />
              <Line
                isAnimationActive={false} type="monotone" dataKey="ptv2_eta"
                name="PTv2 surge" stroke={S[2]} strokeWidth={2} dot={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
          <div className="card-foot">
            Demand swings about{' '}
            {(Math.max(...profile.map((r) => r.demand))
              / Math.min(...profile.map((r) => r.demand))).toFixed(1)}-fold across the
            day, and without surge the average wait swings with it — from{' '}
            {Math.min(...profile.map((r) => r.flat_eta)).toFixed(1)} minutes overnight to{' '}
            {Math.max(...profile.map((r) => r.flat_eta)).toFixed(1)} in the morning peak,
            with the worst individual zone-hours pinned at the 30-minute ceiling. PTv2
            holds it nearly flat by letting price absorb the load instead of the queue.
          </div>
        </Card>

        <Card
          title="Six zones, deliberately unalike"
          sub="Wait time without surge, and the surge PTv2 chooses. Area drives how expensive coverage is; demand drives how much it is worth."
        >
          <Table
            columns={[
              { key: 'region', label: 'Zone' },
              { key: 'demand_per_hr', label: 'Req/hr', num: true,
                render: (r) => fmtNum(r.demand_per_hr, 0) },
              { key: 'flat_eta', label: 'Wait, flat', num: true,
                render: (r) => `${r.flat_eta.toFixed(1)}m` },
              { key: 'ptv2_eta', label: 'Wait, PTv2', num: true,
                render: (r) => `${r.ptv2_eta.toFixed(1)}m` },
              { key: 'avg_multiplier', label: 'Avg mult', num: true,
                render: (r) => `${r.avg_multiplier.toFixed(2)}×` },
              { key: 'p95_multiplier', label: 'P95 mult', num: true,
                render: (r) => `${r.p95_multiplier.toFixed(2)}×` },
              { key: 'rides_lift', label: 'Rides Δ', num: true,
                render: (r) => (
                  <span className={r.rides_lift >= 0 ? 'up' : 'down'}>
                    {r.rides_lift >= 0 ? '+' : ''}{(r.rides_lift * 100).toFixed(1)}%
                  </span>
                ) },
            ]}
            rows={pricing.region_table}
          />
          <div className="card-foot">
            Suburb North is 26 km² with the thinnest driver pool, so it surges most and
            still runs the longest waits — coverage cost scales with √(area / drivers).
            The Airport has scheduled flight banks; the Waterfront and University zones
            are nightlife-weighted.
          </div>
        </Card>
      </div>

      <h2>The five studies</h2>
      <div className="grid grid-2">
        {CHAPTERS.map((c) => (
          <Card key={c.id}>
            <div style={{ display: 'flex', gap: 14, alignItems: 'baseline' }}>
              <span
                className="mono"
                style={{ color: 'var(--accent)', fontWeight: 700, fontSize: 13 }}
              >
                {c.n}
              </span>
              <div>
                <h3 style={{ marginBottom: 4 }}>{c.title}</h3>
                <div style={{ fontSize: 12.5, color: 'var(--text-1)', marginBottom: 6 }}>
                  {c.q}
                </div>
                <div style={{ fontSize: 12.5, color: 'var(--text-2)' }}>{c.a}</div>
                <button
                  className="theme-toggle"
                  style={{ marginTop: 10 }}
                  onClick={() => onNavigate(c.id)}
                >
                  Open →
                </button>
              </div>
            </div>
          </Card>
        ))}
        <Card>
          <div style={{ display: 'flex', gap: 14, alignItems: 'baseline' }}>
            <span
              className="mono"
              style={{ color: 'var(--accent)', fontWeight: 700, fontSize: 13 }}
            >
              06
            </span>
            <div>
              <h3 style={{ marginBottom: 4 }}>Literature review</h3>
              <div style={{ fontSize: 12.5, color: 'var(--text-1)', marginBottom: 6 }}>
                What is already known, and who established it?
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--text-2)' }}>
                Thirty-odd primary sources — Lyft Engineering, Lyft-authored papers,
                and the surge-pricing and experimentation literature — each with the
                verified numbers read off it, plus an explicit list of widely repeated
                figures that could <em>not</em> be verified.
              </div>
              <button
                className="theme-toggle"
                style={{ marginTop: 10 }}
                onClick={() => onNavigate('literature')}
              >
                Open →
              </button>
            </div>
          </div>
        </Card>
      </div>

      <h2>Headline results, all in one place</h2>
      <Card sub="Each row links to the section that produced it. Percentages are computed from the simulation outputs shipped with this dashboard.">
        <Table
          columns={[
            { key: 'q', label: 'Question' },
            { key: 'r', label: 'Result' },
            { key: 'w', label: 'Why it matters' },
          ]}
          rows={[
            {
              q: 'Is surge worth building over a well-chosen flat price?',
              r: `Yes on every axis: +${((best.rides / staticBest.rides - 1) * 100).toFixed(0)}% rides, +${((best.gross_bookings / staticBest.gross_bookings - 1) * 100).toFixed(1)}% bookings and +${((best.rider_surplus / staticBest.rider_surplus - 1) * 100).toFixed(0)}% rider surplus vs. the revenue-optimal constant price`,
              w: 'The static-equals-dynamic result assumes a stationary market. This one swings six-fold a day, which is exactly where reacting to a forecast pays.',
            },
            {
              q: 'Can under-pricing reduce the number of trips?',
              r: `Yes — in a stressed market, moving from 1.00× to ${wgcPeak.multiplier.toFixed(2)}× raised completed trips from ${wgcFlat.rides_per_hr.toFixed(0)} to ${wgcPeak.rides_per_hr.toFixed(0)} per hour (+${((wgcPeak.rides_per_hr / wgcFlat.rides_per_hr - 1) * 100).toFixed(0)}%)`,
              w: 'The wild goose chase. Cheap rides that nobody can be matched to are not rides.',
            },
            {
              q: 'How well can demand be forecast an hour ahead?',
              r: `MASE ${gbm.mase.toFixed(3)} (${((1 - gbm.mase / snaive.mase) * 100).toFixed(0)}% better than seasonal naive), WAPE ${fmtPct(gbm.wape, 1)}`,
              w: 'Sets the ceiling on how well any surge controller can pre-position price and supply.',
            },
            {
              q: 'Does flexible ML fix a confounded elasticity?',
              r: `Not reliably — the textbook supply-shifter IV lands ${elasticity.estimators.find((e) => e.method.includes('no wait control')).bias_pct.toFixed(0)}% off, while double ML happens to land ${elasticity.estimators.find((e) => e.method.startsWith('Double ML')).bias_pct.toFixed(1)}% off by accidentally exploiting the engine's own forecast noise`,
              w: 'Orthogonalisation removes regularisation bias, never omitted-variable bias. Getting close by luck is not identification.',
            },
            {
              q: 'Which experiment design measures a pricing change correctly?',
              r: `Switchback, 1h blocks: bias ${(sb.bias * 100).toFixed(2)} pp on a ${(experiment.truth.rides * 100).toFixed(2)}% effect, 95% CI coverage ${fmtPct(sb.coverage_95, 0)}`,
              w: 'Rider-level and geo splits both fail; the randomisation unit has to be time.',
            },
            {
              q: 'Does a learned value function beat ETA-greedy dispatch?',
              r: `Modestly: ${((val.matched / hung.matched - 1) * 100).toFixed(1)}% more rides matched and ${((val.abandon_rate / hung.abandon_rate - 1) * 100).toFixed(1)}% unavailability vs. bipartite matching on wait time alone — an order of magnitude less than Lyft reports in production`,
              w: 'Same mechanism, far less headroom: six coarse zones and no repositioning lever. Worth knowing before building it.',
            },
          ]}
        />
      </Card>

      <Callout neutral>
        <strong>On synthetic data.</strong> Nothing here uses proprietary data, and
        none of it should be read as a claim about Lyft's actual marketplace. The
        value of a simulator is the opposite one: it is the only setting in which a
        causal estimator can be graded, because it is the only setting where the
        answer is known in advance. Every structural choice — the conversion curve,
        the wait-time law, the elasticity range, the labour-supply elasticity — is
        taken from a published source and cited in the methods section.
      </Callout>
    </>
  );
}
