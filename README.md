# RIDE & SEEK

**Your ride. No interruptions.**

A **simulation-first AI ride-recovery hackathon project**. RIDE & SEEK monitors pickup progress, asks before switching an active ride, and automatically books the best available replacement after a confirmed driver cancellation within the rider’s limits. It then monitors the replacement. Some internal modules and published contracts retain the original RideRescue name.

> **All providers, rides, fares, locations and telemetry are simulated.** Provider A–D are synthetic adapters. All bookings, cancellations, and fees stay inside the simulator.

## What you can try

- ✅ Mobile-friendly Next.js trip setup, fare comparison, live pickup tracking and device-local ride history.
- ✅ Python FastAPI service with versioned REST endpoints and ordered WebSocket events.
- ✅ Four neutral **mock** providers: `PROVIDER_A`, `PROVIDER_B`, `PROVIDER_C`, `PROVIDER_D`.
- ✅ ONDC/Beckn-shaped *simulator* adapters: `search`, `select`, `init`, `confirm`, `cancel`, `status`, `track` (no network access).
- ✅ Real LLM integration when `LLM_API_KEY` or `OPENAI_API_KEY` is configured: bounded ride-intent parsing, driver-message classification and explanation rewriting; explicit deterministic fallbacks offline.
- ✅ Deadline-aware waiting-versus-switching recommendation, without allowing AI to authorize provider actions.
- ✅ Fresh-backup pre-cancellation validation and conditional 2025-guideline fee notice; fee is a simulated upper-bound illustration, **not** a provider quote.
- ✅ Representative seeded simulation scenarios S01–S17, including a stalled pickup, two cancellations, budget limits and GPS uncertainty.
- ✅ Automated backend tests and a paired simulated benchmark.
- Local development keeps journeys in memory. The Vercel deployment stores them in Postgres.

## Tech stack

| Frontend | Backend | Intelligence | Collaboration |
|---|---|---|---|
| Next.js / React / TypeScript | FastAPI + Pydantic | AI interpreter + deterministic safety policy | GitHub PRs |
| Tailwind CSS / TanStack Query | REST + WebSocket | Synthetic provider event engine | pytest / Vitest / Playwright |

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

## Run and verify

Use the Backend judge guide below for the current Docker, Bash, PowerShell, test and evaluation instructions.

## Repository layout

```text
riderescue/
├── AGENTS.md                     # Rules for AI coding tools
├── contracts/
│   ├── openapi.yaml              # REST source of truth, generated from FastAPI
│   ├── events.schema.json        # Event envelope and allowed event types
│   └── examples/
├── apps/web/                     # FE1 + FE2 — Next.js
│   └── src/{app,components,hooks,lib,types}/
├── services/api/                 # BE1 + BE2 — FastAPI
│   ├── app/{routes,schemas,simulation,events,storage,intelligence}/
│   └── tests/{integration,simulation,intelligence}/
├── eval/                         # Paired simulated benchmarks and language evaluation
├── docs/reference/              # Updated v1.1 handoffs and ONDC slide
└── .github/workflows/           # CI starter
```

**Backend developers:** Start with [the backend quickstart](docs/backend-quickstart.md) for setup, endpoints, validation commands, BE1/BE2 boundaries and safety rules.

## Four-person ownership

| Teammate | Branch prefix | What they own |
|---|---|---|
| **Frontend 1** | `feat/fe1-*` | Trip setup, quotes, API client, design tokens and routing |
| **Frontend 2** | `feat/fe2-*` | Driver tracking, risk evidence, recovery approval and ride history |
| **Backend 1** | `feat/be1-*` | APIs, state store, event stream, four mock provider adapters, simulation scenarios |
| **Backend 2** | `feat/be2-*` | Feature extraction, risk rules, recovery guards, idempotency safety and evaluation |

Read **`AGENTS.md`**, **`docs/design-freeze-v1.1.md`**, **`docs/ondc-beckn-path.md`**, and **`docs/reference/`** before starting work. To propose breaking changes, update machine-readable contracts and examples in a reviewed PR **first**.

## Safety invariants

1. No two active bookings within one journey by default.
2. No preemptive cancellation without user approval.
3. No replacement if cancellation result is unknown.
4. No rebooking beyond max fare or retry limits.
5. Stale GPS means uncertainty, not evidence of driver misconduct.
6. Stop automatic actions after boarding or explicit user cancellation.
7. LLM outputs are untrusted advisory signals, never autonomous bookings or cancellations.
8. Compare pickup deadline penalties with switching cost before proposing a preemptive switch.
9. Refresh the backup quote **before** cancellation; still disclose that this is not a reservation.
10. Show a conditional possible cancellation charge and seek rider approval; do not invent a real fee.

**Optional LLM.** Set `LLM_API_KEY` (with `OPENAI_API_KEY` supported as a fallback) in the API process environment. The OpenAI-compatible client uses `LLM_API_BASE`, `LLM_MODEL`, and `LLM_TIMEOUT_S` to override the default endpoint, `gpt-4o-mini`, and four-second timeout. Selected rider and driver messages can be sent to the configured endpoint. Without a key, the API uses local rules and templates. Model output is advisory.

