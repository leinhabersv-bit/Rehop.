# Contributing

Start with [AGENTS.md](AGENTS.md), the [v1.1 design freeze](docs/design-freeze-v1.1.md) and the [ONDC/Beckn path](docs/ondc-beckn-path.md). The project simulates rides and neutral providers A–D. Claims and demo assets should make that visible.

## Make a focused change

Keep each branch focused on one reviewable task. Preserve existing scenario outcomes and published contracts unless the change explicitly requires otherwise. Add a regression test for a bug before fixing it. Include the commands run, observed results and remaining limitations in the pull request.

The machine-readable contracts take precedence. Generate contracts/openapi.yaml through services/api/scripts/export_openapi.py after changing FastAPI models or route metadata. Keep event schemas and examples aligned with emitted payloads.

## Respect ownership

| Area | Responsibility |
|---|---|
| FE1 | App routes, setup, quotes, API client and design tokens |
| FE2 | Journey experience, event polling, recovery approval and demo controls |
| BE1 | Routes, schemas, simulation, events, storage and contracts |
| BE2 | Intelligence, language evaluation and benchmarks |

JourneyService owns journey changes, and RecoveryExecutor performs recovery. The deterministic policy permits actions. LLM outputs remain untrusted advisory signals. Hosted changes must survive StoredSession restore and keep events consistent with the payload.

## Verify your work

Activate services/api/.venv for every Python command and run tools as modules. The [setup guide](docs/backend-setup.md) contains installation instructions and database test configuration.

~~~bash
source services/api/.venv/bin/activate
services/api/scripts/check.sh
services/api/scripts/check.sh --all
~~~

For frontend changes, run the unit tests, lint and TypeScript check from apps/web. Run the browser suite when the flow changes and local browser dependencies are available. Record any check you could not run.

## Capture honest evidence

Store README media in docs/images with relative links. Capture real UI states, keep simulation labels visible, and avoid browser chrome. Aim for GIFs below 5 MB and screenshots below 500 KB. Describe the depicted state in alt text.

Show live LLM attribution only when the captured answer came from the model. If a UI feature is pending, document it without a fabricated screenshot. Benchmarks and language evaluations describe synthetic data, with limitations alongside the headline numbers.
