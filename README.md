# Ambrosia Lite

This branch hosts a single-user decision journal as a **free Render Static Site**.
Enter a thesis, examine deterministic prompts (not verified research), and save a
decision with your reasoning. Reviews are saved only in the current browser at this
site's origin. They are not encrypted, synced, or sent to an API. Export JSON before
clearing site data or moving to a different device or domain. Import adds missing
reviews by ID and keeps existing decisions; the journal limit is 2 MiB.

**Deploy Lite:** select the `ambrosia-lite` branch and
**[infra/render/lite.yaml](infra/render/lite.yaml)** as the Blueprint path. The preview
must show **one static site** and no paid compute or databases. The only required
build setting for email sign-in is the **public Firebase Web API key** (see below).
Do **not** apply the root Blueprint or the storage Blueprint for Lite. Render's
included bandwidth and build-minute limits still apply.

Lite uses the original Ambrosia landing page, artwork, workspace navigation,
dashboard, review queue, and guided intake. History and human decisions use the
same local journal and JSON backups as before. Email/password accounts are optional;
team membership, invitations and admin controls are still read-only previews.
Use **Continue without an account** to enter the guided workflow.
Alpha Lab, Signals Lab and CLI Guide still exist, but their desktop sidebar links
and the mobile **More** menu are hidden in Lite while these features are under
development. Direct URLs are unchanged. Mobile navigation now opens **Scanner**
directly instead of opening **More**.
In the workspace, open **Commands** (Ctrl+K or Cmd+K) and enter a ticker
or a comparison such as `AAPL vs MSFT` to open daily market data.

