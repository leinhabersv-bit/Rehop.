from __future__ import annotations

import os
import re
from typing import Annotated
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, Header, Query, Response
from pydantic import BaseModel

from app.intelligence.interface import DefaultIntelligence
from app.schemas.domain import PlaybackState
from app.schemas.enums import Provider
from app.schemas.errors import ErrorEnvelope, HTTPValidationError, SimulationError
from app.schemas.requests import (
    ActionRequest,
    ApprovalRequest,
    BookRequest,
    DriverMessageRequest,
    InjectRequest,
    JourneyCreate,
    ParseIntentRequest,
    PlayRequest,
    PracticeRequest,
    QuoteRequest,
    RecoveryPolicy,
    TickRequest,
)
from app.services.journey_service import JourneyService
from app.simulation.durable import HOSTED, open_ride
from app.simulation.engine import LOCATIONS, RANDOM_SCENARIO, SCENARIOS, store
from app.simulation.scenarios import SCRIPTS, script_for
from app.simulation.trip_duration import destination_playback

ERROR_RESPONSES = {
    409: {
        "model": ErrorEnvelope,
        "description": "Journey state, version, booking slot or policy conflicts with this action.",
    },
    422: {
        "model": ErrorEnvelope | HTTPValidationError,
        "description": "Invalid request or simulation parameters.",
    },
    404: {"model": ErrorEnvelope, "description": "Journey or development route unavailable."},
    503: {
        "model": ErrorEnvelope,
        "description": "Hosted storage unavailable.",
        "x-error-codes": ["STORAGE_UNAVAILABLE"],
    },
}
static_router = APIRouter(prefix="/api/v1", tags=["RideRescue simulation"])
router = APIRouter(responses=ERROR_RESPONSES, prefix="/api/v1", tags=["RideRescue simulation"])
journey_service = JourneyService()
intelligence = DefaultIntelligence()
IDEMPOTENCY_ERRORS = {
    409: {
        "model": ErrorEnvelope,
        "description": "The action conflicts with the current journey or reuses an idempotency key.",
        "x-error-codes": ["IDEMPOTENCY_KEY_REUSED"],
    }
}


OWNER_ERRORS = {
    403: {"model": ErrorEnvelope, "x-error-codes": ["JOURNEY_NOT_OWNED"]},
    428: {"model": ErrorEnvelope, "x-error-codes": ["RIDER_REQUIRED"]},
}


def required_rider(x_ride_rider: Annotated[UUID | None, Header()] = None) -> str:
    if x_ride_rider is None:
        raise SimulationError("RIDER_REQUIRED", "Rider header required.", status=428)
    return str(x_ride_rider)


@router.post("/intent/parse")
def parse_intent(req: ParseIntentRequest):
    return intelligence.parse_intent(req.text, LOCATIONS).model_dump(mode="json")


@router.post("/journeys/{journey_id}/driver-message", responses=IDEMPOTENCY_ERRORS)
def driver_message(journey_id: str, req: DriverMessageRequest):
    return journey_service.driver_message(journey_id, req.text, req.idempotency_key).model_dump(mode="json")


@static_router.get("/locations")
def locations():
    return {"locations": [location.model_dump(mode="json") for location in LOCATIONS], "is_simulated": True}


@router.post("/quotes")
def get_quotes(req: QuoteRequest):
    # Quote previews are created from the journey. Use POST /journeys first
    # so quote IDs remain authoritative through booking.
    journey = journey_service.create(JourneyCreate(pickup=req.pickup, dropoff=req.dropoff))
    return {
        "journey_id": journey.id,
        "quotes": [quote.model_dump(mode="json") for quote in journey.quotes],
        "is_simulated": True,
    }


