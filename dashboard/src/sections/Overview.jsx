import React from 'react';
import {
  ResponsiveContainer, ComposedChart, Line, Area, XAxis, YAxis,
  CartesianGrid, Tooltip,
} from 'recharts';
import { Card, Callout, Table, Legend, ChartTooltip, DeepRef } from '../components/ui';
import { SERIES_LIGHT, SERIES_DARK, GRID_PROPS, fmtNum } from '../theme';
import pricing from '../data/pricing.json';

const CHAPTERS = [
  {
    id: 'pricing',
    n: '02',
    title: 'Surge pricing engine',
    q: 'What should the price be right now?',
    a:
      'Four generations of PrimeTime rebuilt from published rideshare-industry ' +
      'equations and run ' +
      'head-to-head against a grid-searched optimal static price — plus a reproduction ' +
      'of the wild-goose-chase result that makes surge necessary in the first place.',
  },
  {
    id: 'forecast',
    n: '03',
    title: 'Demand forecasting',
    q: 'How many requests are coming, and how sure are we?',
    a:
      'Nine models, four rolling-origin folds, six horizons. MASE against a ' +
      'seasonal-naive baseline, plus quantile heads that are conformalised so the ' +
      '80% interval actually covers 80%.',
  },
  {
    id: 'causal',
    n: '04',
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
    n: '05',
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
    n: '06',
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


  const profile = pricing.hourly_profile.map((r) => ({
    ...r,
    hour: `${String(r.hod).padStart(2, '0')}:00`,
  }));

  return (
    <>
      <div className="eyebrow">04 · The simulated market</div>
      <h1>A ride-hail marketplace, rebuilt from the published record</h1>
      <p className="lede">
        Six city zones, 150 simulated days, 21,600 region-hours of riders, drivers,
        wait times and prices — built on published ride-hail marketplace equations,
        calibrated to elasticities from peer-reviewed studies of major rideshare
        platforms' data, and then used as a test bed where the right answer is known.
      </p>

      <DeepRef stage="1 — generate the market" depth="150 simulated days instead of 60" onNavigate={onNavigate} />
      <p>
        This page describes the market itself: what arrives, what riders wait, and how
        the six zones differ. Everything on the following pages is computed from it. The
        simulator has ground-truth parameters, so a forecasting model can be scored on
        error, a causal estimator can be scored on <em>bias</em>, and an experiment
        design can be scored on whether it recovers an effect we can independently
        calculate. Where a number comes from the literature instead of from this code,
        it is linked to the primary source it was read from.
      </p>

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
              07
            </span>
            <div>
              <h3 style={{ marginBottom: 4 }}>Literature review</h3>
              <div style={{ fontSize: 12.5, color: 'var(--text-1)', marginBottom: 6 }}>
                What is already known, and who established it?
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--text-2)' }}>
                Thirty-odd primary sources — rideshare-industry engineering blogs,
                rideshare-industry-authored papers, and the surge-pricing and
                experimentation literature — each with the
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

      <Callout neutral>
        <strong>On synthetic data.</strong> Nothing here uses proprietary data, and
        none of it should be read as a claim about any real rideshare platform's actual
        marketplace. The
        value of a simulator is the opposite one: it is the only setting in which a
        causal estimator can be graded, because it is the only setting where the
        answer is known in advance. Every structural choice — the conversion curve,
        the wait-time law, the elasticity range, the labour-supply elasticity — is
        taken from a published source and cited in the methods section.
      </Callout>
    </>
  );
}
