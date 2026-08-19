/* oxlint-disable react/only-export-components -- the provider and its hook
   belong together; splitting them would be worse than losing fast refresh */
import React, {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState,
} from 'react';
import * as api from './api';

const RunCtx = createContext(null);
export const useRun = () => useContext(RunCtx);

const STAGE_KEYS = ['generate', 'forecast', 'elasticity', 'pricing',
  'experiment', 'dispatch'];

const emptyStages = () =>
  Object.fromEntries(STAGE_KEYS.map((k) => [k, {
    key: k, status: 'pending', pct: 0, note: null, elapsed: null,
    approaches: {}, order: [], result: null,
  }]));

const LAST_RUN_KEY = 'mpml.lastRunId';

export function RunProvider({ children }) {
  const [engine, setEngine] = useState({ state: 'checking', info: null, error: null });
  const [cat, setCat] = useState(null);
  const [spec, setSpec] = useState(null);

  const [runId, setRunId] = useState(null);
  const [status, setStatus] = useState('idle');   // idle|running|completed|failed
  const [mode, setMode] = useState('quick');
  const [seed, setSeed] = useState(null);
  const [stages, setStages] = useState(emptyStages);
  const [summary, setSummary] = useState(null);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState(null);
  const [log, setLog] = useState([]);

  const closeRef = useRef(null);
  const seqRef = useRef(-1);

  // ---------------------------------------------------------------- boot --
  const probe = useCallback(async () => {
    setEngine((e) => ({ ...e, state: 'checking' }));
    try {
      const info = await api.health();
      setEngine({ state: 'online', info, error: null });
      api.catalogue().then(setCat).catch(() => {});
      api.dataSpec().then(setSpec).catch(() => {});
      return info;
    } catch (err) {
      setEngine({ state: 'offline', info: null, error: err.message });
      return null;
    }
  }, []);

  // This IS synchronisation with an external system: it asks the engine if it exists.
  // oxlint-disable-next-line react/set-state-in-effect
  useEffect(() => { probe(); }, [probe]);

  // ------------------------------------------------------------- events --
  const apply = useCallback((ev) => {
    // EventSource reconnects on its own after a network blip and re-opens the
    // same URL, so the server replays from the cursor the client first asked
    // for. Without this guard a replayed run_started would wipe every finished
    // stage off the screen and the log would double up.
    if (ev.seq != null && ev.seq <= seqRef.current) return;
    seqRef.current = Math.max(seqRef.current, ev.seq ?? -1);
    if (typeof ev.t === 'number') setElapsed(ev.t);

    switch (ev.type) {
      case 'run_started':
        setStages(emptyStages());
        setSummary(null);
        setError(null);
        setStatus('running');
        break;
      case 'stage_started':
        setStages((s) => ({
          ...s,
          [ev.stage]: { ...s[ev.stage], status: 'running', pct: 0, note: null },
        }));
        setLog((l) => [...l, { t: ev.t, text: `▶ ${ev.stage}` }]);
        break;
      case 'progress':
        setStages((s) => ({
          ...s,
          [ev.stage]: { ...s[ev.stage], pct: ev.pct ?? s[ev.stage].pct, note: ev.note },
        }));
        break;
      case 'approach_started':
        setStages((s) => {
          const st = s[ev.stage];
          return {
            ...s,
            [ev.stage]: {
              ...st,
              note: ev.name,
              order: st.order.includes(ev.approach) ? st.order : [...st.order, ev.approach],
              approaches: {
                ...st.approaches,
                [ev.approach]: { id: ev.approach, name: ev.name, level: ev.level, state: 'running' },
              },
            },
          };
        });
        break;
      case 'approach_completed':
        setStages((s) => {
          const st = s[ev.stage];
          return {
            ...s,
            [ev.stage]: {
              ...st,
              pct: ev.pct ?? st.pct,
              approaches: {
                ...st.approaches,
                [ev.approach]: {
                  ...(st.approaches[ev.approach] ?? { id: ev.approach }),
                  state: 'done',
                  metrics: ev.metrics,
                },
              },
            },
          };
        });
        break;
      case 'stage_completed':
        setStages((s) => ({
          ...s,
          [ev.stage]: {
            ...s[ev.stage], status: 'done', pct: 100, note: null,
            result: ev.result, elapsed: ev.result?.elapsed_s ?? null,
          },
        }));
        setLog((l) => [...l, { t: ev.t, text: `✔ ${ev.stage} (${ev.result?.elapsed_s}s)` }]);
        break;
      case 'run_completed':
        setSummary(ev.summary);
        setElapsed(ev.elapsed_s);
        break;
      case 'error':
        setError(ev.message);
        setStatus('failed');
        setStages((s) => (ev.stage
          ? { ...s, [ev.stage]: { ...s[ev.stage], status: 'failed' } }
          : s));
        break;
      case 'run_finished':
        setStatus(ev.status);
        break;
      default:
        break;
    }
  }, []);

  const attach = useCallback((id, after = -1) => {
    closeRef.current?.();
    seqRef.current = after;
    closeRef.current = api.subscribe(id, {
      after,
      onEvent: apply,
      onError: (err) => { setError(err.message); setStatus('failed'); },
    });
  }, [apply]);

  // ------------------------------------------------------ resume a run ----
  useEffect(() => {
    if (engine.state !== 'online' || runId) return;
    const saved = window.localStorage.getItem(LAST_RUN_KEY);
    if (!saved) return;
    let cancelled = false;
    api.getRun(saved).then((r) => {
      if (cancelled) return;
      setRunId(r.run_id);
      setMode(r.mode);
      setSeed(r.seed);
      setStatus(r.status === 'queued' ? 'running' : r.status);
      r.events.forEach(apply);
      if (r.status === 'running' || r.status === 'queued') {
        attach(r.run_id, r.events.length ? r.events[r.events.length - 1].seq : -1);
      }
    }).catch(() => window.localStorage.removeItem(LAST_RUN_KEY));
    return () => { cancelled = true; };
  }, [engine.state, runId, apply, attach]);

  useEffect(() => () => closeRef.current?.(), []);

  // ------------------------------------------------------------- actions --
  const start = useCallback(async (nextMode = mode, nextSeed = seed) => {
    // drop the old stream before clearing state, so a late event from the
    // previous run cannot land on the new one
    closeRef.current?.();
    closeRef.current = null;
    seqRef.current = -1;
    setError(null);
    setLog([]);
    setStages(emptyStages());
    setSummary(null);
    setElapsed(0);
    setStatus('running');
    try {
      const r = await api.startRun(nextMode, nextSeed);
      setRunId(r.run_id);
      setMode(r.mode);
      setSeed(r.seed);
      window.localStorage.setItem(LAST_RUN_KEY, r.run_id);
      attach(r.run_id, -1);
      return r;
    } catch (err) {
      setError(err.message);
      setStatus('failed');
      return null;
    }
  }, [mode, seed, attach]);

  const value = useMemo(() => ({
    engine, probe, catalogue: cat, spec,
    runId, status, mode, setMode, seed, setSeed,
    stages, stageOrder: STAGE_KEYS, summary, elapsed, error, log,
    start,
    isRunning: status === 'running',
    hasResult: STAGE_KEYS.every((k) => stages[k].result),
  }), [engine, probe, cat, spec, runId, status, mode, seed, stages, summary,
       elapsed, error, log, start]);

  return <RunCtx.Provider value={value}>{children}</RunCtx.Provider>;
}