DEMO_SCENARIOS = {
    "S01": "Profile-driven ordinary pickup with fictional providers.",
    "S03": "A stalled driver leads to a rider-approved replacement.",
    "S04": "A confirmed driver cancellation triggers automatic rebooking.",
    "S13": "A driver's cancellation request adds an advisory risk signal.",
    "S15": "Replacement attempts fail after cancellation, ending visibly exhausted.",
    "S17": "An unknown cancellation is verified before replacement booking.",
}


def enabled_demo_scenarios() -> dict[str, str]:
    return {
        key: value
        for key, value in DEMO_SCENARIOS.items()
        if key in {"S01", "S03"} or os.getenv("DEMO_SCENARIOS") == "1"
    }


class DemoScenario(BaseModel):
    id: str
    title: str
    one_line_description: str


@static_router.get("/demo/scenarios", response_model=list[DemoScenario])
def demo_scenarios():
    return [
        DemoScenario(id=key, title=script_for(key).name, one_line_description=value)
        for key, value in enabled_demo_scenarios().items()
    ]


@router.post(
    "/journeys",
    status_code=201,
    responses={
        **OWNER_ERRORS,
        422: {**ERROR_RESPONSES[422], "x-error-codes": ["SCENARIO_UNAVAILABLE", "INVALID_PICKUP_DEADLINE"]},
    },
)
def create_journey(
    req: JourneyCreate,
    scenario: Annotated[
        str,
        Query(
            description="Simulated pickup behavior. S04/S13/S15/S17 require DEMO_SCENARIOS=1.",
            json_schema_extra={"enum": list(DEMO_SCENARIOS)},
        ),
    ] = "S01",
    x_ride_rider: Annotated[UUID | None, Header()] = None,
):
    if scenario not in enabled_demo_scenarios():
        raise SimulationError(
            "SCENARIO_UNAVAILABLE",
            "Scenario is unsupported or disabled. See /api/v1/demo/scenarios.",
            status=422,
        )
    scripted_demo = scenario not in {"S01", "S03"}
    rider_id = str(x_ride_rider) if x_ride_rider else None
    if scripted_demo and rider_id is None:
        raise SimulationError(
            "RIDER_REQUIRED", "Demo creation requires the booking rider header.", status=428
        )
    return (
        journey_service.create(req, scenario=scenario, rider_id=rider_id, scripted_demo=scripted_demo)
        .snapshot()
        .model_dump(mode="json")
    )


@router.get(
    "/journeys/{journey_id}",
    description=(
        "Returns the journey snapshot. Newly boarded rides include boarded_at, "
        "arrives_at, and destination_speed. After a destination speed change, "
        "destination_started_at is the effective route playback origin and boarded_at "
        "retains the original boarding timestamp."
    ),
)
def get_journey(journey_id: str):
    with open_ride(journey_id) as journey:
        return journey.snapshot().model_dump(mode="json")


@router.post(
    "/journeys/{journey_id}/book",
    description="A browser can book another ride after its current pickup journey ends.",
    responses={
        **OWNER_ERRORS,
        428: {
            "model": ErrorEnvelope,
            "description": "Rider header required in hosted mode.",
            "x-error-codes": ["RIDER_REQUIRED"],
        },
        409: {**IDEMPOTENCY_ERRORS[409], "x-error-codes": ["IDEMPOTENCY_KEY_REUSED", "BOOKING_FAILED"]},
    },
)
def book(
    journey_id: str,
    req: BookRequest,
    x_ride_rider: Annotated[UUID | None, Header()] = None,
    x_ride_recent: Annotated[str, Header(max_length=167)] = "",
):
    if HOSTED and x_ride_rider is None:
        raise SimulationError(
            "RIDER_REQUIRED",
            "Reload the booking page before booking a ride.",
            status=428,
        )
    recent_ids = tuple(
        recent_id
        for recent_id in x_ride_recent.split(",")[:8]
        if re.fullmatch(r"journey_[a-f0-9]{12}", recent_id)
    )
    rider_id = str(x_ride_rider) if x_ride_rider else None
    return journey_service.book(
        journey_id,
        req.quote_id,
        req.idempotency_key,
        expected_version=req.expected_version,
        rider_id=rider_id,
        recent_ids=recent_ids,
    ).model_dump(mode="json")


