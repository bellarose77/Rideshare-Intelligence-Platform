import React from 'react';
import { Card, Callout, Table } from '../components/ui';
import pricing from '../data/pricing.json';
import forecast from '../data/forecast.json';
import elasticity from '../data/elasticity.json';
import experiment from '../data/experiment.json';
import dispatch from '../data/dispatch.json';
import { fmtNum } from '../theme';

const PARAMS = [
  {
    p: 'Conversion curve',
    v: 'C(p, w) = α · (p/p₀)^(−β) · exp(−β_w · w)',
    src: 'PTv1 form from rideshare-industry engineering literature (2020); written in log-price so β is a constant elasticity',
  },
  {
    p: 'Price elasticity β (true)',
    v: '0.88–1.42 at peak, ×1.18 off-peak; obs-weighted mean 1.306',
    src: 'Peak values anchored to List, Muir, Pope & Sun (0.9–1.4 for Standard rides on a major ride-hail platform); the off-peak scaling is a modelling choice, on the reasoning that discretionary travel is more price-sensitive',
  },
  {
    p: 'Wait-time law',
    v: 'ETA(a) = √(π / (γ·a)), γ = 0.42 per km²',
    src: 'PTv2 spatial-Poisson result from rideshare-industry engineering literature (2020)',
  },
  {
    p: 'Capacity identity',
    v: 'L = I + (t + T)·Q ⟹ Q = (L − I)/(t + T)',
    src: 'Castillo, Knoepfle & Weyl (EC 2017), the wild-goose-chase model',
  },
  {
    p: 'Driver labour supply elasticity',
    v: '1.20 w.r.t. expected hourly earnings',
    src: 'Angrist, Caldwell & Hall (AEJ:Applied 2021), δ ≈ 1.2 from a randomised lease experiment',
  },
  {
    p: 'Spatial supply response',
    v: 'softmax over zone earnings, κ = 2.2',
    src: 'Motivated by Besbes, Castro & Lobel: the optimal price response to a local shock is global',
  },
  {
    p: 'Average trip length',
    v: '13.5 minutes',
    src: 'Simulator constant; sets the t in the capacity identity',
  },
  {
    p: 'Platform take rate',
    v: '14% of what riders pay',
    src: 'Rideshare-platform disclosure, "Let\'s talk about rideshare pricing" (June 2026): average fee ≈ 14%',
  },
  {
    p: 'Rider surplus',
    v: '∫ demand curve from p to a 6× choke price, minus the model-implied value of waiting',
    src: 'Bounded WTP keeps the integral finite; the resulting surplus-per-dollar-spent lands at 1.1–1.3 across arms, the same order as the $1.60 Cohen et al. estimate for UberX',
  },
];

const FILES = [
  ['analysis/simulator.py', 'The marketplace itself: demand, supply, wait-time law, conversion, the four PrimeTime policies, and the experiment hooks (rider split, geo/time masks, price perturbation, surge rounding).'],
  ['analysis/bench_pricing.py', 'Policy comparison, static-price grid search, the wild-goose-chase curves, the ETA-target frontier, and the price-deviation welfare curve.'],
  ['analysis/bench_forecast.py', 'Feature construction, rolling-origin backtest, nine models across six horizons, quantile heads and split-conformal calibration.'],
  ['analysis/bench_elasticity.py', 'Eight estimators (OLS, FE, DML, supply IV with and without the leaking channel blocked, fuzzy RD, randomised experiment), the four-estimand ladder, segment-level heterogeneity, and the policy-value replay.'],
  ['analysis/bench_experiment.py', 'Ground-truth global treatment effect, eleven designs × 60 randomisation draws with Monte-Carlo standard errors, block-length sweep, carryover profile, burn-in and CUPED.'],
  ['analysis/bench_dispatch.py', 'Discrete-event city, three matching policies, online TD value learning, batch-window and fleet-size sweeps.'],
];

