from app.schemas.requests import InjectRequest, JourneyCreate
from app.services.journey_service import JourneyService
from app.simulation.engine import LOCATIONS, Session


def test_deadline_edit_invalidates_old_command_version():
    session = Session(JourneyCreate(pickup=LOCATIONS[0], dropoff=LOCATIONS[1]))
    version = session.version
    JourneyService()._apply_injection(session, InjectRequest(kind="NEED_BY", params={"minutes": 1}))
    assert session.version > version
