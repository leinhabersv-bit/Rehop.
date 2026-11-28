# Three-minute simulated demo

Use memory mode for scripted scenarios. REHOP_HOSTED and VERCEL must be unset or 0. Hosted routes intentionally hide the scripted scenario API. Start the API with SIM_DEV_ENDPOINTS=1 and the frontend pointing to it. The demo console can run scenarios. If a screen lacks a control, use the browser Network panel or an HTTP client and display its response beside the rider screen.

Keep one UUID in X-Ride-Rider for scenario start and play/pause/inject. Start each script with POST /api/v1/scenarios/{scenario}/run?seed=2026. Use its returned id for subsequent calls. Poll GET /api/v1/journeys/{id}/events?since_seq=0 and advance the cursor after each batch. Pass If-None-Match on the next poll. A 304 keeps the displayed events and cursor. Tick explicitly through POST /api/v1/journeys/{id}/tick with {"steps":25} when narration needs predictable timing.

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
