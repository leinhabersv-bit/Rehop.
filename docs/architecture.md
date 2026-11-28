# RideRescue backend architecture

The README backend guide contains the current architecture diagram and commands. FastAPI routes invoke JourneyService. Session is a compatibility state container. JourneyService owns movement, telemetry history, commands, policy execution and event writing. DriverSim uses five-second ticks and saved per-ride random streams. ScenarioScript data defines S01–S17 and RANDOM.

IntelligencePort separates features, rules-v2 risk with saved hysteresis, pure decision policy and backup ranking from execution. The bounded LLM parses untrusted text and may rephrase verified numbers. RecoveryExecutor refreshes a quote, checks limits, cancels with consent, verifies cancellation and confirms a replacement once. UNKNOWN results preserve the transaction step and retry count for status reconciliation.

Locally, the store lock protects memory sessions. Hosted mode takes Postgres advisory locks, restores StoredSession and atomically writes the JSON payload, append-only events and idempotency records. Per-rider booking slots serialize independent journeys. StoredSession retains telemetry history, risk tracker, cooldowns, provider draw counters, ownership and pending recovery. Legacy ownerless sessions cannot use play/pause/inject.

Polling events with since_seq and ETag is the main live channel. Both local scheduling and request-driven hosted reads use catch_up under the journey lock. At most 180 owed ticks run per request, preserving the remaining debt. Playback controls reject with retryable PLAYBACK_CATCHING_UP until owed ticks are drained. Optional WebSockets use cursors, PING and reconnects.

The Docker stack exercises hosted persistence. The hosted route allowlist hides scripted scenario APIs. Memory mode exposes the local scenario demo. Database initialization is additive SQL in services/api/deploy/schema.sql, without an ORM.

Evidence checked 28 November 2026 is simulated. The held-out benchmark gives B2 pickup success 95.2% (95% CI 92.4–97.6%) and deadline success 79.6% (74.4–84.4%). Full comparison, assumptions and temporary-stop weakness appear in README and eval/results/benchmark.md. The 41-message holdout reports 56.1% fallback and 80.5% gemini-3.5-flash-lite overall accuracy. See docs/claims-and-limitations.md.