EVENT_ETAG = {"ETag": {"schema": {"type": "string"}, "description": "Validator for this event cursor."}}


@router.get(
    "/journeys/{journey_id}/events",
    responses={
        200: {"headers": EVENT_ETAG},
        304: {"description": "No change since the supplied validator.", "headers": EVENT_ETAG},
    },
)
def events(
    journey_id: str,
    response: Response,
    since_seq: int = 0,
    if_none_match: Annotated[str | None, Header()] = None,
):
    with open_ride(journey_id) as journey:
        last_seq = journey.last_seq()
        etag = f'"{journey.id}:{since_seq}:{last_seq}"'
        headers = {"ETag": etag, "Cache-Control": "private, no-cache"}
        if if_none_match and any(
            tag.strip().removeprefix("W/") in {"*", etag} for tag in if_none_match.split(",")
        ):
            return Response(status_code=304, headers=headers)
        response.headers.update(headers)
        return {
            "journey_id": journey.id,
            "events": [e.model_dump(mode="json") for e in journey.list_events(since_seq)],
            "last_event_seq": last_seq,
        }


@router.post(
    "/journeys/{journey_id}/play",
    description=(
        "Sets the simulated pickup speed or, for a boarded trip with a future arrival, "
        "changes destination speed while preserving completed route progress."
    ),
    responses={
        **OWNER_ERRORS,
        409: {
            "model": ErrorEnvelope,
            "description": "Destination playback unavailable or pickup playback catching up.",
            "x-error-codes": ["DESTINATION_PLAYBACK_UNAVAILABLE", "PLAYBACK_CATCHING_UP"],
        },
    },
)
def play(
    journey_id: str, req: PlayRequest, rider_id: Annotated[str, Depends(required_rider)]
) -> PlaybackState:
    return journey_service.play(journey_id, req.speed, rider_id=rider_id)


@router.post(
    "/journeys/{journey_id}/pause",
    responses={**OWNER_ERRORS, 409: {"model": ErrorEnvelope, "x-error-codes": ["PLAYBACK_CATCHING_UP"]}},
)
def pause(journey_id: str, rider_id: Annotated[str, Depends(required_rider)]) -> PlaybackState:
    return journey_service.pause(journey_id, rider_id=rider_id)


@router.post(
    "/sim/journeys/{journey_id}/inject",
    responses={
        **OWNER_ERRORS,
        404: {
            "model": ErrorEnvelope,
            "description": "Simulation development endpoint disabled or journey missing.",
        },
        409: IDEMPOTENCY_ERRORS[409],
    },
)
def inject(journey_id: str, req: InjectRequest, rider_id: Annotated[str, Depends(required_rider)]):
    return journey_service.inject(journey_id, req, rider_id=rider_id).model_dump(mode="json")


@router.post("/journeys/{journey_id}/rescue/approve", responses=IDEMPOTENCY_ERRORS)
def approve(journey_id: str, req: ApprovalRequest):
    return journey_service.approve_switch(
        journey_id,
        req.approved,
        req.idempotency_key,
        expected_version=req.expected_version,
    ).model_dump(mode="json")


@router.post("/journeys/{journey_id}/cancel", responses=IDEMPOTENCY_ERRORS)
def cancel(journey_id: str, req: ActionRequest):
    return journey_service.cancel(
        journey_id,
        req.idempotency_key,
        expected_version=req.expected_version,
    ).model_dump(mode="json")


