# Run, verify and deploy


RideRescue is a simulated pickup-recovery service that monitors progress and asks the rider before switching an active ride. Provider A–D, positions, fares and outcomes are fictional, and success means pickup confirmed.

```mermaid
flowchart TD
    UI[Next.js rider app] -->|REST commands| Routes[FastAPI routes]
    UI -->|poll events every 1–2 seconds, cursor and ETag| Routes
    Routes --> Clock[Catch-up clock under journey lock]
    Clock --> Service[JourneyService]
    Routes --> Service
    Service --> Recovery[RecoveryExecutor]
    Service --> Simulation[DriverSim and simulated providers A–D]
    Service --> Intelligence[IntelligencePort: features, risk, pure policy, advisory LLM]
    Recovery --> Simulation
    Service --> Storage[Event and idempotency stores]
    Storage --> Memory[Local memory]
    Storage --> PG[Hosted Postgres payload, events and booking slots]
```

## Run with Docker

From the repository root, use `docker compose up --build`. Open http://localhost:3000 and http://localhost:8000/health. Docker is unavailable on the documentation author's machine, so this command remains unverified.

Compose applies services/api/deploy/schema.sql on the first Postgres volume initialization. It uses Postgres through DATABASE_URL with REHOP_HOSTED=1 and enables inject with SIM_DEV_ENDPOINTS=1. The legacy /scenarios run/tick routes remain local-only. Set DEMO_SCENARIOS=1 on the API to enable S04/S13/S15/S17 through normal journey creation. S03 is always available through that path. See docs/demo-runbook.md for the hosted flow. Reusing an existing Postgres volume requires applying additive schema updates separately. The Compose password is a local demo credential.

## Run without Docker

Run these from the repository root in Bash. The commands assume the existing virtual environment and installed dependencies.

```bash
source services/api/.venv/bin/activate
cd services/api
python -m uvicorn app.main:app --host 127.0.0.1 --port 18015
```

In a second terminal, the verified frontend commands are:

```bash
cd apps/web
npm run lint
npm test
./node_modules/.bin/tsc --noEmit --incremental false
npm run build
```

For interactive use, set NEXT_PUBLIC_API_BASE_URL to the API origin before building, then run `npm run start`. That start command and browser flow were not verified during P15. Set CORS_ORIGINS to the actual frontend origin. To create a new environment, use `python -m venv services/api/.venv`, activate it, then `python -m pip install -r services/api/requirements-dev.txt -r eval/requirements.txt`. Environment creation and installation were not rerun during P15.

PowerShell equivalents below are provided for Windows and remain unverified on macOS:

```powershell
. services/api/.venv/Scripts/Activate.ps1
$env:SIM_DEV_ENDPOINTS = "1"
cd services/api
python -m uvicorn app.main:app --host 127.0.0.1 --port 18015
```

## Verify and evaluate

From the root in Bash with the environment activated:

```bash
services/api/scripts/check.sh
services/api/scripts/check.sh --all
cd services/api
TEST_DATABASE_URL="postgresql://$(whoami)@localhost:5432/rehop_test" python -m pytest -q tests/storage/test_postgres.py
```

Return to the repository root for evaluation:

```bash
python -m eval.run_benchmark --trips 50 --seed 2026 --split 0.5
env -u LLM_API_KEY -u OPENAI_API_KEY python -m eval.llm_eval --set all
```

Both evaluators overwrite eval/results. The 50-trip command is a smoke check. The published headline uses 500 trips, seed 2026, split 0.5. The full 500-trip command was not rerun in P15. LLM evaluation without credentials reports fallback accuracy only. With credentials it paces requests, reports answered-case accuracy and fallback reasons, and can incur API charges.

The /health endpoint reports configured LLM mode. A configured key does not establish endpoint availability, and individual calls can still fall back. It reports the selected store without performing a database readiness query.

## Environment

The checked-in .env.example contains placeholders. Bash and PowerShell do not automatically load it. Compose reads interpolation variables from a root .env file. Vercel variables are configured separately for API and web projects.

| Variable | Purpose / default |
|---|---|
| DATABASE_URL | Postgres URL, required in hosted mode |
| REHOP_HOSTED / VERCEL | Either equals 1 to enable hosted persistence and route restrictions |
| SIM_DEV_ENDPOINTS | 1 enables inject, default disabled |
| CORS_ORIGINS | Allowed web origins, default http://localhost:3000 |
| GIT_SHA | Health commit label, default dev |
| LLM_API_BASE | OpenAI-compatible base, default https://api.openai.com/v1 |
| LLM_API_KEY / OPENAI_API_KEY | Optional secret, first takes precedence |
| LLM_MODEL | Model identifier, default gpt-4o-mini |
| LLM_TIMEOUT_S | Request timeout, default 4 seconds |
| DEMO_SCENARIOS | 1 exposes S04/S13/S15/S17 through normal creation and the demo selector endpoint |
| DEMO_LIVE_LLM | 1 enables live LLM for API-started scripts, default offline |
| TEST_DATABASE_URL | Disposable Postgres database for opt-in tests |
| REHOP_ROUTE_ESTIMATE_URL | Optional route-duration service |
| NEXT_PUBLIC_API_BASE_URL | Web build-time API URL, default http://localhost:8000 |
| GOOGLE_MAPS_SERVER_KEY / NEXT_PUBLIC_GOOGLE_MAPS_API_KEY | Optional web server/browser map credentials |
| REHOP_PHOTON_URL / REHOP_OSRM_URL | Optional map proxy geocoder/route endpoints |
| NEXT_PUBLIC_REHOP_MAP_TILES | Optional browser tile URL template |
| UPDATE_GOLDEN | Explicit fixture maintenance only |
| REHOP_TEST_WEB / REHOP_TEST_API | Browser test external server URLs |
| CI | Build/test automation flag |

