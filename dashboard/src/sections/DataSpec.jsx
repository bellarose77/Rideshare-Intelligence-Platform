import React, { useMemo, useState } from 'react';
import { Card, Callout, Table, Tiles, Tile } from '../components/ui';
import { useRun } from '../live/RunContext';
import staticSpec from '../data/dataspec.json';
import { fmtNum } from '../theme';

const ROLE_ORDER = ['key', 'calendar', 'demand', 'exogenous', 'supply', 'price',
  'outcome', 'derived', 'experiment', 'ORACLE'];

const ROLE_LABEL = {
  key: 'Keys — what makes a row unique',
  calendar: 'Calendar — derived from the clock',
  demand: 'Demand side',
  exogenous: 'Exogenous shocks',
  supply: 'Supply side',
  price: 'Price',
  outcome: 'Outcomes',
  derived: 'Derived flags',
  experiment: 'Experiment bookkeeping',
  ORACLE: 'Oracle columns — not observable in any real dataset',
};

const ROLE_NOTE = {
  key: 'One row per zone per hour. These three columns identify it.',
  calendar: 'Every seasonality feature the forecaster uses is built from these.',
  demand: 'Requests, before anyone has seen a price. This is what the forecaster targets.',
  exogenous: 'Things that move demand and are not caused by the platform. They are the exogenous variation the models get to use.',
  supply: 'Drivers respond to earnings on two margins: how many come online at all, and where they go.',
  price: 'What the policy chose, and what the rider was quoted.',
  outcome: 'What actually happened. Rides is the headline; welfare is the number the pricing stage optimises.',
  derived: 'Convenience columns computed from the ones above.',
  experiment: 'Only populated while an experiment arm is running.',
  ORACLE: 'These exist because the market is simulated. No modelling stage reads them — they are used only to grade an estimator after the fact. A real warehouse table would have every column above this block and none of these.',
};

const SAMPLE_COLS = [
  ['hour', 'hour'], ['region', 'region'], ['latent_demand', 'req'],
  ['multiplier', 'surge'], ['price', 'price'], ['online_drivers', 'drivers'],
  ['eta', 'wait'], ['conversion', 'conv'], ['rides', 'rides'],
];

