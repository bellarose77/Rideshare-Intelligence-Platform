"""FastAPI service that runs the live pipeline and streams it to the browser.

    GET  /api/health              is the engine up, and what can it do
    GET  /api/catalogue           the methodology catalogue (stages + ladders)
    GET  /api/spec                data dictionary for generated and output data
    POST /api/runs                start a run  -> {run_id}
    GET  /api/runs/{id}/events    server-sent events: progress + partial results
    GET  /api/runs/{id}           full state, for reconnecting or late joining
    DELETE /api/runs/{id}         forget a finished run

A run executes on a worker thread and pushes events into a per-run buffer.
Every event is kept, so a browser that connects late (or reloads) replays the
whole run and then continues streaming - no state is lost.

If dashboard/dist exists it is served at /, so `python -m uvicorn server.app:app`
alone is a complete deployment.
"""

from __future__ import annotations

import asyncio
import json
import os
import threading
import time
import traceback
import uuid
from typing import Any

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse, FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from methods import catalogue
from pipeline import Config, run_pipeline
from dataspec import DATA_SPEC

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
DIST = os.path.join(ROOT, "dashboard", "dist")

app = FastAPI(title="Marketplace Pricing & ML — live engine", version="1.0.0")
app.add_middleware(
    CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"],
)


# ------------------------------------------------------------------ state --
class Run:
    def __init__(self, run_id: str, cfg: Config):
        self.id = run_id
        self.cfg = cfg
        self.events: list[dict] = []
        self.status = "queued"
        self.error: str | None = None
        self.started = time.time()
        self.finished: float | None = None
        self._lock = threading.Lock()
        self._cv = threading.Condition(self._lock)

    def push(self, event: dict):
        with self._cv:
            event = {**event, "seq": len(self.events), "t": round(time.time() - self.started, 3)}
            self.events.append(event)
            self._cv.notify_all()

    def snapshot(self, after: int = -1):
        with self._lock:
            return [e for e in self.events if e["seq"] > after]

    def wait_for(self, after: int, timeout: float = 1.0):
        with self._cv:
            if len(self.events) - 1 > after:
                return [e for e in self.events if e["seq"] > after]
            self._cv.wait(timeout)
            return [e for e in self.events if e["seq"] > after]


RUNS: dict[str, Run] = {}
RUN_ORDER: list[str] = []
MAX_RUNS = 8


def _reap():
    while len(RUN_ORDER) > MAX_RUNS:
        old = RUN_ORDER.pop(0)
        RUNS.pop(old, None)


def _execute(run: Run):
    run.status = "running"
    try:
        run_pipeline(run.cfg, run.push)
        run.status = "completed"
    except Exception as exc:                                  # pragma: no cover
        run.status = "failed"
        run.error = f"{type(exc).__name__}: {exc}"
        run.push({"type": "error", "message": run.error,
                  "traceback": traceback.format_exc()[-2000:]})
    finally:
        run.finished = time.time()
        run.push({"type": "run_finished", "status": run.status})


# ------------------------------------------------------------------ models -
class RunRequest(BaseModel):
    mode: str = "quick"
    seed: int | None = None


# ------------------------------------------------------------------ routes -
@app.get("/api/health")
def health():
    return {
        "ok": True,
        "engine": "python",
        "version": app.version,
        "modes": {
            "quick": {"label": "Quick run", "approx_seconds": 35,
                      "detail": "60 simulated days, 2 backtest folds, 5 randomisation draws"},
            "full": {"label": "Full depth", "approx_seconds": 95,
                     "detail": "120 simulated days, 3 backtest folds, 14 randomisation draws"},
        },
        "active_runs": sum(1 for r in RUNS.values() if r.status == "running"),
    }


@app.get("/api/catalogue")
def get_catalogue():
    return catalogue()


@app.get("/api/spec")
def get_spec():
    return DATA_SPEC


@app.post("/api/runs")
def start_run(req: RunRequest):
    if req.mode not in ("quick", "full"):
        raise HTTPException(400, "mode must be 'quick' or 'full'")
    if sum(1 for r in RUNS.values() if r.status == "running") >= 2:
        raise HTTPException(429, "two runs are already in flight; wait for one to finish")
    cfg = Config.build(req.mode, req.seed)
    run_id = uuid.uuid4().hex[:12]
    run = Run(run_id, cfg)
    RUNS[run_id] = run
    RUN_ORDER.append(run_id)
    _reap()
    threading.Thread(target=_execute, args=(run,), daemon=True).start()
    return {"run_id": run_id, "mode": cfg.mode, "seed": cfg.seed}


@app.get("/api/runs/{run_id}")
def get_run(run_id: str):
    run = RUNS.get(run_id)
    if not run:
        raise HTTPException(404, "unknown run")
    return {"run_id": run.id, "status": run.status, "error": run.error,
            "mode": run.cfg.mode, "seed": run.cfg.seed, "events": run.snapshot()}


@app.delete("/api/runs/{run_id}")
def drop_run(run_id: str):
    RUNS.pop(run_id, None)
    if run_id in RUN_ORDER:
        RUN_ORDER.remove(run_id)
    return {"ok": True}


@app.get("/api/runs/{run_id}/events")
async def stream(run_id: str, after: int = -1):
    run = RUNS.get(run_id)
    if not run:
        raise HTTPException(404, "unknown run")

    async def gen():
        cursor = after
        idle = 0.0
        while True:
            batch = await asyncio.to_thread(run.wait_for, cursor, 0.5)
            if batch:
                idle = 0.0
                for ev in batch:
                    cursor = ev["seq"]
                    yield f"data: {json.dumps(ev, default=float)}\n\n"
                    if ev["type"] == "run_finished":
                        return
            else:
                idle += 0.5
                yield ": keep-alive\n\n"
                if run.status in ("completed", "failed") and idle > 2:
                    return
                if idle > 900:
                    return

    return StreamingResponse(
        gen(), media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no",
                 "Connection": "keep-alive"},
    )


# ------------------------------------------------- serve the built frontend -
if os.path.isdir(DIST):
    app.mount("/assets", StaticFiles(directory=os.path.join(DIST, "assets")),
              name="assets")

    @app.get("/{full_path:path}")
    def spa(full_path: str):
        candidate = os.path.join(DIST, full_path)
        if full_path and os.path.isfile(candidate):
            return FileResponse(candidate)
        return FileResponse(os.path.join(DIST, "index.html"))
