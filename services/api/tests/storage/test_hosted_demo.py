import re
from datetime import UTC, datetime, timedelta
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from app import main
from app.routes import journeys
from app.simulation import durable
from app.simulation.engine import LOCATIONS
from tests.storage.test_postgres import assert_event_copies, hosted_database  # noqa: F401, F811

postgres_database = hosted_database


@pytest.fixture
def hosted_api(postgres_database, monkeypatch):
    monkeypatch.setattr(main, "HOSTED", True)
    monkeypatch.setattr(journeys, "HOSTED", True)
    monkeypatch.setenv("DEMO_SCENARIOS", "1")
    monkeypatch.setenv("DEMO_LIVE_LLM", "0")
    now = [datetime(2026, 11, 28, tzinfo=UTC)]
    monkeypatch.setattr(durable, "clock_now", lambda: now[0])
    with TestClient(main.app, headers={"X-Ride-Rider": str(uuid4())}) as client:
        yield client, now


def create(client, scenario):
    return client.post(
        "/api/v1/journeys",
        params={"scenario": scenario},
        json={"pickup": LOCATIONS[0].model_dump(), "dropoff": LOCATIONS[1].model_dump()},
    )


def proposal(client, now, scenario):
    response = create(client, scenario)
    assert response.status_code == 201
    assert response.headers["Cache-Control"] == "no-store"
    state = response.json()
    assert re.fullmatch(r"journey_[a-f0-9]{12}", state["id"])
    url = f"/api/v1/journeys/{state['id']}"
    client.post(
        f"{url}/book",
        json={
            "quote_id": state["quotes"][0]["quote_id"],
            "idempotency_key": "initial",
        },
    ).raise_for_status()
    client.post(f"{url}/play", json={"speed": 20}).raise_for_status()
    cursor = 0
    collected = []
    for _ in range(30):
        now[0] += timedelta(milliseconds=250)
        page = client.get(f"{url}/events?since_seq={cursor}").raise_for_status()
        collected.extend(page.json()["events"])
        cursor = page.json()["last_event_seq"]
        snapshot = client.get(url).raise_for_status().json()
        if snapshot["pending_backup"]:
            break
    assert snapshot["pending_backup"], snapshot
    assert collected == client.get(f"{url}/events").json()["events"]
    assert_event_copies(state["id"])
    return url, snapshot, collected


@pytest.mark.parametrize("scenario", ["S03", "S13", "S15", "S17"])
def test_hosted_demo_recovery(hosted_api, scenario):
    client, now = hosted_api
    url, state, events = proposal(client, now, scenario)
    original = state["active_ride_id"]
    if scenario == "S13":
        chat = next(e for e in events if e["type"] == "DRIVER_MESSAGE_CLASSIFIED")
        assert chat["payload"]["signal"]["source"] == "rule_fallback"
    result = (
        client.post(
            f"{url}/rescue/approve",
            json={
                "approved": True,
                "expected_version": state["version"],
                "idempotency_key": "approval",
            },
        )
        .raise_for_status()
        .json()
    )
    if scenario == "S17":
        assert result["state"] == "RECONCILING"
        now[0] += timedelta(milliseconds=250)
        result = client.get(url).raise_for_status().json()
    final_events = client.get(f"{url}/events").raise_for_status().json()["events"]
    if scenario == "S15":
        assert result["state"] == "EXHAUSTED"
        assert result["active_ride_id"] is None
        assert any(e["type"] == "RECOVERY_EXHAUSTED" for e in final_events)
        assert not any(e["type"] == "RECOVERY_SUCCEEDED" for e in final_events)
    else:
        assert result["active_ride_id"] != original
        assert sum(e["type"] == "RIDE_CONFIRMED" for e in final_events) == 2
        assert sum(e["type"] == "RECOVERY_SUCCEEDED" for e in final_events) == 1
    if scenario == "S17":
        assert any(e["type"] == "RECONCILIATION_REQUIRED" for e in final_events)
        assert any(e["type"] == "RECONCILED" for e in final_events)
    assert_event_copies(result["id"])


