# Security review — Fairway AI

Reviewed on 2026-11-29. Application baseline: `a4d3f73e9fb31ced70bf6737692159f73b361fc1`. Documentation, copy corrections and the reproducible CI scanner were added after the baseline review; the final committed files/history are scanned again before release.

## Result

Gitleaks 8.30.1 found no secret matches in the locally available Git refs/history or the committed tree. The seven JavaScript files referenced by the live page (770,018 bytes total) and its HTML were also scanned without secret matches. npm audit reported zero known vulnerabilities in the lockfile on this date. Production GET and POST `/api/coach` returned 503 with `REMOTE_COACHING_DISABLED`; `/.env` and `/.git/config` returned 404.

No exposed credential or confirmed exploitable vulnerability was identified within these reviewed paths. This is a bounded local review, not a managed Codex Security scan, penetration test or security certification. The managed scan service was unavailable in the session.

## Authority and network inventory

The public app analyzes video in the browser. Production rejects `/api/*` before the optional coaching handler. That handler is an explicitly enabled local-development integration, not an authenticated production API.

The app downloads MediaPipe WASM from `cdn.jsdelivr.net` and model bytes from `storage.googleapis.com`; those servers receive ordinary asset requests. The CSP connection allowlist blocks the SDK usage-logging host. User clips use local object URLs. No claim of zero network traffic is made.

## Coverage and limitations

Hosting environment-variable values were not read. The earlier Vercel metadata request was denied, so configured server secrets have not been inventoried. This review checks source, accessible refs, selected public assets and the production denial boundary; it does not certify hosting-account controls, all platform artifacts, browser vulnerabilities or coaching correctness. The CSP restricts connections; it is not a complete script execution policy.

The checks combined local default-rule secret scans, tracked-file inventories, lockfile advisory checks, and manual review of input/rendering/authority paths. No live keys were exercised. The public Git history available locally was checked; unreferenced/deleted objects, forks, caches and unrelated private repositories were not cleared. Screenshots and media were inventoried for provenance; binary files are not exhaustively analyzed for embedded secrets.

Repeat [the release checks](../SECURITY.md) after code, dependency, configuration or deployment changes.
