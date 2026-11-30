# Security review — Fairway AI

Reviewed on 2026-11-29. Application baseline: `a4d3f73e9fb31ced70bf6737692159f73b361fc1`. Documentation, copy corrections and the reproducible CI scanner were added after the baseline review; the final committed files/history are scanned again before release.

## Result

Gitleaks 8.30.1 found no secret matches in the locally available Git refs/history or the committed tree. The seven JavaScript files referenced by the live page (770,018 bytes total) and its HTML were also scanned without secret matches. npm audit reported zero known vulnerabilities in the lockfile on this date. Production GET and POST `/api/coach` returned 503 with `REMOTE_COACHING_DISABLED`; `/.env` and `/.git/config` returned 404.

No exposed credential or confirmed exploitable vulnerability was identified within these reviewed paths. This is a bounded local review, not a managed Codex Security scan, penetration test or security certification. The managed scan service was unavailable in the session.

## Authority and network inventory

The public app analyzes video in the browser. Production rejects `/api/*` before the optional coaching handler. That handler is an explicitly enabled local-development integration, not an authenticated production API.

The model and WASM runtime are now served from the application’s `/vision/v1/` directory, with pinned build-time SHA-256 verification and their Apache license/source notice. The production connection CSP permits only the application origin, blocking vendor telemetry and external model/CDN requests. User clips use local object URLs. Ordinary page and hosting asset requests remain.

## Checkpoint and asset update

The follow-through/checkpoint correction changes browser geometry and report checks, without enabling the optional provider integration. Same-origin assets remove the runtime CDN dependency. Runtime startup failures now identify the pose runtime and offer retry. Release checks rerun the committed-tree/history secret scans, build, default-GPU examples and API denial checks. No environment values or provider credentials are needed for these checks.

## Coverage and limitations

Hosting environment-variable values were not read. The earlier Vercel metadata request was denied, so configured server secrets have not been inventoried. This review checks source, accessible refs, selected public assets and the production denial boundary; it does not certify hosting-account controls, all platform artifacts, browser vulnerabilities or coaching correctness. The CSP restricts connections; it is not a complete script execution policy.

The checks combined local default-rule secret scans, tracked-file inventories, lockfile advisory checks, and manual review of input/rendering/authority paths. No live keys were exercised. The public Git history available locally was checked; unreferenced/deleted objects, forks, caches and unrelated private repositories were not cleared. Screenshots and media were inventoried for provenance; binary files are not exhaustively analyzed for embedded secrets.

Repeat [the release checks](../SECURITY.md) after code, dependency, configuration or deployment changes.
