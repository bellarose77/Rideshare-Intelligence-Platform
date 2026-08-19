import React, { useState } from 'react';
import { Card, Callout } from '../components/ui';
import { THEMES, UNVERIFIED } from '../data/literature';

export default function Literature() {
  const [open, setOpen] = useState(THEMES[0].id);
  const total = THEMES.reduce((n, t) => n + t.refs.length, 0);
  const facts = THEMES.reduce(
    (n, t) => n + t.refs.reduce((m, r) => m + (r.facts?.length || 0), 0),
    0,
  );

  return (
    <>
      <div className="eyebrow">06 · Literature review</div>
      <h1>What is already known, and who established it</h1>
      <p className="lede">
        {total} primary sources across four themes, each with the findings actually read
        off it — {facts} verified facts and figures in total; about four in five carry a
        number, and the rest are stated results, formulas or qualitative
        conclusions.
        Every structural choice in the simulator and every design decision in the
        benchmarks traces back to something here.
      </p>

      <Callout>
        <strong>How this was assembled, and what it excludes.</strong> Each source was
        retrieved and read; a figure appears below only if it was found stated in the
        linked document. Secondary summaries, blog aggregations and "as widely reported"
        numbers were excluded on principle — several of them contradict the primary
        sources. Figures that could not be verified are listed at the bottom rather than
        quietly dropped, because knowing which numbers are unsourced is part of the
        review.
      </Callout>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, margin: '18px 0 16px' }}>
        {THEMES.map((t) => (
          <button
            key={t.id}
            className="theme-toggle"
            style={
              open === t.id
                ? { background: 'var(--accent-soft)', borderColor: 'var(--accent)',
                    color: 'var(--text-1)', fontWeight: 600 }
                : undefined
            }
            onClick={() => setOpen(t.id)}
          >
            {t.title} · {t.refs.length}
          </button>
        ))}
      </div>

      {THEMES.filter((t) => t.id === open).map((t) => (
        <div key={t.id}>
          <h2>{t.title}</h2>
          <p>{t.blurb}</p>
          <Card>
            {t.refs.map((r) => (
              <div className="ref" key={r.title}>
                <div className="ref-title">
                  <a href={r.url} target="_blank" rel="noreferrer">
                    {r.title}
                  </a>
                </div>
                <div className="ref-meta">{r.meta}</div>
                <div className="ref-body">{r.body}</div>
                {r.facts?.map(([k, v]) => (
                  <div className="ref-fact" key={k}>
                    <span style={{ color: 'var(--text-2)', flex: 1 }}>{k}</span>
                    <b>{v}</b>
                  </div>
                ))}
                {r.caveat && (
                  <div
                    className="ref-body"
                    style={{ color: 'var(--muted)', fontStyle: 'italic', marginTop: 6 }}
                  >
                    Caveat: {r.caveat}
                  </div>
                )}
              </div>
            ))}
          </Card>
        </div>
      ))}

      <h2>Numbers that could not be verified</h2>
      <Card sub="Each of these circulates widely. None of them appears anywhere else in this dashboard, because the primary source either does not state it or could not be retrieved.">
        <ul className="tight">
          {UNVERIFIED.map((u) => (
            <li key={u}>{u}</li>
          ))}
        </ul>
      </Card>
    </>
  );
}
