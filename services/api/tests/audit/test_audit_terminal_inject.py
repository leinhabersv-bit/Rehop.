import pytest

from app.domain.errors import SimulationError
from app.schemas.requests import InjectRequest, JourneyCreate
from app.services.journey_service import JourneyService
from app.simulation.engine import LOCATIONS, Session


def test_cancelled_journey_rejects_deadline_injection():
    session = Session(JourneyCreate(pickup=LOCATIONS[0], dropoff=LOCATIONS[1]))
    session.cancel("stop")
    before = session.snapshot()
    with pytest.raises(SimulationError, match="terminal"):
        JourneyService()._apply_injection(session, InjectRequest(kind="NEED_BY", params={"minutes": 1}))
    assert session.snapshot() == before
