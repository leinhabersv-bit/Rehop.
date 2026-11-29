"""FastAPI entry point for browser tests that need repeatable provider behavior."""

from datetime import timedelta
from functools import partial

from app.main import app as app
from app.routes.journeys import journey_service
from app.simulation.engine import store

journey_service.create = partial(journey_service.create, profiled=False)


@app.post("/test/journeys/{journey_id}/clock-debt")
def seed_clock_debt(journey_id: str):
    with store.lock:
        journey = store.get(journey_id)
        assert journey.last_tick is not None and journey.speed == 20
        journey.last_tick -= timedelta(seconds=46)
    return {"ok": True}