Set `DEMO_LIVE_LLM=1` before launching the API to show live chat classification in newly started demo scenarios. It defaults to off. Benchmarks and the test suite keep scenario runs offline. The pickup-risk timeline uses its evidence-based template.

With the API virtual environment activated, run `python -m eval.llm_eval` from the repository root to write JSON and Markdown reports under `eval/results/`. The fallback is always scored. A configured key also sends the synthetic cases to the model. The labelled set is small and hand-made, and its scores measure this fixture only.

Use `--set holdout` or `--set main` to run one set. A live evaluation waits at least four seconds between HTTP requests, configurable with `--delay-seconds`, and retries HTTP 429 and 503 after 8, 16, and 32 seconds. Reports separate LLM-only accuracy from overall accuracy, which includes fallbacks.

**Future integration:** The ONDC mobility specification is built on Beckn. Namma Yatri publicly identifies itself as built on these standards. RideRescue is **ONDC-shaped, not ONDC-connected**: actual deployment needs compliant BAP/BPP partnerships, onboarding, auth, signing, callbacks, validation, payments and commercial agreements. See [`docs/ondc-beckn-path.md`](docs/ondc-beckn-path.md).

**2025 Guidelines:** Clause 18.2 mentions a passenger cancellation fee of **10% of fare capped at ₹100, conditional on no valid reason**. State/provider implementation may differ. RideRescue uses this only as an illustrative upper-bound notice in the simulation; it never asserts a charge was actually levied. See [`docs/cancellation-fees.md`](docs/cancellation-fees.md).

**Hackathon target:** 4 Dec 2026 internal feature freeze; planned submission by 6 Dec 2026 at 11:59 PM IST. Verify current event deadlines independently.

## Documentation

- [`docs/reference/RideRescue_Team_Execution_Blueprint.md`](docs/reference/RideRescue_Team_Execution_Blueprint.md) — full four-person development plan.
- [`docs/reference/RideRescue_4_Person_Team_Blueprint.pdf`](docs/reference/RideRescue_4_Person_Team_Blueprint.pdf) — PDF handoff.
- [`docs/reference/RideRescue_UI_UX_Tech_Stack_Guide.pdf`](docs/reference/RideRescue_UI_UX_Tech_Stack_Guide.pdf) — exact UI copy, tags, layouts, tech stack.
- [`docs/design-freeze-v1.1.md`](docs/design-freeze-v1.1.md) — authoritative pre-freeze amendments.
- [`docs/reference/RideRescue_Pre_Freeze_v1.1_Changes.pdf`](docs/reference/RideRescue_Pre_Freeze_v1.1_Changes.pdf) — concise amendment PDF.
- [`docs/reference/RideRescue_ONDC_Beckn_Production_Path.pptx`](docs/reference/RideRescue_ONDC_Beckn_Production_Path.pptx) — editable ONDC/Beckn pitch slide.
- [`docs/architecture.md`](docs/architecture.md), [`docs/claims-and-limitations.md`](docs/claims-and-limitations.md).

## License

MIT. Original code and visuals in this starter. All simulated providers use neutral identifiers.

## Backend judge guide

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

### Run with Docker

From the repository root, use `docker compose up --build`. Open http://localhost:3000 and http://localhost:8000/health. Docker is unavailable on the documentation author's machine, so this command remains unverified.

Compose applies services/api/deploy/schema.sql on the first Postgres volume initialization. It uses Postgres through DATABASE_URL with REHOP_HOSTED=1 and enables inject with SIM_DEV_ENDPOINTS=1. The legacy /scenarios run/tick routes remain local-only. Set DEMO_SCENARIOS=1 on the API to enable S13/S15/S17 through normal journey creation. S03 is always available through that path. See docs/demo-runbook.md for the hosted flow. Reusing an existing Postgres volume requires applying additive schema updates separately. The Compose password is a local demo credential.

### Run without Docker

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

### Verify and evaluate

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

### Environment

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
| DEMO_SCENARIOS | 1 exposes S13/S15/S17 through normal creation and the demo selector endpoint |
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

### Safety and real integration

Only one active ride is allowed per journey and browser rider. An active ride switch needs explicit approval and confirmed cancellation before a replacement confirm. Automatic replacement after confirmed driver cancellation requires opt-in and respects fare, fee and attempt limits. Unknown provider outcomes enter reconciliation. Rescue stops after pickup, rider cancellation or exhaustion. Stale GPS produces uncertainty. Driver chat is untrusted advisory input, and the language model never authorizes booking or cancellation.

Play, pause and inject require X-Ride-Rider matching the recorded booking rider. Missing identity returns 428, mismatched or legacy ownerless journeys return 403. This browser identity is not account authentication. Poll /api/v1/journeys/{id}/events?since_seq= every 1–2 seconds, retain the cursor and ETag, and leave the cursor unchanged on 304. Retry PLAYBACK_CATCHING_UP controls after 1.5 seconds, up to five times.

For real integration, replace the local adapter implementation with an onboarded ONDC/Beckn participant implementing search/select/init/confirm/cancel/status/track, authenticated callbacks, verified cancellation and production reconciliation. Formal onboarding and provider-specific authorization are required. See docs/ondc-beckn-path.md. Current provider methods execute locally.

### Published evidence and limitations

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
