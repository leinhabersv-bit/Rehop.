"""RideRescue simulation API. No live commercial ride integrations."""

import asyncio
import os
import re
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager, suppress

from fastapi import FastAPI, Request, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from starlette.concurrency import run_in_threadpool

from app.routes.journeys import router, static_router
from app.schemas.errors import ErrorEnvelope, ErrorPayload, SimulationError
from app.simulation.durable import HOSTED, clock_now, journey_clock, open_ride, tracking
from app.simulation.engine import store


def advance_rider_pickups() -> None:
    with store.lock:
        now = clock_now()
        for journey in store.sessions.values():
            if tracking(journey):
                with journey_clock(journey, journey.last_tick, now):
                    pass


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    if HOSTED:
        yield
        return

    async def run_clock() -> None:
        while True:
            await asyncio.sleep(1)
            await run_in_threadpool(advance_rider_pickups)

    clock = asyncio.create_task(run_clock())
    try:
        yield
    finally:
        clock.cancel()
        with suppress(asyncio.CancelledError):
            await clock


app = FastAPI(
    title="RideRescue Simulation API",
    version="0.1.0",
    description="Synthetic cab-provider simulation for a hackathon. No real bookings.",
    lifespan=lifespan,
)
origins = [o.strip() for o in os.getenv("CORS_ORIGINS", "http://localhost:3000").split(",") if o.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["ETag"],
)
app.include_router(static_router)
app.include_router(router)

public_api = {
    "GET": re.compile(
        r"/(?:health|api/v1/(?:locations|demo/scenarios|journeys/journey_[a-f0-9]{12}(?:/events)?))"
    ),
    "POST": re.compile(
        r"/api/v1/(?:intent/parse|journeys(?:/journey_[a-f0-9]{12}/"
        r"(?:book|cancel|rescue/approve|pickup/confirm|driver-message|play|pause|practice))?"
        r"|sim/journeys/journey_[a-f0-9]{12}/inject)"
    ),
}
inject_path = re.compile(r"/api/v1/sim/journeys/[^/]+/inject/?")


@app.middleware("http")
async def public_routes(request: Request, call_next):
    method = (
        request.headers.get("Access-Control-Request-Method", "")
        if request.method == "OPTIONS"
        else request.method
    )
    path = request.url.path
    if method == "POST" and inject_path.fullmatch(path) and os.getenv("SIM_DEV_ENDPOINTS") != "1":
        return JSONResponse(
            {"error": {"code": "ROUTE_UNAVAILABLE", "message": "Route unavailable.", "retryable": False}},
            status_code=404,
        )
    if HOSTED:
        pattern = public_api.get(method)
        if not pattern or not pattern.fullmatch(path):
            return JSONResponse(
                {"error": {"code": "ROUTE_UNAVAILABLE", "message": "Route unavailable.", "retryable": False}},
                status_code=404,
            )
    response = await call_next(request)
    if HOSTED:
        response.headers.setdefault("Cache-Control", "no-store")
    return response


@app.exception_handler(SimulationError)
async def simulation_error_handler(request: Request, exc: SimulationError):
    return JSONResponse(
        status_code=exc.status,
        content=ErrorEnvelope(
            error=ErrorPayload(code=exc.code, message=str(exc), retryable=exc.retryable)
        ).model_dump(mode="json"),
    )


class HealthStatus(BaseModel):
    status: str
    version: str
    git_commit: str
    store_type: str
    llm_mode: str
    simulation_only: bool


@app.get("/health", response_model=HealthStatus)
def health():
    return HealthStatus(
        status="ok",
        version=app.version,
        git_commit=os.getenv("GIT_SHA", "dev"),
        store_type="postgres" if HOSTED else "memory",
        llm_mode="llm" if os.getenv("LLM_API_KEY") or os.getenv("OPENAI_API_KEY") else "rule_fallback",
        simulation_only=True,
    )


@app.websocket("/ws/journeys/{journey_id}")
async def journey_stream(websocket: WebSocket, journey_id: str):
    def pending_events(after_seq: int):
        with open_ride(journey_id) as journey:
            return journey.list_events(after_seq)

    await websocket.accept()
    try:
        try:
            last_seq = max(0, int(websocket.query_params.get("since_seq", "0")))
        except ValueError:
            await websocket.close(code=4400)
            return
        loop = asyncio.get_running_loop()
        next_ping = loop.time() + 15
        while True:
            pending = await run_in_threadpool(pending_events, last_seq)
            for event in pending:
                await websocket.send_json(event.model_dump(mode="json"))
                last_seq = event.seq
            if loop.time() >= next_ping:
                await websocket.send_json({"type": "PING"})
                next_ping = loop.time() + 15
            try:
                message = await asyncio.wait_for(websocket.receive(), timeout=1)
            except TimeoutError:
                continue
            if message["type"] == "websocket.disconnect":
                return
    except (WebSocketDisconnect, asyncio.CancelledError):
        return
    except SimulationError:
        await websocket.close(code=4404)


# Domain failures may also be replayed from stored idempotency responses.
app.openapi()["x-simulation-errors"] = {
    "ACTIVE_RIDE_EXISTS": 409,
    "BOOKING_FAILED": 409,
    "BOOKING_UNCONFIRMED": 409,
    "CANCEL_UNCONFIRMED": 409,
    "DESTINATION_PLAYBACK_UNAVAILABLE": 409,
    "IDEMPOTENCY_KEY_REUSED": 409,
    "INVALID_INJECTION": 422,
    "INVALID_PICKUP_DEADLINE": 422,
    "INVALID_STATE": 409,
    "JOURNEY_NOT_FOUND": 404,
    "JOURNEY_NOT_OWNED": 403,
    "PLAYBACK_CATCHING_UP": 409,
    "POLICY_FARE_LIMIT": 409,
    "QUOTE_EXPIRED": 409,
    "QUOTE_NOT_FOUND": 409,
    "RIDER_REQUIRED": 428,
    "ROUTE_UNAVAILABLE": 404,
    "SCENARIO_NOT_FOUND": 404,
    "SCENARIO_UNAVAILABLE": 422,
    "SCENARIO_NOT_STARTED": 404,
    "STALE_JOURNEY_VERSION": 409,
    "STORAGE_UNAVAILABLE": 503,
}
