import React, { useState } from 'react';
import { Card, Callout, Table } from '../components/ui';
import SystemDiagram from '../components/SystemDiagram';
import PipelineFlow, { PipelineFlowDetailed } from '../components/PipelineFlow';
import { useRun } from '../live/RunContext';
import staticCatalogue from '../data/catalogue.json';

const RUN_STEPS = [
  ['1', 'Double-click start.bat', 'It creates a Python virtual environment the first time, installs what the engine needs, starts the engine on port 8000, then starts the dashboard and opens it.'],
  ['2', 'Wait for the green dot', 'Top of the Live pipeline page. Green means the browser has found the Python engine. Red means the engine window is still starting, or has stopped.'],
  ['3', 'Pick a speed and press Run', 'Quick is about 35 seconds and enough to see everything. Full runs twice the days, more backtest folds and three times the randomisation draws, and takes about a minute and a half.'],
  ['4', 'Watch it work', 'Every approach reports as it finishes. Nothing on that page was computed in advance.'],
];

const SELECTION = [
  ['Forecast', 'lowest MASE', 'Averaged over rolling-origin folds, so a model is only ever scored on data recorded after the data it was fitted on. The no-exogenous variant is scored for interest but cannot win: it exists to price the weather and event features.'],
  ['Elasticity', 'unbiased first, then precise', 'An estimator must have a 95% interval that covers the true elasticity, and bias within 3 percentage points of the best in the ladder. Among the survivors, experimental evidence beats quasi-experimental, which beats observational. A tight interval around the wrong number loses to a wide interval around the right one.'],
  ['Pricing', 'highest total welfare', 'Rider surplus plus driver surplus plus platform revenue, on the same demand path. Revenue alone would pick a policy that prices riders out; rides alone would pick one that gives the service away.'],
  ['Experiment', 'coverage, then RMSE', 'A design must produce intervals that cover the truth in at least 80% of independent randomisation draws before its precision counts at all. This is the rule that kills the rider-level A/B test.'],
  ['Dispatch', 'share of requests served', 'All three matchers face the identical pre-generated stream of riders, so the comparison is paired and the difference is the policy, not the luck of the draw.'],
];

const FAQ = [
  ['Is any of this real rideshare company data?',
   'No, and it could not be. The market is simulated. The structure of the simulation is taken from published sources: the PrimeTime pricing forms and the spatial wait-time law from rideshare-industry engineering literature, the capacity identity from Castillo, Knoepfle and Weyl, the driver labour-supply elasticity from the Angrist, Caldwell and Hall lease experiment, and the price elasticity range from the List, Muir, Pope and Sun field experiments. The Literature review page cites each one.'],
  ['Then what is the point of a simulated market?',
   'You cannot grade a causal estimator on real data, because the true answer is not observable. Here it is. Every estimator on the elasticity page is scored against the number the simulator actually used, which is the only honest way to show that a naive regression is biased and by how much.'],
  ['Are the numbers on the live page the same as on the five study pages?',
   'They are the same methods on a smaller sample. The study pages are the deep version: more days, more folds, more randomisation draws, and extra analyses that are too slow to run while you watch. The live page proves the pipeline runs; the study pages are where the detail lives.'],
  ['Why does the same seed always give the same answer?',
   'Every random draw comes from a seeded generator threaded explicitly through the simulator. Change the seed in the run bar and you get a different market; leave it and you get the same numbers every time. That is a requirement, not a nicety: a benchmark you cannot reproduce is an anecdote.'],
  ['What happens if I reload the page mid-run?',
   'The run continues. It lives in the Python process, not the browser. Every event is buffered with a sequence number, so on reload the browser asks for everything it missed and catches up.'],
  ['What would you do differently with real data?',
   'Almost all of it, differently. Real demand is censored by the app funnel, real driver supply has entry and exit dynamics, the elasticity is not constant, and the switchback design has to fight day-of-week and weather confounding that the simulator makes tidy. What carries over is the shape of the argument: measure the thing that matters, grade the estimator against something, and be explicit about what the estimate cannot support.'],
];

function Ladder({ rows, level }) {
  return (
    <Table
      columns={[
        { key: 'level', label: '#', width: 40 },
        { key: 'name', label: 'Approach' },
        { key: 'family', label: 'Family', width: 130 },
        { key: 'what', label: level === 'simple' ? 'What it does' : 'How it works' },
        { key: 'fails', label: 'Where it breaks' },
      ]}
      rows={rows.map((a) => ({
        key: a.id,
        level: <span className="level-chip">{a.level}</span>,
        name: <span className="cell-strong">{a.name}</span>,
        family: a.family,
        what: level === 'simple' ? a.simple : a.advanced,
        fails: a.fails,
      }))}
    />
  );
}