def test_hosted_demo_gate_and_listing(hosted_api, monkeypatch):
    client, _ = hosted_api
    response = client.get("/api/v1/demo/scenarios")
    assert response.status_code == 200
    assert response.headers["Cache-Control"] == "no-store"
    # The same real middleware must still reject the legacy in-memory runner.
    blocked = client.post("/api/v1/scenarios/S13/run")
    assert blocked.status_code == 404
    assert blocked.json()["error"]["code"] == "ROUTE_UNAVAILABLE"
    assert [item["id"] for item in response.json()] == [
        "S01",
        "S03",
        "S04",
        "S13",
        "S15",
        "S17",
    ]
    assert create(client, "S99").status_code == 422
    assert create(client, "S02").json()["error"]["code"] == "SCENARIO_UNAVAILABLE"
    monkeypatch.setenv("DEMO_SCENARIOS", "0")
    assert [item["id"] for item in client.get("/api/v1/demo/scenarios").json()] == ["S01", "S03"]
    for scenario in ("S04", "S13", "S15", "S17"):
        response = create(client, scenario)
        assert response.status_code == 422
        assert response.json()["error"]["code"] == "SCENARIO_UNAVAILABLE"


def test_s13_proposes_earlier_than_s03(hosted_api):
    client, now = hosted_api
    _, _, stalled = proposal(client, now, "S03")
    client.headers["X-Ride-Rider"] = str(uuid4())
    _, _, chat = proposal(client, now, "S13")

    def approved_at(events):
        return next(e["timestamp"] for e in events if e["type"] == "APPROVAL_REQUIRED")

    assert approved_at(chat) < approved_at(stalled)


@pytest.mark.parametrize("live", [False, True])
def test_s13_saved_llm_mode(hosted_api, monkeypatch, live):
    client, now = hosted_api
    monkeypatch.setenv("DEMO_LIVE_LLM", "1" if live else "0")
    intelligence = journeys.journey_service.intelligence
    original = intelligence.classify_message
    seen = []

    def classify(text, *, offline=False):
        seen.append(offline)
        return original(text, offline=True)  # Tests never call the network.

    monkeypatch.setattr(intelligence, "classify_message", classify)
    url, _, _ = proposal(client, now, "S13")
    with durable.open_ride(url.rsplit("/", 1)[-1]) as session:
        assert session.scripted_demo
        assert session.demo_live_llm == live
    assert seen == [not live]


def test_hosted_demo_owner_and_booking_slot(hosted_api):
    client, now = hosted_api
    url, _, _ = proposal(client, now, "S03")
    second = create(client, "S13").raise_for_status().json()
    denied = client.post(
        f"/api/v1/journeys/{second['id']}/book",
        json={
            "quote_id": second["quotes"][0]["quote_id"],
            "idempotency_key": "second",
        },
    )
    assert denied.status_code == 409
    assert denied.json()["error"]["code"] == "ACTIVE_RIDE_EXISTS"
    client.headers["X-Ride-Rider"] = str(uuid4())
    assert client.post(f"{url}/pause").status_code == 403
    assert client.post(f"/api/v1/journeys/{second['id']}/play", json={"speed": 20}).status_code == 403
    client.headers.pop("X-Ride-Rider")
    assert create(client, "S13").status_code == 428


def test_hosted_practice_is_ride_scoped_and_idempotent(hosted_api, monkeypatch):
    client, _ = hosted_api
    state = create(client, "S03").raise_for_status().json()
    url = f"/api/v1/journeys/{state['id']}"
    booked = (
        client.post(
            f"{url}/book", json={"quote_id": state["quotes"][0]["quote_id"], "idempotency_key": "initial"}
        )
        .raise_for_status()
        .json()
    )
    body = {"action": "pickup", "ride_id": booked["active_ride_id"], "idempotency_key": "practice-pickup"}
    practice = f"{url}/practice"
    monkeypatch.setenv("DEMO_SCENARIOS", "0")
    assert client.post(practice, json=body).status_code == 404
    monkeypatch.setenv("DEMO_SCENARIOS", "1")
    assert client.post(practice, json=body, headers={"X-Ride-Rider": str(uuid4())}).status_code == 403
    assert client.post(practice, json={**body, "ride_id": "another-ride"}).status_code == 409
    assert client.post(practice, json={**body, "action": "dropoff"}).status_code == 409
    arrived = client.post(practice, json=body).raise_for_status().json()
    assert arrived["active_ride"]["state"] == "DRIVER_ARRIVED"
    assert client.post(practice, json=body).raise_for_status().json() == arrived
    events = client.get(f"{url}/events").raise_for_status().json()["events"]
    assert sum(e["type"] == "DRIVER_ARRIVED" for e in events) == 1
