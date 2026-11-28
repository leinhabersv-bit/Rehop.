# Claims and limitations

Reviewed 28 November 2026. All mobility results describe simulated trips with fictional providers A–D. No provider integration, real booking, measured field reliability or real-world savings is demonstrated.

The paired held-out benchmark uses seeds 2276–2525. Calibration used tuning seeds 2026–2275 only and thresholds were not tuned. B0 pickup success is 82.0% (95% CI 77.6–86.4%), B1 92.8% (89.2–95.6%) and B2 95.2% (92.4–97.6%). Deadline success is respectively 61.6% (55.6–67.2%), 70.4% (64.8–76.0%) and 79.6% (74.4–84.4%). Confidence intervals reflect seeded bootstrap sampling within this simulator.

Temporary-stop deadline success is worse with B2 at 78% versus B0 at 82%, while both have 94% pickup success. The benchmark assumes approval of every proposal, fictional provider probabilities, a 180-second manual rebooking delay and deadlines derived from initial ETA plus 3/8/15 minutes. These choices affect the results. Zero safety violations in the recorded run and passing stateful tests provide bounded evidence, not a proof covering all deployments.

The 41 held-out hand-made driver messages yield 56.1% rules and 80.5% gemini-3.5-flash-lite overall accuracy including fallbacks. No confidence interval is reported for this small synthetic language set. Live models and endpoints may change or fail. The LLM is advisory and has no booking authority.

Hosted operation depends on request-driven catch-up, Postgres connectivity and correctly applied SQL. Long gaps require repeated requests after the 180-tick cap. Unchanged polls restore the full session, so growing history has a cost. Optional WebSockets disconnect and need cursor-based reconnects. Browser rider UUIDs provide session ownership checks rather than account authentication. Legacy ownerless sessions are denied playback controls and inject.

A quote refresh does not hold inventory. A cancelled original may leave no confirmed replacement, as S15 demonstrates. Unknown results require verification and can remain unresolved. Simulation fee bounds and decision scores do not constitute provider prices, cancellation guarantees or INR savings. Production ONDC/Beckn participation requires onboarding, authorization, callbacks and operational reconciliation.

Docker startup and Windows commands remain unverified in P15 because this environment has no Docker or PowerShell. See docs/audit-2026-11.md for audit findings and P2 follow-ups, and docs/demo-runbook.md for fallback presentation steps.