export default function Guide({ onNavigate }) {
  const run = useRun();
  const [level, setLevel] = useState('simple');
  const catalogue = run?.catalogue ?? staticCatalogue;
  const stages = catalogue.stages;
  const ladders = catalogue.ladders;

  return (
    <>
      <div className="eyebrow">02 · Guide</div>
      <h1>What this is, and how it works</h1>
      <p className="lede">
        This dashboard is a working marketplace pricing system, not a slide deck about
        one. It simulates a ride-hail city, then runs twenty-nine different
        approaches across the five decisions that follow — forecast demand,
        measure price sensitivity, choose a pricing policy, design an experiment
        to check it, and match riders to drivers — grading each one and keeping
        the winner. You can watch it happen, and you can read why each winner won.
      </p>

      <div className="level-switch">
        <div className="seg" role="group" aria-label="Explanation level">
          <button aria-pressed={level === 'simple'} onClick={() => setLevel('simple')}>
            Plain English
          </button>
          <button aria-pressed={level === 'advanced'} onClick={() => setLevel('advanced')}>
            Technical
          </button>
        </div>
        <span className="hint">
          {level === 'simple'
            ? 'Written for someone who has never seen a marketplace model.'
            : 'Written for someone who would ask what the identifying assumption is.'}
        </span>
      </div>

      <Card
        title="The one-paragraph version"
        sub="If you read nothing else on this page"
      >
        {level === 'simple' ? (
          <p className="guide-body">
            Setting the price of a ride is not one decision, it is a chain of them.
            You have to guess how many people will want a ride, work out how much
            fewer of them would want it if it cost more, pick a price rule, check
            afterwards whether the rule actually helped, and then decide which
            driver goes to which rider. Get any link wrong and the ones after it
            inherit the mistake. This app builds the whole chain in front of you,
            tries several methods at every link from the crudest to the most
            careful, and shows what the difference is worth in rides and money.
          </p>
        ) : (
          <p className="guide-body">
            The pipeline is a dependency chain, not a portfolio of exercises. The
            forecaster&apos;s out-of-sample residual spread becomes the demand
            uncertainty the pricing controller has to price against. The chosen
            elasticity estimate becomes the controller&apos;s belief about the
            demand curve, per zone × peak cell. The chosen policy is the treatment
            the experiment stage has to measure, against a counterfactual truth
            computed by re-simulating full treatment versus full control. The last
            stage is deliberately decoupled: dispatch faces an identical
            pre-generated arrival stream, so the matcher comparison is paired. The
            final tile on the run page is the counterfactual that matters — the
            same winning policy run on a naive forecast and a naive elasticity,
            which is what the upstream work was actually worth.
          </p>
        )}
        <Callout>
          <strong>The honest framing.</strong> The market is simulated; the methods
          and the code are not. Every metric you see is computed at run time by the
          Python in <code>server/</code> and <code>analysis/</code>. Nothing on the
          live page is a stored screenshot of a good result.
        </Callout>
      </Card>

      <Card
        title="How to run it"
        sub="Two processes: a Python engine that does the work, a React app that draws it"
      >
        <Table
          columns={[
            { key: 'n', label: '', width: 34 },
            { key: 'step', label: 'Step', width: 240 },
            { key: 'detail', label: 'What happens' },
          ]}
          rows={RUN_STEPS.map(([n, step, detail]) => ({
            key: n,
            n: <span className="level-chip">{n}</span>,
            step: <span className="cell-strong">{step}</span>,
            detail,
          }))}
        />
        <p className="footnote" style={{ marginTop: 10 }}>
          If you would rather run it by hand:{' '}
          <code className="mono">pip install -r server/requirements.txt</code>, then{' '}
          <code className="mono">uvicorn app:app --port 8000</code> from{' '}
          <code className="mono">server/</code>, then{' '}
          <code className="mono">npm run dev</code> from{' '}
          <code className="mono">dashboard/</code>. The dashboard also runs with no
          engine at all — every other page is precomputed and always available; only
          the live page needs Python.
        </p>
      </Card>

      <Card
        title="How the pieces fit together"
        sub="The architecture, drawn literally"
      >
        <SystemDiagram />
        <div className="grid grid-2" style={{ marginTop: 14 }}>
          <div>
            <div className="faq-q">Why a server at all?</div>
            <p className="faq-a">
              Because the work is real. Gradient boosting, cross-fitted double
              machine learning, two-stage least squares with cluster-robust errors,
              and a Hungarian assignment over a live driver pool are not things to
              reimplement in JavaScript. The engine is the same Python that produced
              the study pages; the browser is a client.
            </p>
          </div>
          <div>
            <div className="faq-q">Why server-sent events?</div>
            <p className="faq-a">
              A run takes tens of seconds and produces about a hundred discrete
              milestones. Polling would either miss them or hammer the server. The
              engine pushes each one as it happens, buffered with a sequence number,
              so a reload replays the run instead of restarting it.
            </p>
          </div>
        </div>
      </Card>

      <Card
        title="The pipeline, one step at a time"
        sub="Each box picks a winner from a ladder and hands something concrete to the next"
      >
        <PipelineFlow stages={run?.stages} onSelect={() => onNavigate?.('live')} />
        <PipelineFlowDetailed />
      </Card>

      <Card
        title="The six stages in detail"
        sub={level === 'simple'
          ? 'What each one is for, in plain terms'
          : 'Specification, estimator and identifying assumptions'}
      >
        {stages.map((s, i) => (
          <div className="guide-stage" key={s.key}>
            <h4><span className="n">{String(i + 1).padStart(2, '0')}</span>{s.title}</h4>
            <div className="guide-short">{s.short}</div>
            <p className="guide-body">{level === 'simple' ? s.simple : s.advanced}</p>
            <div className="guide-why"><strong>Why it is here.</strong> {s.why}</div>
            {ladders[s.key] && (
              <>
                <div className="guide-short">
                  The ladder for this stage — {ladders[s.key].length} approaches, run in
                  this order, simplest first:
                </div>
                <Ladder rows={ladders[s.key]} level={level} />
              </>
            )}
          </div>
        ))}
      </Card>

      <Card
        title="How a winner is chosen"
        sub="The rule is fixed before the run, not picked after seeing the numbers"
      >
        <Table
          columns={[
            { key: 'stage', label: 'Stage', width: 110 },
            { key: 'rule', label: 'Rule', width: 200 },
            { key: 'why', label: 'Why that rule' },
          ]}
          rows={SELECTION.map(([stage, rule, why]) => ({
            key: stage,
            stage: <span className="cell-strong">{stage}</span>,
            rule,
            why,
          }))}
        />
        <Callout>
          <strong>The rule that does the most work is the elasticity one.</strong>{' '}
          Every stage after it consumes its output, so a confidently wrong elasticity
          propagates all the way to the price a rider is quoted. That is why
          correctness is ranked ahead of precision there, and why the ladder includes
          an instrument that looks perfectly reasonable and is quietly invalid.
        </Callout>
      </Card>

      <Card title="Questions you would reasonably ask" sub="Including the awkward ones">
        {FAQ.map(([q, a]) => (
          <div className="faq" key={q}>
            <div className="faq-q">{q}</div>
            <div className="faq-a">{a}</div>
          </div>
        ))}
      </Card>

      <Card title="Where to go next" sub="The rest of the dashboard">
        <div className="grid grid-2">
          <div>
            <div className="faq-q">To see it run</div>
            <p className="faq-a">
              <button className="linkish" onClick={() => onNavigate?.('live')}>
                Live pipeline
              </button>{' '}
              runs all six stages now and shows every approach scoring in real time.{' '}
              <button className="linkish" onClick={() => onNavigate?.('dataspec')}>
                Data specification
              </button>{' '}
              documents every column the simulator writes and every field each stage
              returns.
            </p>
          </div>
          <div>
            <div className="faq-q">To read the deep version</div>
            <p className="faq-a">
              The five study pages — pricing, forecasting, elasticity, experiments and
              dispatch — are the same methods run at length offline, with the analyses
              that are too slow to watch. The{' '}
              <button className="linkish" onClick={() => onNavigate?.('literature')}>
                literature review
              </button>{' '}
              gives the source for every structural constant, and{' '}
              <button className="linkish" onClick={() => onNavigate?.('methods')}>
                methods &amp; repro
              </button>{' '}
              lists what is calibrated versus assumed.
            </p>
          </div>
        </div>
      </Card>
    </>
  );
}
