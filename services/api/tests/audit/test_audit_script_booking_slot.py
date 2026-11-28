from uuid import uuid4

from fastapi.testclient import TestClient

from app.main import app


def test_scripted_auto_book_respects_rider_booking_slot():
    client = TestClient(app, headers={"X-Ride-Rider": str(uuid4())})
    client.post("/api/v1/scenarios/S03/run").raise_for_status()
    second = client.post("/api/v1/scenarios/S03/run")
    assert second.status_code == 409
    assert second.json()["error"]["code"] == "ACTIVE_RIDE_EXISTS"
