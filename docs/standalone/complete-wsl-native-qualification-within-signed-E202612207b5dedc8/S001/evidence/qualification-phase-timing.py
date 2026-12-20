"""Timing hooks for an isolated diagnostic copy of the qualification capsule."""

from collections import defaultdict
from contextlib import contextmanager
from functools import wraps
import json
import time
import sys

timings = defaultdict(list)
profile_started = time.monotonic_ns()

def retain_duration(phase, started):
    if len(timings[phase]) < 80:
        timings[phase].append((time.monotonic_ns() - started) // 1_000_000)

def measure(phase, operation):
    @wraps(operation)
    def measured(*args, **kwargs):
        started = time.monotonic_ns()
        try:
            return operation(*args, **kwargs)
        finally:
            retain_duration(phase, started)
    return measured

@contextmanager
def measure_scope(manager):
    started = time.monotonic_ns()
    with manager as scope:
        retain_duration("scope-open", started)
        yield scope

scope_open = open_qualification_scope
control_stage = stage_qualification_control
receive = receive_request

@contextmanager
def open_qualification_scope(*args, **kwargs):
    with measure_scope(scope_open(*args, **kwargs)) as scope:
        yield scope

@contextmanager
def stage_qualification_control(*args, **kwargs):
    started = time.monotonic_ns()
    with control_stage(*args, **kwargs) as staged:
        retain_duration("control-stage", started)
        yield staged

def receive_request(*args, **kwargs):
    started = time.monotonic_ns()
    frame = receive(*args, **kwargs)
    if frame is None:
        retain_duration("request-wait-eof", started)
    if isinstance(frame, dict):
        phase = frame.get("command")
        if phase in {"open", "recheck", "case", "close-actors", "settle", "confirm-export-authority"}:
            retain_duration("request-wait-" + phase, started)
    return frame

for phase, name in (("scope-recheck", "recheck"), ("native-case", "run_case"),
                    ("actor-closure", "close_actors"), ("settlement", "settle")):
    setattr(QualificationScope, name, measure(phase, getattr(QualificationScope, name)))

def report_phase_timings():
    phases = ("control-stage", "request-wait-open", "scope-open", "request-wait-recheck",
              "scope-recheck", "request-wait-case", "native-case", "actor-closure",
              "request-wait-close-actors", "request-wait-settle", "request-wait-eof",
              "request-wait-confirm-export-authority", "settlement")
    summary = {
        phase: {"count": len(timings[phase]), "totalMs": sum(timings[phase]),
                "maxMs": max(timings[phase], default=0)}
        for phase in phases
    }
    retain_duration("total", profile_started)
    summary["totalMs"] = timings["total"][0]
    sys.stderr.write("QUALIFICATION_TIMING " + json.dumps(summary, separators=(",", ":")) + "\n")
