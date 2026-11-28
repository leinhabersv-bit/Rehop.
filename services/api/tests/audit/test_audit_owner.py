from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.schemas.requests import JourneyCreate
from app.simulation.engine import LOCATIONS, store


@pytest.mark.parametrize("operation", ["play", "pause", "inject"])
@pytest.mark.parametrize("case,status", [("missing", 428), ("different", 403), ("legacy", 403)])
def test_owner_guard(operation, case, status, monkeypatch):
    monkeypatch.setenv("SIM_DEV_ENDPOINTS", "1")
    journey = store.create(JourneyCreate(pickup=LOCATIONS[0], dropoff=LOCATIONS[1]))
    owner = str(uuid4())
    if case != "legacy":
        journey.owner_rider_id = owner
    headers = {} if case == "missing" else {"X-Ride-Rider": str(uuid4())}
    base = "/api/v1/sim" if operation == "inject" else "/api/v1"
    body = {"kind": "NEED_BY", "params": {"minutes": 2}} if operation == "inject" else {"speed": 2}
    response = TestClient(app).post(f"{base}/journeys/{journey.id}/{operation}", headers=headers, json=body)
    assert response.status_code == status
    assert response.json()["error"]["code"] == ("RIDER_REQUIRED" if status == 428 else "JOURNEY_NOT_OWNED")