## Safety and real integration

Only one active ride is allowed per journey and browser rider. An active ride switch needs explicit approval and confirmed cancellation before a replacement confirm. Automatic replacement after confirmed driver cancellation requires opt-in and respects fare, fee and attempt limits. Unknown provider outcomes enter reconciliation. Rescue stops after pickup, rider cancellation or exhaustion. Stale GPS produces uncertainty. Driver chat is untrusted advisory input, and the language model never authorizes booking or cancellation.

Play, pause and inject require X-Ride-Rider matching the recorded booking rider. Missing identity returns 428, mismatched or legacy ownerless journeys return 403. This browser identity is not account authentication. Poll /api/v1/journeys/{id}/events?since_seq= every 1–2 seconds, retain the cursor and ETag, and leave the cursor unchanged on 304. Retry PLAYBACK_CATCHING_UP controls after 1.5 seconds, up to five times.

For real integration, replace the local adapter implementation with an onboarded ONDC/Beckn participant implementing search/select/init/confirm/cancel/status/track, authenticated callbacks, verified cancellation and production reconciliation. Formal onboarding and provider-specific authorization are required. See docs/ondc-beckn-path.md. Current provider methods execute locally.

## Published evidence and limitations

Documentation checked on 28 November 2026. These are simulated held-out results copied from eval/results/benchmark.md, with 95% bootstrap confidence intervals. Tuning seeds 2026–2275 informed calibration only. Headline seeds are 2276–2525. Risk and decision thresholds were not tuned.

| Simulated strategy | Pickup success, 95% CI | Deadline met, 95% CI |
|---|---|---|
| B0, wait and manually rebook after 180 seconds | 82.0% (77.6–86.4%) | 61.6% (55.6–67.2%) |
| B1, simple stationary rule | 92.8% (89.2–95.6%) | 70.4% (64.8–76.0%) |
| B2, RideRescue | 95.2% (92.4–97.6%) | 79.6% (74.4–84.4%) |

Temporary stops are slightly worse under RideRescue than no recovery. Both achieved 94% pickup success, but deadline success was 78% versus 82%. Provider profiles, family shares, deadlines and simulated rider approvals are assumptions. The three strategies recorded zero duplicate active bookings, over-cap bookings and post-stop actions in this run.

The 41 held-out hand-written driver messages scored 56.1% for rules and 80.5% for gemini-3.5-flash-lite overall, including fallbacks, in eval/results/llm_eval.md. This small synthetic set has no reported confidence interval and does not establish real-world language accuracy. API availability, latency and model changes affect live results.

Hosted catch-up processes at most 180 ticks per request and carries debt forward. Postgres polling still restores the full journey. Optional WebSockets need reconnects and provide no durable background worker. See docs/audit-2026-11.md and docs/claims-and-limitations.md for remaining limitations.

Hosted demo selector contract and the create → book → play → poll → approve flow are documented in docs/backend-events.md. GET /api/v1/demo/scenarios returns enabled choices. POST /api/v1/journeys?scenario=S13 requires the booking rider header and returns the ordinary journey response. Disabled or invalid choices return 422 SCENARIO_UNAVAILABLE.

## Cloud deployment


Deploy `apps/web` and `services/api` as separate Vercel projects. Set the web
project's build variable `NEXT_PUBLIC_API_BASE_URL=/ride-api`.
The journey screen polls the API for live events. Connect a database to the API project as
`DATABASE_URL` and apply `services/api/deploy/schema.sql` before sending traffic.
Cloud tracking reads saved journeys and advances the simulated clock from the
time of the last update. Local development uses the in-memory engine and the same event polling flow. Set `REHOP_ROUTE_ESTIMATE_URL` on the API project to the public
website's `/api/maps` endpoint. Boarding uses that endpoint once to set the
simulated arrival deadline. The browser's booking slot stays occupied until
that deadline. Local development and map outages use a distance-based
playback duration.

For the existing Cloudflare Pages project, copy `deploy/pages-config.toml` as
`wrangler.toml` into a staging directory and
`deploy/pages-worker.mjs` into its `public` directory as `_worker.js`. Deploy the
staging directory with Wrangler. The worker routes the website and map requests
to the web project, and `/ride-api` to the API project.

Before sharing, open the Pages URL and check ride planning, route estimates,
and pickup progress on a simulated booking.

