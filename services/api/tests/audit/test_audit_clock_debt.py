from datetime import UTC, datetime, timedelta
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from app.main import app


@pytest.mark.parametrize("control", ["pause", "play"])
def test_control_preserves_overdue_ticks(monkeypatch, control):
    from app.simulation import durable

    now = datetime(2026, 11, 25, tzinfo=UTC)
    monkeypatch.setattr(durable, "clock_now", lambda: now)
    client = TestClient(app, headers={"X-Ride-Rider": str(uuid4())})
    journey = client.post("/api/v1/scenarios/S03/run").raise_for_status().json()
    url = f"/api/v1/journeys/{journey['id']}"
    client.post(f"{url}/play", json={"speed": 20}).raise_for_status()
    now += timedelta(seconds=46)  # 184 ticks due at 20x.
    result = client.post(f"{url}/{control}", json={"speed": 1})
    assert result.status_code == 409
    assert result.json()["error"]["code"] == "PLAYBACK_CATCHING_UP"
    client.post(f"{url}/{control}", json={"speed": 1}).raise_for_status()
    events = client.get(f"{url}/events").raise_for_status().json()["events"]
    assert sum(e["type"] == "TELEMETRY_UPDATED" for e in events) == 184
