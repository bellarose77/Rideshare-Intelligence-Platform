import React, { useEffect, useState } from 'react';
import './styles.css';

import { RunProvider, useRun } from './live/RunContext';

import Summary from './sections/Summary';
import LiveRun from './sections/LiveRun';
import Guide from './sections/Guide';
import DataSpec from './sections/DataSpec';
import Overview from './sections/Overview';
import Pricing from './sections/Pricing';
import Forecasting from './sections/Forecasting';
import Causal from './sections/Causal';
import Experiments from './sections/Experiments';
import Dispatch from './sections/Dispatch';
import Literature from './sections/Literature';
import Methods from './sections/Methods';

const SECTIONS = [
  { id: 'summary', label: 'Executive summary', el: Summary, group: 'Start here' },
  { id: 'live', label: 'Live pipeline', el: LiveRun, group: 'Start here' },
  { id: 'guide', label: 'Guide — how it works', el: Guide, group: 'Start here' },
  { id: 'dataspec', label: 'Data specification', el: DataSpec, group: 'Start here' },
  { id: 'overview', label: 'The simulated market', el: Overview, group: 'Deep reference' },
  { id: 'pricing', label: 'Surge pricing engine', el: Pricing, group: 'Deep reference' },
  { id: 'forecast', label: 'Demand forecasting', el: Forecasting, group: 'Deep reference' },
  { id: 'causal', label: 'Price elasticity', el: Causal, group: 'Deep reference' },
  { id: 'experiments', label: 'Experiment design', el: Experiments, group: 'Deep reference' },
  { id: 'dispatch', label: 'Dispatch & matching', el: Dispatch, group: 'Deep reference' },
  { id: 'literature', label: 'Literature review', el: Literature, group: 'Appendix' },
  { id: 'methods', label: 'Methods & repro', el: Methods, group: 'Appendix' },
];

const GROUPS = ['Start here', 'Deep reference', 'Appendix'];

function EngineChip({ onNavigate }) {
  const { engine, isRunning, status } = useRun();
  const state = isRunning ? 'busy' : engine.state;
  const text = {
    checking: 'looking for the engine',
    online: 'engine online',
    offline: 'engine offline',
    busy: 'running…',
  }[state] ?? state;
  return (
    <button
      className={`engine-chip engine-${state}`}
      onClick={() => onNavigate('live')}
      title={engine.state === 'offline'
        ? 'The Python engine is not answering. The five reference pages still work.'
        : `Live engine · last run ${status}`}
    >
      <span className="engine-dot" />
      {text}
    </button>
  );
}

function Shell() {
  const [active, setActive] = useState(() => {
    const h = window.location.hash.replace('#', '');
    return SECTIONS.some((s) => s.id === h) ? h : 'summary';
  });
  const [dark, setDark] = useState(
    () => window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false,
  );

  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  }, [dark]);

  useEffect(() => {
    if (window.location.hash.replace('#', '') !== active) {
      window.location.hash = active;
    }
    window.scrollTo({ top: 0 });
  }, [active]);

  useEffect(() => {
    const onHash = () => {
      const h = window.location.hash.replace('#', '');
      if (SECTIONS.some((s) => s.id === h)) setActive(h);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const Current = SECTIONS.find((s) => s.id === active).el;

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">
            <span className="brand-dot" />
            Marketplace Pricing &amp; ML
          </div>
          <div className="brand-sub">
            A data science portfolio · built for a Lyft Rideshare Marketplace role
          </div>
        </div>

        <EngineChip onNavigate={setActive} />

        <nav className="nav">
          {GROUPS.map((g) => (
            <React.Fragment key={g}>
              <div className="nav-group">{g}</div>
              {SECTIONS.filter((s) => s.group === g).map((s) => (
                <button
                  key={s.id}
                  className="nav-item"
                  aria-current={active === s.id}
                  onClick={() => setActive(s.id)}
                >
                  <span className="nav-num">
                    {String(SECTIONS.indexOf(s)).padStart(2, '0')}
                  </span>
                  {s.label}
                </button>
              ))}
            </React.Fragment>
          ))}
        </nav>

        <div className="sidebar-foot">
          <button className="theme-toggle" onClick={() => setDark((d) => !d)}>
            {dark ? '☾ Dark' : '☀ Light'}
          </button>
          <div>
            Every number here is either computed live by the engine in{' '}
            <code>server/</code>, precomputed by the code in <code>analysis/</code>,
            or quoted from a linked primary source. Nothing is illustrative.
          </div>
        </div>
      </aside>

      <main className="main">
        <Current onNavigate={setActive} dark={dark} />
      </main>
    </div>
  );
}

export default function App() {
  return (
    <RunProvider>
      <Shell />
    </RunProvider>
  );
}
