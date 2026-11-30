from uuid import uuid4

from fastapi.testclient import TestClient

from app.main import app
from app.simulation.engine import LOCATIONS


def test_demo_listing_and_creation_validation(monkeypatch):
    client = TestClient(app, headers={"X-Ride-Rider": str(uuid4())})
    body = {"pickup": LOCATIONS[0].model_dump(), "dropoff": LOCATIONS[1].model_dump()}
    monkeypatch.delenv("DEMO_SCENARIOS", raising=False)
    assert [item["id"] for item in client.get("/api/v1/demo/scenarios").json()] == ["S01", "S03"]
    for scenario in ("S04", "S13", "S15", "S17", "S02", "RANDOM", "invalid"):
        response = client.post("/api/v1/journeys", params={"scenario": scenario}, json=body)
        assert response.status_code == 422
        assert response.json()["error"]["code"] == "SCENARIO_UNAVAILABLE"
    monkeypatch.setenv("DEMO_SCENARIOS", "1")
    listing = client.get("/api/v1/demo/scenarios").json()
    assert [item["id"] for item in listing] == ["S01", "S03", "S04", "S13", "S15", "S17"]
    assert all(set(item) == {"id", "title", "one_line_description"} for item in listing)
    for scenario in ("S04", "S13", "S15", "S17"):
        journey = client.post("/api/v1/journeys", params={"scenario": scenario}, json=body)
        assert journey.status_code == 201
        assert journey.json()["scenario"] == scenario
    client.headers.pop("X-Ride-Rider")
    for scenario in ("S04", "S13"):
        assert client.post("/api/v1/journeys", params={"scenario": scenario}, json=body).status_code == 428