@router.post(
    "/journeys/{journey_id}/pickup/confirm",
    description=(
        "Confirms boarding and returns the journey snapshot with boarded_at and "
        "arrives_at set. Retrying preserves both timestamps."
    ),
    responses=IDEMPOTENCY_ERRORS,
)
def confirm_pickup(journey_id: str, req: ActionRequest):
    return journey_service.confirm_pickup(
        journey_id,
        req.idempotency_key,
        expected_version=req.expected_version,
        trip_duration=destination_playback,
    ).model_dump(mode="json")


@router.post(
    "/journeys/{journey_id}/practice",
    description="Apply a ride-scoped simulation control when hosted demos are enabled.",
    responses={
        **OWNER_ERRORS,
        404: {**ERROR_RESPONSES[404], "x-error-codes": ["JOURNEY_NOT_FOUND", "ROUTE_UNAVAILABLE"]},
        409: {
            **IDEMPOTENCY_ERRORS[409],
            "x-error-codes": ["IDEMPOTENCY_KEY_REUSED", "INVALID_STATE", "STALE_JOURNEY_VERSION"],
        },
    },
)
def practice(journey_id: str, req: PracticeRequest, rider_id: Annotated[str, Depends(required_rider)]):
    if os.getenv("DEMO_SCENARIOS") != "1":
        raise SimulationError("ROUTE_UNAVAILABLE", "Practice controls are unavailable.", status=404)
    return journey_service.practice(journey_id, req, rider_id=rider_id).model_dump(mode="json")


@router.post("/journeys/{journey_id}/tick", description="Development-only simulated clock advancement")
def tick_journey(journey_id: str, req: TickRequest):
    return journey_service.tick(journey_id, req.steps).model_dump(mode="json")


@router.get("/scenarios")
def scenarios():
    available = {**SCENARIOS, RANDOM_SCENARIO: "Randomized pickup"}
    return {"scenarios": [{"id": sid, "name": name} for sid, name in available.items()], "is_simulated": True}


@router.post(
    "/scenarios/{scenario_id}/run",
    responses={409: {"model": ErrorEnvelope, "x-error-codes": ["ACTIVE_RIDE_EXISTS"]}},
)
def run_scenario(scenario_id: str, seed: int = 2026, x_ride_rider: Annotated[UUID | None, Header()] = None):
    if scenario_id not in SCRIPTS:
        raise SimulationError("SCENARIO_NOT_FOUND", "Unknown simulator scenario.", status=404)
    with store.lock:
        script = script_for(scenario_id)
        policy = RecoveryPolicy(
            auto_rebook_on_confirmed_driver_cancel=script.auto_rebook,
            max_total_fare_inr=script.fare_cap,
        )
        request = JourneyCreate(pickup=LOCATIONS[0], dropoff=LOCATIONS[1], policy=policy)
        for injection in script.injections_for("NEED_BY"):
            from datetime import timedelta

            from app.simulation.engine import BASE_TIME

            request.need_by = BASE_TIME + timedelta(minutes=injection.params["minutes"])
        journey = store.create(request, scenario=scenario_id, seed=seed, deterministic=True)
        # Only API-started demo runs can opt out of offline classification.
        journey.owner_rider_id = str(x_ride_rider or uuid4())
        journey.demo_live_llm = os.getenv("DEMO_LIVE_LLM") == "1"
        if script.auto_book:
            primary = next(q for q in journey.quotes if q.provider == Provider.PROVIDER_A)
            journey_service.book(
                journey.id,
                primary.quote_id,
                f"scenario_initial_{scenario_id}",
                rider_id=journey.owner_rider_id,
            )
        store.last_scenario[scenario_id] = journey.id
        return journey.snapshot().model_dump(mode="json")


@router.post("/scenarios/{scenario_id}/tick")
def tick_scenario(scenario_id: str, req: TickRequest):
    with store.lock:
        journey_id = store.last_scenario.get(scenario_id)
        if not journey_id:
            raise SimulationError("SCENARIO_NOT_STARTED", "Start this scenario before ticking.", status=404)
        return journey_service.tick(journey_id, req.steps).model_dump(mode="json")
