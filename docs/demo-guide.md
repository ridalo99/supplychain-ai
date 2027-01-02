# Authentic portfolio screenshots and walkthrough

The project ships an interactive local demonstration. The screenshots and video in
`docs/assets/current-demo/` (when generated) are captures of a running Angular,
Spring Boot, PostgreSQL, Python forecast and local ERP partner simulator instance,
not designed mockups. All records are synthetic fixture data.

The older images and recording in `docs/assets/` were made for earlier versions of
the interface; do not present them as evidence of the current UI.

## Generate a fresh gallery

Use an isolated local stack; the capture creates a synthetic purchase proposal,
approves it with a separate demo account and stores the simulated ERP receipt.
Do not run against existing business data or a live ERP instance. The script refuses
non-loopback URLs, active ERPNext integration and available NVIDIA integration.

From the repository root, provided Docker Compose and Node.js 24 are installed:

```bash
docker compose -p portfolio-capture --env-file .env.example up --build -d
# Wait until the frontend and API are ready (default port 4200).
curl -f http://127.0.0.1:4200/
# The API uses the local planner credentials from .env.example.
set -a
source .env.example
set +a
curl -fu "planner:$PLANNER_PASSWORD" http://127.0.0.1:4200/api/session

(cd web && npm ci && npx playwright install chromium)
node demo/capture-portfolio.mjs --local-demo
docker compose -p portfolio-capture --env-file .env.example down -v
```

If the default ports are in use, start an isolated stack on distinct ports and set
`WEB_URL` to its loopback URL. `CAPTURE_OUTPUT` optionally chooses another output
directory. `CHROMIUM_PATH` optionally selects an installed Chromium binary, but the
Playwright video recorder must still be installed. The recording is silent and
uses no third-party imagery. If the run fails, no new gallery is published.

## Evidence produced

The [published current gallery](demo-gallery.md) was generated successfully in [run 53243607822](https://github.com/ridalo99/supplychain-ai/actions/runs/53243607822). The checked-in MP4 is a compressed, silent transcode of the original WebM capture.

| Image | Real demonstrated functionality |
|---|---|
| 00-pos-validation.png | Synthetic POS validation, duplicate detection and rejected lines |
| 00-ingredient-planning.png | Café recipe ingredient calculations |
| 01-sales-import.png | Import of a bundled synthetic industry sales data set |
| 02-purchase-proposal.png | Backend-calculated procurement suggestion |
| 03-forecast.png | Forecast comparison and holdout WAPE |
| 04-human-approval.png | Separate approval dialog under the purchasing role |
| 05-sandbox-receipt.png | Confirmed local partner receipt (not a production ERPNext transaction) |
| 06-audit.png | Audit events for approval and receipt |
| 07-dashboard.png | Dashboard with synthetic inventory and procurement metrics |
| 08-ai-assistant.png | Contextual, role-scoped assistant response (actual mode visible) |
| 09-inventory.png | Warehouse catalogue |
| 10-policy-sources.png | Search result with policy source/version |
| 11-suppliers.png | Supplier management |
| portfolio-walkthrough.webm | Silent recording of the actual browser flow |

`capture.json` records the source commit, capture time, assistant response mode and
file descriptions. No external model calls are required: with no local model, the
assistant's deterministic ERP-data fallback is shown and explicitly identified.
An optional local model can be configured separately; model-backed claims should
only be made when the displayed mode verifies them. ERPNext integration has separate
evidence in [the integration test protocol](erpnext-testprotokoll.md).

## Capture in CI

The [portfolio capture workflow](../.github/workflows/portfolio-capture.yml) starts
the isolated Docker stack, runs the same script and uploads the complete result as
the `portfolio-media` artifact. Review that artifact before committing or linking
the images and video from the README. A successful application build or an old
recording alone does not establish that the current captures succeeded.

For a compressed MP4 version (optional; install FFmpeg first):

```bash
ffmpeg -i docs/assets/current-demo/portfolio-walkthrough.webm \
  -an -c:v libx264 -preset medium -crf 24 -pix_fmt yuv420p -movflags +faststart \
  docs/assets/current-demo/portfolio-walkthrough.mp4
```

A safe public interactive demo is a separate task: authentication, isolated data,
TLS, resource limits, disabled outbound procurement, model budgets and reset
mechanisms must be addressed before it is hosted publicly.
