"""FastAPI entry point for browser tests that need repeatable provider behavior."""

from datetime import timedelta
from functools import partial

from app.main import app as app
from app.routes.journeys import journey_service
from app.schemas.domain import PlaybackState
from app.schemas.requests import PlaybackSpeed
from app.simulation.engine import store

journey_service.create = partial(journey_service.create, profiled=False)
play = journey_service.play
deferred_debt: set[str] = set()


def play_with_test_clock(journey_id: str, speed: PlaybackSpeed, *, rider_id: str) -> PlaybackState:
    with store.lock:
        if journey_id in deferred_debt:
            deferred_debt.remove(journey_id)
            journey = store.get(journey_id)
            assert journey.last_tick is not None
            journey.last_tick -= timedelta(seconds=46)
        return play(journey_id, speed, rider_id=rider_id)


journey_service.play = play_with_test_clock


@app.post("/test/journeys/{journey_id}/clock-debt")
def seed_clock_debt(journey_id: str):
    with store.lock:
        journey = store.get(journey_id)
        assert journey.last_tick is not None and journey.speed == 20
        # Seed under the playback lock so ordinary polling cannot spend the debt first.
        deferred_debt.add(journey_id)
    return {"ok": True}