export default function DataSpec() {
  const run = useRun();
  const spec = run?.spec ?? staticSpec;
  const [showOracle, setShowOracle] = useState(true);

  const gen = run?.stages?.generate?.result ?? null;

  const grouped = useMemo(() => {
    const by = {};
    spec.generated.columns.forEach((c) => {
      (by[c.role] ??= []).push(c);
    });
    return ROLE_ORDER.filter((r) => by[r]).map((r) => [r, by[r]]);
  }, [spec]);

  const nCols = spec.generated.columns.length;
  const nOracle = spec.generated.columns.filter((c) => c.role === 'ORACLE').length;

  return (
    <>
      <div className="eyebrow">03 · Data specification</div>
      <h1>What goes in, and what comes out</h1>
      <p className="lede">
        Every column the simulator writes, what it means, and how it is produced;
        then the contract each pipeline stage returns and who downstream consumes
        it. If you want to know whether a number was measured, modelled or handed
        over by the previous stage, this is the page that says so.
      </p>

      <Tiles cols={4}>
        <Tile label="Grain" value="zone × hour" note={spec.generated.grain} />
        <Tile label="Columns" value={nCols}
          note={`${nCols - nOracle} a real platform would log · ${nOracle} only a simulator can`} />
        <Tile
          label="Rows per run"
          value={gen ? fmtNum(gen.rows) : '8,640 / 17,280'}
          note={gen
            ? `${gen.days} days × 24 hours × ${gen.zones} zones, this run`
            : 'quick mode / full mode'}
        />
        <Tile
          label="Reproducible"
          value={gen ? `seed ${run.seed}` : 'seeded'}
          note="same mode and seed, same numbers, every time"
        />
      </Tiles>

      <h2>The generated history</h2>
      <Card
        title="One row per zone per hour"
        sub={spec.generated.description}
        footer={
          <button className="linkish" onClick={() => setShowOracle((v) => !v)}>
            {showOracle ? 'Hide' : 'Show'} the oracle columns
          </button>
        }
      >
        {grouped.map(([role, cols]) => {
          if (role === 'ORACLE' && !showOracle) return null;
          const oracle = role === 'ORACLE';
          return (
            <div className="guide-stage" key={role}>
              <h4>
                <span className={`spec-role${oracle ? ' oracle' : ''}`}>
                  {oracle ? 'oracle' : role}
                </span>
                {ROLE_LABEL[role]}
              </h4>
              <div className="guide-short">{ROLE_NOTE[role]}</div>
              <Table
                columns={[
                  { key: 'name', label: 'Column', width: 180 },
                  { key: 'type', label: 'Type', width: 130 },
                  { key: 'unit', label: 'Unit', width: 120 },
                  { key: 'desc', label: 'What it is' },
                  { key: 'how', label: 'How it is produced' },
                ]}
                rows={cols.map((c) => ({
                  key: c.name,
                  name: <code className="mono">{c.name}</code>,
                  type: c.type,
                  unit: c.unit,
                  desc: c.desc,
                  how: c.how,
                }))}
              />
            </div>
          );
        })}
        <Callout>
          <strong>Why the oracle columns matter.</strong> {spec.generated.oracle_note}{' '}
          A causal estimate on real data can only be compared with another estimate.
          Here it can be compared with the answer, which is the only way to show that
          a defensible-looking instrument is biased by 43% and a randomised price
          perturbation is not.
        </Callout>
      </Card>

      {gen?.sample_rows?.length > 0 && (
        <Card
          title="A sample of this run's data"
          sub={`Nine of the ${nCols} columns, taken from the history the engine generated a moment ago`}
        >
          <Table
            columns={SAMPLE_COLS.map(([key, label], i) => ({
              key, label, width: i < 2 ? 90 : undefined,
            }))}
            rows={gen.sample_rows.map((r, i) => ({
              key: i,
              hour: r.hour,
              region: r.region,
              latent_demand: r.latent_demand?.toFixed(1),
              multiplier: `${r.multiplier?.toFixed(2)}×`,
              price: `$${r.price?.toFixed(2)}`,
              online_drivers: r.online_drivers?.toFixed(1),
              eta: `${r.eta?.toFixed(2)}m`,
              conversion: r.conversion?.toFixed(3),
              rides: r.rides,
            }))}
          />
        </Card>
      )}

      <h2>What each stage returns</h2>
      <Card
        title="The output contract"
        sub="This is what the dashboard renders against, and what the next stage reads"
      >
        {spec.outputs.map((o) => (
          <div className="guide-stage" key={o.stage}>
            <h4><span className="spec-role">{o.stage}</span></h4>
            <p className="guide-body">{o.produces}</p>
            <div className="flow-io">
              <span className="flow-io-tag">shape</span>
              <span>{o.shape}</span>
            </div>
            <div className="flow-io">
              <span className="flow-io-tag out">to</span>
              <span>{o.consumed_by}</span>
            </div>
          </div>
        ))}
      </Card>

      <h2>Guarantees</h2>
      <Card
        title="What the engine promises about its own numbers"
        sub="These are enforced in code, not aspirations"
      >
        {spec.guarantees.map((g) => (
          <div className="chk" key={g}>{g}</div>
        ))}
        <Callout>
          <strong>And what it does not promise.</strong> The market is a model. Its
          demand shape, its driver behaviour and its wait-time law are taken from
          published work and calibrated to plausible magnitudes, but they are not a
          fitted replica of any city. Read the numbers as evidence about the{' '}
          <em>methods</em> — which estimator recovers a known truth, which design
          measures a known effect — rather than as forecasts about a real market.
        </Callout>
      </Card>
    </>
  );
}
