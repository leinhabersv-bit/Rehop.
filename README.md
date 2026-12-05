<div align="center">

# RIDE & SEEK

### Rides with a backup plan.

When a pickup stalls, RIDE & SEEK explains the risk, finds a backup, and asks before switching your ride.

[**Try the live app ↗**](https://ride-and-seek-8z6.pages.dev/) · [Three-minute demo](docs/demo-runbook.md) · [Run locally](docs/backend-setup.md) · [API contract](contracts/openapi.yaml)

**Explainable AI · Rider-controlled recovery · Durable serverless backend**

A flagship product in [Rithik SV's engineering portfolio](https://github.com/leinhabersv-bit).

</div>

> All rides, providers, fares and driver positions are simulated. Success means **pickup confirmed**. 

![A simulated pickup stalls, a backup is reviewed with a fee notice, and the rider approves the replacement.](docs/images/s03-rescue.gif)

*Watch the simulated S03 recovery in 8.8 seconds. Four actual UI captures show the stalled pickup, fee review, rider approval and confirmed replacement.*

| **+18.0 percentage points** | **95.2% pickup success** | **0 recorded safety violations** |
|:---:|:---:|:---:|
| Simulated deadlines met versus B0, 95% CI +13.2 to +23.6 pp | Simulated held-out B2 result, 95% CI 92.4–97.6% | Duplicate bookings, over-cap bookings and post-stop actions across the recorded benchmark |

[Inspect the paired results and assumptions ↓](#simulated-results)

## Three minutes with the project

1. **Try the rider experience.** [Open the live app](https://ride-and-seek-8z6.pages.dev/), plan a trip, compare simulated providers, and follow the pickup.
2. **Watch a difficult recovery.** The GIF above shows S03. The [demo runbook](docs/demo-runbook.md) walks through stalls, driver chat, failed replacements and uncertain provider results.
3. **Check the evidence.** Review the [held-out benchmark](eval/results/benchmark.md), [language evaluation](eval/results/llm_eval.md), and [safety audit](docs/audit-2026-11.md).

The live site offers the ordinary booking flow. Advanced scenarios currently use the documented HTTP flow while the frontend selector is pending.

## From pickup trouble to a recovery plan

The driver stops making progress. The pickup ETA rises. Your deadline gets closer. A cancellation can leave you comparing rides and starting over.

RIDE & SEEK follows the pickup, combines telemetry with the rider's deadline, and explains when waiting or switching makes sense. The rider stays in control of a preemptive switch. After a confirmed driver cancellation, opted-in recovery can rebook within explicit limits.

| What the rider sees | What the backend does |
|---|---|
| Pickup progress and a warning with supporting numbers | Computes bounded telemetry features and explainable risk with hysteresis |
| A replacement and a conditional fee notice | Ranks eligible backups and refreshes the quote before cancellation |
| An approval step | Checks journey version, fare, fees, expiry and attempt limits |
| A new confirmed ride or an honest failure state | Verifies cancellation, confirms once, and reconciles unknown results |

Driver messages are advisory input. The language layer handles English, Hinglish and Tamil-English classification, intent parsing and verified-number explanations. The recorded language evaluation used **gemini-3.5-flash-lite**. Runtime model selection comes from LLM_MODEL, and failures use local rules.

## The demo includes the hard cases

| Scenario | What to look for |
|---|---|
| **S03 · Driver stalled** | Warning → backup review → approval → confirmed replacement |
| **S13 · Driver asks the rider to cancel** | The chat signal contributes to an earlier proposal |
| **S15 · Replacement fails** | Original cancelled, no confirmed replacement, recovery visibly exhausted |
| **S17 · Cancellation result unknown** | Verification before any replacement booking |
| **S02 · Temporary traffic stop** | Progress resumes without a false switch |
| **S07 · Backups exceed the cap** | The rider's fare limit holds |

<details>
<summary><strong>Running these scenarios on the hosted API</strong></summary>

S03 uses normal journey creation. Set DEMO_SCENARIOS=1 on the API to enable S13/S15/S17. GET /api/v1/demo/scenarios supplies the enabled choices. Create → book with X-Ride-Rider → play → poll → approve or reject.

S02/S07 use the local scenario runner. The [demo runbook](docs/demo-runbook.md) and [frontend event contract](docs/backend-events.md) contain the exact endpoints. The dedicated S13 driver-message card and hosted frontend selector are pending in this checkout.

</details>

## Simulated results

**Held-out paired benchmark · 250 trips per strategy · documentation reviewed 29 November 2026**

| Strategy | Pickup success, 95% CI | Pickup deadline met, 95% CI |
|---|---|---|
| B0 · Book and wait, manual rebooking after 180 seconds | 82.0% (77.6–86.4%) | 61.6% (55.6–67.2%) |
| B1 · Simple stationary rule | 92.8% (89.2–95.6%) | 70.4% (64.8–76.0%) |
| B2 · RIDE & SEEK | **95.2% (92.4–97.6%)** | **79.6% (74.4–84.4%)** |

![Simulated held-out pickup deadline success by strategy with 95% confidence intervals.](eval/results/simulated-deadline-rate.png)

The original driver is paired across strategies. Calibration used tuning seeds only, and risk/decision thresholds were not tuned. **Temporary stops remain a weakness**. Deadline success was 78% for B2 versus 82% for B0, with 94% pickup success for both. All three strategies recorded zero duplicate active bookings, over-cap bookings and post-stop actions in this run.

On **41 hand-made held-out driver messages**, rule fallback scored **56.1%** overall label accuracy and the recorded Gemini run scored **80.5%**, including fallbacks. This small synthetic set has no reported confidence interval.

Read the [full paired benchmark](eval/results/benchmark.md), [language evaluation](eval/results/llm_eval.md), and [claims and limitations](docs/claims-and-limitations.md) for assumptions, failure cases and scope.

## Recovery earns trust one step at a time

![The simulated S17 journey shows a provider verification state while an uncertain cancellation is checked.](docs/images/s17-verifying.png)

*S17 captured locally and paused during reconciliation. In this scenario the uncertain operation is the original cancellation.*

- Keep at most one active ride per journey and browser rider.
- Ask before cancelling an active ride to switch.
- Refresh the backup quote and verify the original cancellation before replacement booking.
- Treat unknown provider outcomes as unresolved until status verification.
- Respect fare, fee and attempt caps, and stop after pickup, rider cancellation or exhaustion.
- Treat stale GPS as uncertainty and driver chat as advisory input.
- Let deterministic policy authorize actions. The language model supplies signals.

The [safety audit](docs/audit-2026-11.md) documents regressions, fixes and remaining follow-ups. Browser rider UUIDs provide session ownership checks. They are not account authentication.

## Built to survive the awkward moments

| Engineering choice | Why it matters |
|---|---|
| Explainable risk from progress, ETA, GPS age and deadline | Each warning carries the numbers behind it |
| Explicit recovery transaction | Quote refresh, cancellation verification and replacement confirmation happen in order |
| Saved reconciliation and idempotency state | Repeated requests and instance restarts retain the operation's recorded outcome |
| Postgres locks and rider booking slots | Concurrent tabs share the same booking limits |
| Seeded, paired evaluation | Strategies face the same original driver, making the comparison reproducible |

## Architecture

~~~mermaid
flowchart TD
    Web["Next.js rider app"] -->|"REST commands and event polling"| Routes["FastAPI routes"]
    Routes --> Clock["Catch-up clock under journey lock"]
    Routes --> Journey["JourneyService"]
    Clock --> Journey
    Journey --> Recovery["RecoveryExecutor"]
    Journey --> Intelligence["IntelligencePort"]
    Intelligence --> Features["Features · risk · deterministic policy"]
    Intelligence --> LLM["Bounded LLM · rule fallback"]
    Journey --> World["DriverSim · providers A–D"]
    Recovery --> World
    Journey --> Storage["Events · idempotency · session state"]
    Storage --> Memory["Memory for local runs"]
    Storage --> Postgres["Postgres for hosted runs"]
~~~

The frontend polls ordered events every 1–2 seconds with since_seq and ETag/304. On Vercel, requests advance owed five-second ticks under a Postgres lock, so progress survives instance restarts without a background clock. Events and the session payload commit together. In-progress recovery, random counters and risk state survive restore.

Provider methods are local simulations with ONDC/Beckn-shaped search, select, init, confirm, cancel, status and track operations. Real integration requires participant onboarding, authorization, callbacks and operational reconciliation. [Architecture](docs/architecture.md) · [Real integration path](docs/ondc-beckn-path.md)

## Run and verify

The [setup guide](docs/backend-setup.md) covers Bash, PowerShell, Docker, environment variables, evaluation and verification limits. Credentials are optional for local rule-based operation.

With the API virtual environment already installed and activated, run from the repository root:

~~~bash
source services/api/.venv/bin/activate
services/api/scripts/check.sh          # Fast tests, lint and formatting
services/api/scripts/check.sh --all    # Includes slow statistical and stateful checks
~~~

Latest P16 verification recorded **802 passing tests**, **92% backend coverage**, and **15 passing Postgres tests** in a separate database-enabled run. Database tests skip when TEST_DATABASE_URL is absent. These are recorded results, and CI provides the current branch result.

Docker setup is supplied in [docker-compose.yml](docker-compose.yml), with API, web and initialized Postgres. Docker startup and Windows commands remain unverified on the author's machine.

## Explore the implementation

| Area | Start here |
|---|---|
| Frontend | [apps/web](apps/web) |
| Journey operations and recovery | [services/api/app/services](services/api/app/services) |
| Simulated world and scenario data | [services/api/app/simulation](services/api/app/simulation) |
| Features, risk, policy and bounded LLM | [services/api/app/intelligence](services/api/app/intelligence) |
| Persistence and idempotency | [services/api/app/storage](services/api/app/storage) |
| REST and event contracts | [contracts](contracts) |
| Reproducible evaluation | [eval](eval) |
| Demo walkthrough | [docs/demo-runbook.md](docs/demo-runbook.md) |
| Setup and deployment | [docs/backend-setup.md](docs/backend-setup.md) |
| Contributing and ownership | [CONTRIBUTING.md](CONTRIBUTING.md) |

Licensed under [MIT](LICENSE).