The market page reads [Pubmarks' published daily OHLCV files](https://github.com/Pubmarks/datasets#cdn)
directly in the browser, without a key, proxy, paid service or scheduled redeploy.
Quotes are the latest available USD **close**, not intraday prices. Each has a date;
closes more than five calendar days old are marked stale. Up to 90 sessions are
shown. Correlations use the last 60 matching close-to-close periods (minimum 20);
missing peers, insufficient overlap or constant returns show `N/A`, never zero.
Coverage is limited to the provider's listed stocks; SPY and QQQ are not covered.
An outage or unsupported ticker never substitutes simulated quotes. Macro and
scenario panels remain illustrative. Only Market Intelligence and Market Scanner
(including its `/discovery/` alias) may fetch the public stock files; those
requests carry no journal, account details, cookies or referrer.
Apply the Lite Blueprint's updated response headers along with the site build.

**Market Scanner** opens with the core watchlist. Choose **All covered stocks** or
enter custom tickers, set signal, volume and result limits, then choose **Run scan**.
Missing or stale observations are listed separately from stocks excluded by the
filters. **Create Review** carries the ticker, thesis and dated source into local
intake. Background jobs, signal validation and promotion require the full-stack
services and are not offered in Lite.

**Operations** (`/operations/`, also `/advanced/` and `/platform/`) shows this
browser's workspace diagnostics. **Refresh** rereads the journal, reports its
byte count against the 2 MiB limit, and counts saved reviews and reviews awaiting
a decision. Market Scanner and Market Intelligence each keep their latest
completed feed check locally: timestamp and counts of covered files attempted
and loaded, not tickers, account details or journal contents. A run with no
covered tickers leaves the previous observation unchanged. These observations are
not live uptime or freshness checks. Operations makes no network requests for
diagnostics. Server health, jobs, centralized alerts and runtime metrics are not
deployed in Lite.

### Reviewing a saved packet

Open a packet from **Review Queue**. The five stages are **Understand** the thesis
and source pointers, **Challenge** it with the critique and disconfirming test,
**Check risks** and validation limits, **Decide**, then **Follow up**.
Choose a stage directly, or use **Back**, **Continue** and **Review decision**.
Opening a checkpoint card, a workflow topic or **Inspect complete packet** shows
evidence without advancing the eight checkpoints.

At desktop widths (1280 CSS pixels and up), compare the thesis, claims and
sources on the left with the current task and workflow feed in the center,
and market, decision and risk context on the right. **Resume another packet**
opens one of the four most recent other reviews. On smaller screens the task
comes first; expand **Checkpoints** or **Workflow feed** for more detail.

- **Run next checkpoint** prepares the first unfinished automatic check, then
  pauses. **Run guided demo** prepares as many as possible up to the next human
  input. Both save locally and request a Markdown download at the report step.
  Neither fetches quotes, runs agents, makes decisions or executes trades.
- The market dock can read a matching, dated Pubmarks close from a saved
  Market Scanner or Market Intelligence pointer. It is not a fresh quote.
  Scanner rule scores are not confidence. Open the chart to check daily data.
- **Edit challenge** lets you replace the suggested critique and disconfirming
  test. **Save challenge** saves both for this packet (up to 2000 characters
  each). A change reopens prepared risk checks, revisit and report; check your
  saved judgment again. An earlier same-ticker packet is a comparison, not a
  proven historical analogue. It is not included in this packet's report.
- **Save confidence** records your assessment, including 0%. The displayed 50%
  default is not a saved value. Decision desk shortcuts only select a draft.
  Explain the disposition, then explicitly record it. Validation refusal blocks
  Pursue, not Watch, Reject or Needs more data. An interim decision leaves
  unfinished checks open.
- Unsaved edits survive stage changes, **not** leaving or reloading. Runs and
  exports use saved values. Changing saved confidence or the decision invalidates
  any prepared revisit and report. Resume to prepare them again.
- A revisit is planned for seven days after creation, not an observed return.
  The header downloads a Markdown draft or prepared report from any stage
  without advancing progress. Use **Outcomes & Memory** for restorable JSON.

**Updating from the earlier guided version:** save outstanding drafts and
reload older Lite tabs before editing challenges. The new fields are optional
in v1 backups. Clients predating challenge support can discard those fields
when rewriting the journal, even when saving another review.

See the [review design and QA record](docs/ui-change.txt) for the local and
server-enabled contracts, test evidence and outstanding release checks. For
acceptance testing, import the [four synthetic cases](docs/ui-change-cases.json)
in a **fresh browser profile**, never a personal journal. On Render, the static
page's `__NEXT_DATA__.buildId` identifies the deployed Git commit. Local builds
without `RENDER_GIT_COMMIT` retain Next's generated ID.

### Optional free email sign-in

1. In the [Firebase console](https://console.firebase.google.com/), create a dedicated
   **Spark** project, register a **Web app**, and enable **Authentication > Sign-in
   method > Email/Password**. Leave passwordless email links, Analytics, billing and
   Firestore off. Keep the Firebase-hosted handlers for verification and reset emails.
2. Set `NEXT_PUBLIC_FIREBASE_API_KEY` on the Render static site to the web app's
   public `apiKey`, **not** a service-account key. Redeploy after changing it:
   Next embeds it at build time. Without it, account pages explain that sign-in is
   unavailable, and the journal works without an account. For local builds, set the
   same variable before running the build command.
3. Add the actual Render hostname (and custom domain, if any) in Firebase
   **Authentication > Settings > Authorized domains**. Restrict the web key in
   Google Cloud to the Identity Toolkit API and your site's HTTPS referrers. Only
   the sign-in, signup and recovery pages need to contact `identitytoolkit.googleapis.com`.
4. On the deployed HTTPS site, create an account with an inbox you control,
   verify it using the emailed link, sign in, reload the journal and sign out.
   Request and complete a password reset; verify the new password works. Never
   enter production passwords in automated tests.

Firebase handles identity only. The tab remembers the verified email until the
Firebase sign-in lifetime expires or the user signs out; it does not persist
passwords, ID tokens or refresh tokens. Signing out does **not** hide or erase this
browser profile's journal. Different people using the same profile see the same local
records. There is no cross-device sync. The [Firebase email quotas](https://firebase.google.com/docs/auth/limits)
and [Render free allowances](https://render.com/docs/free) apply.

**Local check** (Node 22.18+, the repository's pnpm, Python and Google Chrome):

```sh
node --test apps/lite/journal.test.mjs apps/lite/runbook.test.mjs apps/lite/firebase-auth.test.mjs apps/lite/daily-market.test.mjs apps/lite/daily-scanner.test.mjs
pnpm --filter @ambrosia/web install --frozen-lockfile --prod=false
node apps/lite/build.mjs
node --test apps/lite/design.test.mjs
python -m http.server 8080 --bind 127.0.0.1 --directory apps/lite/out
```

Open <http://127.0.0.1:8080/>. Only the files in the output directory are published.
The full-stack services described below are not deployed with Lite.

## Full-stack Ambrosia

Ambrosia is an investment-decision workspace built to help investors
**pressure-test investment theses against evidence, expose weaknesses, and
document the reasoning behind their decisions.** Models are advisory; people
retain decision authority. Ambrosia is not an autonomous trading system.

## Project status

- **Render staging candidate:** `render-redeploy` is based on
  [`stagingfix`](https://github.com/k0jir0/Ambrosia/tree/stagingfix), not the
  older application on `main`. Follow [Render staging deployment](#render-staging-deployment)
  for this branch. A branch or Blueprint is not evidence of a live deployment.
- **AWS staging:** the existing, separately approved workflow still targets `staging`.
  The recorded staging entry point is
  <https://d1c00nr674401f.cloudfront.net/>. This README is not a live uptime or
  production-readiness attestation.
- **Release authority:** use the current workflow, runtime configuration, and
  approved evidence. Historical "100% complete" documents and passing health
  checks do not establish model quality, security certification, or investment
  performance.

## License

Ambrosia is distributed under the MIT License. See [LICENSE](https://github.com/k0jir0/Ambrosia/blob/stagingfix/LICENSE) for the
full text.

## Core workflow

1. Create an account and organization workspace, then complete verification.
2. Enter an instrument, investment thesis, horizon, expression, and source pointers,
  or open a dated illustrative sample.
3. Create a review draft and decision packet. Initial review creation is not the
  same as completed evidence retrieval or model analysis.
4. Refresh available market context, run configured specialist analysis, and
  inspect evidence, disagreement, missing information, and policy gates.
5. Review the advisory output and record a human decision.
6. Attach an observed outcome and retain the decision history for later review.

The principal web experience focuses on this decision loop. Scanner, ticker
research, and experimental labs depend on feature flags and the deployed
configuration; not every repository module is exposed in staging.

## Implemented repository scope

- Next.js public, authentication, onboarding, decision, team, company-proof,
  privacy, terms, and administration surfaces.
- Database-backed signup, Argon2id password hashing, email verification, login,
  reset, invitations, session rotation/revocation, CSRF protection, and audit
  events.
- Server-derived organization context and PostgreSQL row-level security for
  tenant-owned product, analytics, model, and artifact records.
- Adversarial review, packet, provenance, deterministic risk, outcome, report,
  signal, and decision-memory workflows.
- Privacy-minimized activation telemetry with a fixed taxonomy and idempotency.
- KMS-encrypted S3 artifact persistence for AWS deployments, content hashes, a durable
  database catalogue, and short-lived tenant-scoped download URLs.
- An outbound-only local Ollama worker protocol with revocable credentials,
  strict structured output, model/prompt/evidence metadata, human review, and a
  frozen evaluation suite. Ollama output is advisory.
- AWS Terraform for CloudFront, WAF, ALB, private ECS/Fargate services, RDS
  PostgreSQL, TLS Redis, S3/KMS, SES/DKIM/SPF/DMARC, Secrets Manager,
  autoscaling, logs, alarms, and protected migration tasks.
- An AWS release workflow configured to build once, scan before push, emit SBOMs,
  sign image digests, deploy immutable digests, and separate migration from
  runtime credentials.

## Architecture

```text
Browser -> CloudFront/WAF -> /api/* -> ALB -> private FastAPI ECS tasks
                         -> /*      -> ALB -> private Next.js ECS tasks
FastAPI -> RDS PostgreSQL (tenant RLS)
        -> TLS Redis (distributed rate limits/coordination)
        -> S3 + KMS (governed artifacts)
        -> SES (verification, recovery, invitations)
Local worker -> outbound TLS -> Ambrosia job API -> loopback Ollama
```

The deterministic Rust hot-path boundary remains separate from advisory model
processing. No LLM belongs in a live order-validity or kill-switch loop.

## Repository layout

- `apps/web/` — Next.js product
- `services/api/` — FastAPI service and tests
- `services/hotpath-rs/` — deterministic Rust safety boundary
- `packages/local-worker/` — outbound local Ollama worker
- `packages/evals/` — model and workflow evaluation protocols
- `packages/cli/`, `packages/sdk-python/` — operator interfaces
- `infra/aws/` — AWS infrastructure as code
- `infra/db/` — schema and ordered migrations
- `scripts/` — migration, validation, evidence, and local-stack automation
- `docs/operations/` — current operational and release authority
- `docs/session-archives/` — historical planning material, not current proof

Older percent-complete documents and historical deployment notes are not
release evidence. Current claims are governed by
[the release claims register](https://github.com/k0jir0/Ambrosia/blob/stagingfix/docs/operations/RELEASE_CLAIMS_REGISTER.md) and
[the implementation ledger](https://github.com/k0jir0/Ambrosia/blob/stagingfix/docs/operations/INDEX132_IMPLEMENTATION_LEDGER.md),
read alongside the current code and release evidence.

## Local development

Requirements: Node.js 20+, pnpm 9.12.0, Python 3.12+, and
[uv](https://docs.astral.sh/uv/). AWS validation additionally requires Docker,
Terraform, and appropriately scoped AWS credentials.

### Windows quick start

For a fresh checkout of the source described here:

```powershell
git clone --branch stagingfix https://github.com/k0jir0/Ambrosia.git
cd Ambrosia
```

From that repository root:

```powershell
pnpm install --frozen-lockfile
uv sync --project services/api --frozen
pnpm local:serve
```

Default local addresses:

- Web: <http://127.0.0.1:3000>
- API: <http://127.0.0.1:8000>
- API documentation: <http://127.0.0.1:8000/docs>

The `local:*` commands use PowerShell scripts. To run the web and API separately,
use separate terminals:

```powershell
pnpm local:web:serve
pnpm local:api:serve
```

Background lifecycle commands are `pnpm local:start`, `pnpm local:status`,
`pnpm local:logs`, and `pnpm local:stop`.

### Direct development commands

For environments without the Windows launch scripts, start the web from the
repository root with `pnpm dev:web`. In another terminal:

```sh
cd services/api
uv run --frozen uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Local development can use in-memory adapters and fallback data. Configure real
providers and persistence explicitly when testing integrations. Browser-local
drafts, fixture data, and successful page rendering do not prove a canonical
server save or completed analysis. Do not use production credentials for local
experiments or commit secrets.

### Local model worker

The outbound Ollama worker is a separate process from the web/API stack. Running
the web app does not start a model or enroll a worker. The governed review path
requires a tenant-enrolled, compatible worker and an approved model digest; see
[the worker implementation](https://github.com/k0jir0/Ambrosia/blob/stagingfix/packages/local-worker/ambrosia_local_worker.py) and
[the operation bridge](https://github.com/k0jir0/Ambrosia/blob/stagingfix/services/api/app/ollama_bridge.py). Model output remains
advisory and must follow the configured proposal/admission workflow.

## Verification

Run applicable checks from the repository root:

```powershell
pnpm lint:web
pnpm build:web
pnpm test:e2e
pnpm lint:api
pnpm test:api
pnpm test:unit
python scripts/verify-migrations.py
python scripts/verify-index119-readiness.py
python scripts/verify-aws-staging-control-plane.py
```

The focused review tests can be run independently:

```powershell
uv run --project services/api --frozen pytest tests/unit-tests/test_backend_review_engine_unit.py tests/unit-tests/test_index157_pipeline_unit.py --confcutdir=tests/unit-tests -q -p no:cacheprovider
```

These tests cover selected contracts and mocked/model-independent behavior, not
live model quality or a deployed end-to-end journey. On Windows, use an explicit
writable `--basetemp` if pytest's default temporary directory is inaccessible.

Terraform validation:

```powershell
terraform -chdir=infra/aws fmt -check -recursive
terraform -chdir=infra/aws init -backend=false
terraform -chdir=infra/aws validate
```

PostgreSQL integration tests require `RUNTIME_DATABASE_URL`. Supply test database
credentials through your environment; do not include them in logs or evidence.

The [Ollama evaluation script](https://github.com/k0jir0/Ambrosia/blob/stagingfix/packages/evals/run_ollama_disconfirmation_eval.py)
without model outputs only validates a frozen protocol and reports
`not_executed`. It is not a model-quality benchmark result. Its current threshold
logic also needs correction before it can serve as a quality gate.

## Render staging deployment

This is a new, paid staging stack: one public Next.js service, a private
FastAPI service, PostgreSQL 16 with pgvector, and Render Key Value for rate
limits. The browser uses `/api` on the **same HTTPS origin** as the web app;
session and CSRF cookies are host-only. No AWS infrastructure is deployed.
Transactional email still uses SES. Report export and the Ollama review
bridge are off; this release does not provision object storage or a model.

1. **Review and publish the candidate.** From this checkout, push the reviewed
   `render-redeploy` branch to `origin` when authorized. In Render, use **New
   > Blueprint**, repository `k0jir0/Ambrosia`, branch **`render-redeploy`** for
   both Blueprints below. Review pricing and ensure every `ambrosia-redeploy-*`
   resource is **new** before applying. Do not sync a legacy Blueprint or
   attach an AWS/production database. Use the same workspace, region, and
   project environment for both stacks.
2. **Provision storage first.** Select [infra/render/data.yaml](infra/render/data.yaml)
   as the first Blueprint path. Both datastores deny external connections.
   Keep them independently of application rollbacks.
3. **Bootstrap with the database owner, outside the app.** From a trusted
   maintenance client that can reach the new database, check out the exact
   release commit. Set `DATABASE_URL` to the owner's connection URL,
   `RUNTIME_DATABASE_USER=ambrosia_app`, and `RUNTIME_DATABASE_PASSWORD` to a
   new random secret of at least 32 characters using your secret manager.
   For an external maintenance client, temporarily allow **only** its IP (`/32`)
   in the database access rules, use the external TLS URL, then restore `[]`.

   ```sh
   uv run --project services/api --frozen python scripts/migrate_database.py --bootstrap-if-empty
   ```

   The runner creates the schema and restricted login. Keep the owner URL and
   password out of the web and API service environments. For the API, use the
   **internal** database URL with the `ambrosia_app` login and its URL-encoded
   password instead of the default owner credentials.
4. **Create the app Blueprint** using [render.yaml](render.yaml). In its API
   prompts, supply the restricted `DATABASE_URL` and `PUBLIC_WEB_URL` (the
   canonical HTTPS web origin, no `/api`). Set the SES sender, verified identity
   ARN, configuration set, matching region, and staging-only AWS credentials
   scoped to sending mail. Set `AUTH_SES_PRODUCTION_ACCESS_ENABLED=true` only
   after confirming SES production access in that region. Render generates
   the token pepper and supplies the private API address and Redis URL. If using
   the assigned `onrender.com` address, confirm `PUBLIC_WEB_URL` matches the
   actual web URL and redeploy the API before opening signup. Do not enable
   console delivery, development tokens, or insecure identities.
5. **Accept the release online.** At the web origin, `/build-metadata` and
   `/api/version` must report the reviewed commit SHA; `/api/ready` must return
   HTTP 200 with `status: ready`, and `/api/auth/me` must return 401 before login.
   Sign up with a staging mailbox, follow the delivered verification link, save
   a review and a human decision, then sign out and back in and reopen them.
   A green health check alone does not verify mail delivery or data retention.

For updates, back up PostgreSQL, apply any pending migrations from the new
commit with the owner, then manually deploy that commit to the API and web in
that order. The API pre-deploy check is read-only and rejects owner credentials,
missing schema, and migration checksum drift. Commit-triggered app deploys are
off; disable automatic Blueprint sync too if configuration changes need approval.
For rollback, redeploy the last known-good **schema-compatible** app commit.
If the schema is incompatible, restore a backup to a separate database and
validate it before switching; rolling back app code does not undo migrations.

## AWS deployment

The deployment entry point is the
[AWS release workflow](https://github.com/k0jir0/Ambrosia/blob/staging/.github/workflows/aws-release.yml), backed by
[Terraform in infra/aws](https://github.com/k0jir0/Ambrosia/tree/staging/infra/aws).
The Render Blueprints above do not deploy, migrate, or replace this AWS environment.

The configured apply path requires:

1. The protected `staging` branch and GitHub `staging` environment approvals.
2. A full `candidate_sha` matching the selected workflow commit.
3. AWS OIDC deployment access, protected remote Terraform state, and the required
  repository/environment variables and secrets listed in the workflow.
4. Container validation, image scanning, database migration, deployment, and
  environment-specific validation under that workflow.

Use GitHub Actions to dispatch **AWS release** on `staging`, select the staging
environment, supply the approved commit SHA, and enable `apply` only for an
authorized deployment. A README push to `main` does not invoke this protected
AWS apply path. The current workflow does not expose a production deployment
option; do not describe a staging release as a production cutover.

Review release evidence separately from infrastructure deployment. The staging
and broader readiness commands are:

```powershell
python scripts/generate-index133-staging-readiness.py `
  --external-evidence <approved-staging-evidence.json> `
  --require-live

python scripts/generate-index132-readiness.py `
  --external-evidence <approved-evidence.json> `
  --require-release-ready
```

Use the [staging evidence template](https://github.com/k0jir0/Ambrosia/blob/stagingfix/docs/operations/index133-staging-evidence.template.json)
and [broader release template](https://github.com/k0jir0/Ambrosia/blob/stagingfix/docs/operations/index132-external-evidence.template.json).
The strict commands must fail until their required gates have approved evidence.
Neither a successful deploy nor a readiness artifact alone certifies research
quality, recovery readiness, or public-beta suitability.

### Legacy documentation

The [AWS migration runbook](https://github.com/k0jir0/Ambrosia/blob/stagingfix/docs/operations/AWS_MIGRATION_RUNBOOK.md) contains
historical migration and rehearsal procedures. Older deployment guides, Render
service URLs, and migration-only environment variables may remain in the
repository for reference. They are not prerequisites for normal AWS releases or
local development. Use the current workflow for deployment requirements rather
than following an archived "deploy now" or percent-complete report.

## Known limitations

The September 2026 source audit identified gaps between a completed workflow
object and validated analysis:

- **Initial reviews are drafts:** [the generator](https://github.com/k0jir0/Ambrosia/blob/stagingfix/services/api/app/review_engine.py)
  uses template critiques and tests, a pending historical analogue, and a fixed
  initial confidence value. Creating a review does not retrieve its source URLs.
- **Verification is incomplete:** claim-verification coverage and missing-source
  disconfirmation checks need correction before their pass labels can be treated
  as substantive evidence validation.
- **Fallbacks are not research:** generated market data can lose its explicit
  synthetic label during evidence construction. Browser fallbacks can preserve
  a local review after API failure. Inspect origin and persistence state.
- **Quantitative outputs need qualification:** the controlled backtest in
  [day6.py](https://github.com/k0jir0/Ambrosia/blob/stagingfix/services/api/app/day6.py) generates seeded synthetic metrics, not a
  historical strategy simulation. Position-size units and heuristic risk and
  confidence calculations need correction or clearer boundaries.
- **Quality gates are not yet sufficient:** the unsupported-claim threshold in
  the Ollama evaluator has an inverted comparison. Passing schema or fixture
  tests does not establish model accuracy or investment usefulness.
- **Client and feature parity remains work:** mobile decision writeback and
  experimental modules should not be assumed equivalent to the governed web
  workflow. Feature flags and worker configuration affect what is available.

The next reliability milestone is a narrow end-to-end review using authentic,
inspectable evidence, complete claim verification, honest abstention, consistent
units, and a durable human decision. These limitations are documented here, not
claimed to have been fixed by this README update.

## Claims boundary

Do not claim returns, alpha, enterprise-grade security, compliance, model
improvement, AWS production hosting, paid customers, retention, or revenue
without the scoped evidence and approvals named in the release claims register.
Guided data is a dated illustrative sample, not live market data or a customer
result.
