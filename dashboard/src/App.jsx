import React, { useEffect, useState } from 'react';
import './styles.css';

import Summary from './sections/Summary';
import Overview from './sections/Overview';
import Pricing from './sections/Pricing';
import Forecasting from './sections/Forecasting';
import Causal from './sections/Causal';
import Experiments from './sections/Experiments';
import Dispatch from './sections/Dispatch';
import Literature from './sections/Literature';
import Methods from './sections/Methods';

const SECTIONS = [
  { id: 'summary', label: 'Executive summary', el: Summary },
  { id: 'overview', label: 'The simulated market', el: Overview },
  { id: 'pricing', label: 'Surge pricing engine', el: Pricing },
  { id: 'forecast', label: 'Demand forecasting', el: Forecasting },
  { id: 'causal', label: 'Price elasticity', el: Causal },
  { id: 'experiments', label: 'Experiment design', el: Experiments },
  { id: 'dispatch', label: 'Dispatch & matching', el: Dispatch },
  { id: 'literature', label: 'Literature review', el: Literature },
  { id: 'methods', label: 'Methods & repro', el: Methods },
];

export default function App() {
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

        <nav className="nav">
          {SECTIONS.map((s, i) => (
            <button
              key={s.id}
              className="nav-item"
              aria-current={active === s.id}
              onClick={() => setActive(s.id)}
            >
              <span className="nav-num">{String(i).padStart(2, '0')}</span>
              {s.label}
            </button>
          ))}
        </nav>

        <div className="sidebar-foot">
          <button className="theme-toggle" onClick={() => setDark((d) => !d)}>
            {dark ? '☾ Dark' : '☀ Light'}
          </button>
          <div>
            Every number in this dashboard is either computed by the code in{' '}
            <code>analysis/</code> or quoted from a linked primary source. Nothing
            is illustrative.
          </div>
        </div>
      </aside>

      <main className="main">
        <Current onNavigate={setActive} dark={dark} />
      </main>
    </div>
  );
}