export default function Methods() {
  const scale = [
    ['Pricing benchmark', `${pricing.meta.n_days} days × 24 h × 6 zones = ${fmtNum(pricing.meta.region_hours)} region-hours, 6 policy arms + ${pricing.static_curve.length}-point static grid + ${pricing.deviation_curve.length}-point deviation sweep + ${pricing.eta_frontier.length}-point service frontier`],
    ['Forecasting benchmark', `${forecast.meta.n_days} days, ${forecast.meta.n_folds} rolling-origin folds × ${forecast.meta.test_days}-day test windows, ${forecast.meta.horizons.length} horizons, 9 model families (the random forest at the 1-hour horizon only)`],
    ['Elasticity benchmark', `${fmtNum(elasticity.meta.n_obs)} observational region-hours + ${fmtNum(elasticity.meta.n_exp)} with randomised price perturbation (σ = ${elasticity.meta.jitter_sd}), plus 28 counterfactual runs for the estimand ladder`],
    ['Experiment benchmark', `${experiment.meta.n_days} days × ${experiment.meta.n_draws} randomisation draws × 11 designs, plus 8 full-arm runs for ground truth`],
    ['Dispatch benchmark', `${dispatch.meta.grid}×${dispatch.meta.grid} cells, ${dispatch.meta.n_drivers} drivers, ${dispatch.meta.n_days} days at a ${dispatch.meta.batch_min}-minute batch, ${fmtNum(dispatch.policies[0].requests)} individual requests`],
  ];

  return (
    <>
      <div className="eyebrow">11 · Methods &amp; reproduction</div>
      <h1>How every number here was produced</h1>
      <p className="lede">
        Two simulators and five benchmark scripts, all in Python with numpy, pandas,
        scikit-learn, LightGBM, statsmodels, linearmodels and scipy. Each script writes a JSON file
        that this dashboard reads directly — there is no manual step between the
        computation and the chart, which is the only way a portfolio piece can honestly
        claim its numbers are real.
      </p>

      <Callout>
        <strong>Reproduce it:</strong>{' '}
        <code>cd analysis &amp;&amp; python bench_pricing.py &amp;&amp; python
        bench_forecast.py &amp;&amp; python bench_elasticity.py &amp;&amp; python
        bench_experiment.py &amp;&amp; python bench_dispatch.py</code>, then{' '}
        <code>cd dashboard &amp;&amp; npm install &amp;&amp; npm run dev</code>. Every
        script fixes its seeds, so a clean run on the same library versions reproduces
        the figures on this site. Results are not bit-identical across numpy / pandas /
        LightGBM upgrades — a caveat worth stating rather than papering over. Total
        runtime is about eighteen minutes on a laptop.
      </Callout>

      <h2>Where the structural assumptions come from</h2>
      <Card sub="The simulator is only interesting if its shape is defensible. Each parameter is either taken from a published source or declared as a modelling choice.">
        <Table
          columns={[
            { key: 'p', label: 'Parameter', render: (r) => <span className="cell-strong">{r.p}</span> },
            { key: 'v', label: 'Value / form', render: (r) => <span className="mono" style={{ fontSize: 11.5 }}>{r.v}</span> },
            { key: 'src', label: 'Provenance', render: (r) => <span style={{ fontSize: 12 }}>{r.src}</span> },
          ]}
          rows={PARAMS}
        />
      </Card>

      <h2>Scale of each run</h2>
      <Card>
        <Table
          columns={[
            { key: 0, label: 'Benchmark', render: (r) => <span className="cell-strong">{r[0]}</span> },
            { key: 1, label: 'What was actually simulated', render: (r) => r[1] },
          ]}
          rows={scale}
        />
      </Card>

      <h2>The code</h2>
      <Card>
        <Table
          columns={[
            { key: 0, label: 'File', render: (r) => <code>{r[0]}</code> },
            { key: 1, label: 'What it does', render: (r) => <span style={{ fontSize: 12.5 }}>{r[1]}</span> },
          ]}
          rows={FILES}
        />
      </Card>

      <h2>Design choices worth defending in an interview</h2>
      <Card>
        <ul className="tight">
          <li>
            <strong>The pricing comparison includes an optimised static arm.</strong>{' '}
            Comparing surge against a flat 1.00× price is the comparison that flatters
            surge; comparing it against a grid-searched revenue-optimal constant price is
            the comparison that tests it. That arm exists because Banerjee, Riquelme &amp;
            Johari prove a well-chosen static price is hard to beat in a stationary model.
          </li>
          <li>
            <strong>Forecast models are scored with MASE, not MAPE.</strong> MAPE is
            undefined at zero demand and asymmetric in a way that rewards
            under-forecasting; MASE is scaled by a seasonal-naive baseline, so a value
            above 1.0 is an explicit statement that the model is not worth deploying.
          </li>
          <li>
            <strong>Causal estimators are scored on bias, not on fit.</strong> Every
            estimator in the elasticity section has a small standard error. Four of them
            have confidence intervals that exclude the truth. Standard errors measure
            precision under an assumed identification strategy; they say nothing about
            whether the strategy is right.
          </li>
          <li>
            <strong>Switchbacks are analysed at the randomisation unit.</strong> Analysing
            a 6-hour switchback at the region-hour level would inflate the apparent
            sample size 36-fold (six zones × six hours per block) and produce badly
            anti-conservative inference — DoorDash measured a 0.62 false-positive rate
            from exactly this mistake. The coverage column is the diagnostic that
            catches it.
          </li>
          <li>
            <strong>Negative results are reported.</strong> The burn-in arm did not help
            — it cost 20% in variance. A finer value-function state space made dispatch
            worse. Recency-weighting cut forecast bias at a cost in accuracy. The
            value-function dispatch gain is an order of magnitude below what the
            industry reports. All four are in the dashboard, because a benchmark that only reports
            the wins is not a benchmark.
          </li>
          <li>
            <strong>Findings that survived an adversarial review are the only ones
            here.</strong> An earlier draft had a fuzzy RD centred on the displayed surge
            level rather than the rounding boundary (both sides faced the same price, so
            it identified nothing while returning a plausible number), 2SLS standard
            errors formed from fitted rather than actual regressors (understating them
            about two-fold), and a dispatch comparison in which each policy drew its own
            demand. All three are fixed; the corrected numbers are what is shown.
          </li>
          <li>
            <strong>No chart uses two y-scales.</strong> Where two measures of different
            magnitude belong in one story they are either indexed to a common base or
            split into stacked panels sharing one x-axis. A dual-axis chart can make any
            two series appear to move together, which is why there are none here.
          </li>
          <li>
            <strong>Estimators are graded on a ground truth computed independently.</strong>{' '}
            Every "true value" comes from a separate counterfactual simulation run, never
            from the same fit being evaluated. Where a ground truth is itself noisy — the
            sustained single-region elasticity, for instance — the per-unit values are
            printed rather than only their average.
          </li>
        </ul>
      </Card>

      <h2>What this does not show</h2>
      <Card>
        <ul className="tight">
          <li>
            <strong>No real rideshare company data is used.</strong> Everything is
            synthetic. The numbers describe a simulator, not a business. What transfers
            is the method: which estimator recovers a known parameter, which design
            recovers a known effect, which model class wins on which protocol.
          </li>
          <li>
            <strong>Results are conditional on the simulator's functional form.</strong>{' '}
            The conversion curve is iso-elastic and the wait-time law is a spatial-Poisson
            approximation. Both come from published rideshare-marketplace descriptions,
            but a real market is messier — heterogeneous rider patience, multi-product
            substitution, driver rejection behaviour, and competing platforms are all
            absent.
          </li>
          <li>
            <strong>Nothing here is a production system.</strong> Serving a pricing model
            at real-world rideshare-platform scale means hundreds of millions of
            real-time decisions a day at single-digit-millisecond latency, with feature
            validation, score
            monitoring and drift detection on more than 90% of models. This is a design
            study; the platform engineering is a separate discipline.
          </li>
          <li>
            <strong>One city, six zones, one product.</strong> No pooled rides, no
            scheduled rides, no airport queueing rules, no bikes or scooters — all of
            which materially change a real marketplace's balance problem.
          </li>
        </ul>
      </Card>

      <Callout neutral>
        Built as a portfolio piece for a marketplace / pricing data science role. The
        simulator, the benchmarks and this dashboard are all in one repository; the
        analysis is Python, the dashboard is React with Recharts, and the chart palette
        is validated for colour-vision deficiency in both light and dark modes.
      </Callout>
    </>
  );
}
