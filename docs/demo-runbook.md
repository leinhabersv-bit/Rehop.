# Three-minute simulated demo

For hosted S03/S04/S13/S15/S17, set DEMO_SCENARIOS=1 on the API and fetch GET /api/v1/demo/scenarios. Create through POST /api/v1/journeys?scenario=ID with the ordinary pickup/dropoff/policy body and X-Ride-Rider header, then book the returned primary PROVIDER_A quote with the same rider header and a fresh idempotency key. Start /play at speed 20 and poll /events. Approval and rejection use the existing endpoints. An HTTP client can drive this flow while FE2 adds the selector. SIM_DEV_ENDPOINTS is unnecessary for these scripted injections.

Keep one UUID in X-Ride-Rider for scenario start and play/pause/inject. For local-only S02/S07 and legacy console runs, start each script with POST /api/v1/scenarios/{scenario}/run?seed=2026 in memory mode (REHOP_HOSTED and VERCEL unset or 0). Use its returned id for subsequent calls. Poll GET /api/v1/journeys/{id}/events?since_seq=0 and advance the cursor after each batch. Pass If-None-Match on the next poll. A 304 keeps the displayed events and cursor. Hosted mode advances through polling after /play. For local narration only, tick explicitly through POST /api/v1/journeys/{id}/tick with {"steps":25} when narration needs predictable timing.

| Time | Action | Show and explain |
|---|---|---|
| 0:00–0:45 | Start S03, POST /api/v1/journeys/{id}/play with {"speed":20}. Once the stall proposal appears, approve through POST /api/v1/journeys/{id}/rescue/approve using {"approved":true,"idempotency_key":"demo-s03","expected_version":CURRENT_VERSION}. | Stall warning, fee notice, explicit consent, cancellation confirmation, replacement confirmation and RECOVERY_SUCCEEDED. Booking success is distinct from eventual pickup confirmation. |
| 0:45–1:10 | Start S13, tick 25 steps and inspect its scripted driver message. | REQUEST_RIDER_CANCEL is advisory. With the stronger chat signal, the proposal comes earlier. DEMO_LIVE_LLM=1 allows live classification for API-started scripts. Otherwise the source is rule_fallback. |
| 1:10–1:35 | Start S15, tick to its proposal and approve with current version and a fresh idempotency key. | Original cancellation followed by failed replacement attempts and RECOVERY_EXHAUSTED. Say “No replacement within your limits.” No replacement is confirmed and RECOVERY_SUCCEEDED is absent. |
| 1:35–2:00 | Start S17, tick to its proposal, approve, then inspect before the next tick. Tick once to reconcile. | RECONCILIATION_REQUIRED and RECONCILING mean “Checking whether your booking went through.” This scenario first has an uncertain cancellation. Status verification establishes what happened before replacement booking continues. |
| 2:00–2:25 | Start S02 and tick 25 steps. | A temporary stop recovers without a switch proposal. Brief traffic delays should not trigger cancellation. |
| 2:25–2:45 | Start S07 and tick 25 steps. | Show the fare cap and backup constraints. No confirmed booking exceeds the cap. |
| 2:45–3:00 | Display the README evidence table. | Call all numbers simulated. Mention the temporary-stop weakness and the small hand-made language holdout. |

For each approval read the current version immediately beforehand. A replay should reuse its original idempotency key and body. A new approval uses a new key. Play/pause catching up returns retryable 409; keep polling and retry after 1.5 seconds, at most five retries.

If Gemini fails, leave DEMO_LIVE_LLM=0 or restart without credentials and show the deterministic rule source. Never claim a fallback answer came from the model. No key is needed for the scripted demo. If the live site is slow, use the local memory-mode API, explicit tick calls and the checked-in contracts/examples transcripts. Cached transcripts are recorded examples, so label them as such. The published benchmark and LLM evaluation remain evidence of their recorded runs.

The runbook is based on scenario definitions and passing HTTP outcome tests. The complete timed browser presentation was not rehearsed in P15.

S04 automatically books an eligible replacement after the first driver cancels. Watch for DRIVER_CANCELLED and RECOVERY_SUCCEEDED without sending an approval. For hosted rows S13, S15 and S17, replace local tick instructions with speed-20 playback and polls until the proposal appears. For S17, inspect the approval response immediately to show RECONCILING, then poll again for RECONCILED. S02 and S07 remain local-only. The flag is checked on creation, and disabling it does not delete existing demo sessions. DEMO_LIVE_LLM is captured when a demo session is created. Keep one rider UUID for the entire flow.
