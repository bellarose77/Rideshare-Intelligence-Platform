// Thin client for the live engine.
//
// In dev, Vite proxies /api to the FastAPI process on 127.0.0.1:8000.
// In a static build served by that same FastAPI process, /api is already
// correct. VITE_API_BASE overrides both if the engine lives elsewhere.

const BASE = (import.meta.env?.VITE_API_BASE ?? '').replace(/\/$/, '');

export const apiUrl = (path) => `${BASE}${path}`;

async function getJson(path, opts) {
  const res = await fetch(apiUrl(path), opts);
  if (!res.ok) {
    let detail = `${res.status} ${res.statusText}`;
    try {
      const body = await res.json();
      if (body?.detail) detail = body.detail;
    } catch {
      /* non-JSON error body */
    }
    throw new Error(detail);
  }
  return res.json();
}

export const health = () => getJson('/api/health');
export const catalogue = () => getJson('/api/catalogue');
export const dataSpec = () => getJson('/api/spec');

export const startRun = (mode, seed) =>
  getJson('/api/runs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode, seed: seed ?? null }),
  });

export const getRun = (runId) => getJson(`/api/runs/${runId}`);

/**
 * Subscribe to a run's event stream. Returns a close function.
 * `after` lets a reconnecting client resume without replaying what it has.
 */
export function subscribe(runId, { after = -1, onEvent, onError, onClose }) {
  const es = new EventSource(apiUrl(`/api/runs/${runId}/events?after=${after}`));
  let closed = false;
  const shut = () => {
    if (closed) return;
    closed = true;
    es.close();
    onClose?.();
  };
  es.onmessage = (msg) => {
    let ev;
    try {
      ev = JSON.parse(msg.data);
    } catch {
      return;
    }
    onEvent?.(ev);
    if (ev.type === 'run_finished') shut();
  };
  es.onerror = () => {
    // EventSource retries on its own; only surface a hard failure once the
    // browser has given up (readyState 2 === CLOSED).
    if (es.readyState === 2) {
      onError?.(new Error('connection to the live engine was lost'));
      shut();
    }
  };
  return shut;
}
