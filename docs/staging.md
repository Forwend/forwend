# Staging CI

- `main` is the development branch. Task branches merge through PRs and must pass local `verify` and any
  required review. Automatic GitHub Actions runs are disabled for PRs into main and pushes to main.
- `staging` is the batch-validation branch. Its push event runs all required and CI-only checks fresh (`harness.py check --ci`).
  - One job runs each lane of the [check registry](config.json) side by side (`check --ci --lane NAME`).
  There is no additional PR-triggered run. CI deploys nothing; the Dokploy environment below is configured separately.
- Each staging job allows 30 minutes for setup, all fresh checks and cleanup. Individual check limits remain in the check registry.
- Jobs restore only tool and compiler caches, never check results. Every check still runs.
  - Bun packages, keyed by `bun.lock`.
  - Go modules and build cache, one cache per lane, keyed by `go.mod` and `go.sum`.
  - The Next.js build cache of web and the example merchant, in the `main` lane, keyed by `bun.lock`.
- A new push to staging cancels the run still in progress.
- PostgreSQL uses the official `postgres:17` image directly from Docker Hub. GitHub-hosted runners are
  [exempt from its public-image pull rate limit](https://docs.github.com/en/enterprise-cloud%40latest/actions/reference/limits).
  Avoid the AWS public mirror here: its data limit can fail service startup before any repository check runs.
- `delivery.requireRemoteChecks: false` in [check registry](config.json) applies to normal task delivery into the
  configured base, `main`. The default is true when omitted. It permits absent remote checks, never missing local
  verification, failed/skipped checks, authentication errors or a stale verification record.
- Keep staging free of independent commits. From a clean checkout, fetch origin, switch to staging, fast-forward
  it to `origin/main` with `git merge --ff-only origin/main`, then push staging when a batch is ready. Each push
  consumes one full CI run; promote deliberately, not after every task. Do not squash or delete staging.
- A failed run keeps each check's full log as the `check-logs-<lane>` artifact for 7 days; the job log shows only its end.
- A staging push happens before CI reports a result. Treat only a passing run for that exact commit as validated;
  do not deploy or release an unverified batch. Fix failures on a task branch, merge into main, then promote again.

# Dokploy staging

- Deployment source: [infra/docker-compose.yml](../infra/docker-compose.yml).
- Local PostgreSQL uses [infra/docker-compose.local.yml](../infra/docker-compose.local.yml), through the existing backend commands.
- The stack runs PostgreSQL, the API, worker, signer, webhooks sender and web app.
- Only the web service receives a public domain. Browser API requests pass through its `/api/v1` rewrite.
- The API applies migrations before becoming healthy. The worker, signer, webhooks sender and web app wait for that check.
- API startup enables USDC on Base Sepolia, Arbitrum Sepolia and Arc Testnet, plus OUSD on Tempo Moderato, before checking their factories.
- This applies to fresh and existing databases. Each API restart enables those four pairs again, without duplicating rows.
- Other token pairs keep their existing settings.
- Tempo appears in Networks with its profile switch off by default; the owner can turn it on.
- Restarting services preserves each profile’s switch choices.
- Set `ENABLE_TESTNET_USDC=0` to keep the database's current network settings unchanged at startup.
- PostgreSQL keeps its data in the `postgres-data` named volume. Keep the Dokploy service and Compose project name stable.
- Keep one worker and one signer. Their existing database locks prevent duplicate work during restarts.
- The executor must already be authorized by the deployed factories and funded for gas on every enabled chain.
- The API never receives the executor key. The signer never receives Privy or email credentials.
- The webhooks sender receives only the database URL and `WEBHOOK_SECRET_KEY`.
- The independent canary runs on another host; see [money safety](backend/money-safety.md#canary).

## Dokploy settings

1. Create a Compose service with type **Docker Compose** and the Forwend Git repository.
2. Set the repository build path to `/` and Compose Path to `./infra/docker-compose.yml`.
3. Select `staging` after its exact commit passes CI. Keep automatic deployment disabled to avoid deploying before CI finishes.
4. Enable **Isolated Deployments** so every service shares a private network.
5. Paste the variables below into **Environment** and save.
6. Point the staging domain's DNS address record to the VPS.
7. Add the domain in **Domains**, selecting service `web`, container port `3000` and path `/`.
8. Enable HTTPS with Let's Encrypt. Use the same HTTPS origin in `PUBLIC_WEB_URL`.
9. Add that origin to the Privy app's allowed domains and its applicable redirect settings.
10. Deploy, inspect service logs, then run the checks below.

- Dokploy handles proxy labels through [Compose Domains](https://docs.dokploy.com/docs/core/docker-compose/domains).
- [Isolated Deployments](https://docs.dokploy.com/docs/core/docker-compose/utilities) keeps service names separate from other projects.
- Dokploy [environment variables](https://docs.dokploy.com/docs/core/docker-compose#environment) are passed explicitly to each service by this Compose file.
- The web image uses Next.js [standalone output](https://nextjs.org/docs/app/api-reference/config/next-config-js/output).
- Privy's app ID and the support inbox are embedded during the image build. Changing either requires rebuilding web.

## Environment

- These are all variables read by the staging Compose file.
- `docs-check` fails when this table and the Compose file name different variables.
- Copy provider values from the ignored package `.env` files or their provider dashboards.
- Store any local staging copy in `apps/backend/.env.dokploy`; keep secrets out of tracked files.
- Use a hexadecimal database password so it needs no escaping inside the generated database URL.

| Variable | Value |
|---|---|
| `POSTGRES_USER` | `forwend` |
| `POSTGRES_PASSWORD` | A new random hexadecimal password. |
| `POSTGRES_DB` | `forwend` |
| `ENABLE_TESTNET_USDC` | `1` by default; API startup enables the three supported USDC testnet pairs and Tempo OUSD. `0` leaves network settings unchanged. |
| `ENABLE_MAINNETS` | Empty by default. Chain IDs such as `8453,42161,5042,4217`: API startup switches those live chains on (R-222). |
| `PUBLIC_WEB_URL` | Your staging HTTPS origin, without a trailing slash. |
| `NEXT_PUBLIC_PRIVY_APP_ID` | The test Privy app ID; must match the secret below. |
| `PRIVY_APP_SECRET` | That test Privy app's secret from `apps/backend/.env`. |
| `EXECUTOR_PRIVATE_KEY` | The authorized executor key from `apps/backend/.env`. |
| `RPC_ENDPOINT_SECRETS` | Backend-only JSON map of secret references to complete private URLs; see [RPC operations](backend/rpc.md). |
| `RPC_RATE_PER_SECOND` | `10` by default. Also sets the shared weighted budget to 800 units/second, 160 for the api and 640 for worker and signer; see [RPC pacing](backend/architecture.md#running-the-loop). |
| `POLL_INTERVAL` | `5s` by default, for the worker and signer. |
| `RESEND_API_KEY` | Existing send-only Resend key; empty leaves emails queued without sending them. |
| `EMAIL_FROM` | `Forwend <notifications@mail.forwend.com>` by default; use a sender verified by Resend. |
| `EMAIL_POSTAL_ADDRESS` | Optional sender address for email footers; empty omits it. |
| `SUPPORT_EMAIL` | The monitored support inbox. Email footers name it, and the web build puts it in the pay page's Need help. |
| `TRUST_PROXY_HEADER` | `1` on staging: Traefik sets `X-Forwarded-For` to the client's address, so public Pay is limited per payer (R-188). |
| `WALLET_MFA` | `1` once Privy dashboard > User management > Authentication > MFA allows both passkeys and the authenticator app (D-49, R-219): an owner sets up both before a first send or export. The web build reads it. Empty or `0` leaves the gate off. |
| `COINGECKO_API_KEY` | Optional CoinGecko Demo plan key for display prices (R-178); empty calls without a key. |
| `ONECLICK_API_KEY` | Optional NEAR Intents 1Click partner key for cross-chain payments (D-123, Q-18); empty calls without one, and each conversion costs the payer 0.25% more. The api and the worker read it. |
| `CROSSCHAIN_OFF` | `0` by default. `1` stops new cross-chain quotes for every profile, as during an incident at NEAR Intents (R-240). The api reads it; the worker still follows open quotes. |
| `X402_FACILITATOR_URL` | Empty by default, which leaves agent payments off (R-260). `https://api.cdp.coinbase.com/platform/v2/x402` is Coinbase's facilitator. The api reads it. |
| `CDP_API_KEY_ID` and `CDP_API_KEY_SECRET` | A Coinbase CDP API key, which Coinbase's facilitator needs (D-129). Both or neither. |
| `WEBHOOK_SECRET_KEY` | 32 random bytes in base64, from `openssl rand -base64 32`. Compose refuses to deploy without it. It opens the saved signing secrets; under another key, deliveries stop. |

- Compose sets `DATABASE_URL`, `API_ADDR`, `RPC_ALLOW_LOOPBACK=0`, `PRIVY_APP_ID` and `PRIVY_JWKS_URL` internally.
- The web build fixes `API_URL=http://api:8080`. Its runtime sets `NODE_ENV`, `HOSTNAME` and `PORT`.
- The web runtime also sets `API_URL=http://api:8080`: `/embed` asks the api before a page may frame it (R-168).
- `POSTGRES_PORT` is local only. The staging database has no host port.
- `PRIVY_TEST_EMAIL` and `PRIVY_TEST_OTP` are browser test credentials, excluded from deployment.
- `DEPLOYER_PRIVATE_KEY` and `REFUND_AUTHORITY_PRIVATE_KEY` are contract tooling credentials, excluded from deployment.
- `CANARY_*` belongs to the separate canary host. Test overrides `RESEND_API_URL`, `ECB_RATES_URL`, `COINGECKO_API_URL`, `ONECLICK_API_URL` and `ONECLICK_SIGNER_KEY` are excluded.
- Startup refuses `ONECLICK_SIGNER_KEY` unless `ONECLICK_API_URL` is a loopback fake (D-124).

## Verification

- Before deploying, validate and build from the repository root:

```sh
docker compose --env-file apps/backend/.env.dokploy -f infra/docker-compose.yml config --quiet
docker compose --env-file apps/backend/.env.dokploy -f infra/docker-compose.yml build
```

- In Dokploy, PostgreSQL, API and web must be healthy. Check worker and signer logs for `worker ready` and `signer ready`.
- The webhooks log must show `webhooks ready` with `on=true`.
- Redeploy all backend services after changing activation settings. The signer checks gas on every newly enabled chain before reporting ready.
- Sign in and confirm Balances, Receive and New invoice list USDC on Base Sepolia, Arbitrum Sepolia and Arc Testnet.
- Networks also lists Tempo OUSD, initially off. Turn it on and confirm it becomes an invoice payment option.
- Check the public homepage and API rewrite, replacing the example domain:

```sh
curl --fail --silent --show-error https://staging.example.com/ -o /dev/null
curl --silent --show-error -i https://staging.example.com/api/v1/invoices/not-a-token
```

- The second command must return HTTP 404 with the API's `invoice_not_found` error.
- `curl https://staging.example.com/api/v1/status` shows each service; every one should be `operational` or `off`.
- Sign in with Privy, create an invoice, pay with testnet tokens and wait for settlement.
- Confirm both the owner and pay pages show paid, and the profile wallet receives the test tokens.
- Restart through Dokploy and confirm the invoice remains in the database.
- Changing `POSTGRES_PASSWORD` alone does not rotate an existing database password. Change the database role password before redeploying matching credentials.

## Release over SSH

- Use these steps when a release does not go through the Dokploy screen. A release needs the owner's explicit yes.
- The server's address, user and key are not in this repository. Set them in the shell as `HOST` (`user@address`) and `KEY`.
- `APP` below is the Compose project name, and `CODE` is its folder: `/etc/dokploy/compose/$APP/code`.

1. Push the commit to `staging` and wait until CI passes for that exact commit:

```sh
git push origin SHA:refs/heads/staging
gh run list --branch staging --commit SHA
```

2. Read the server's commit, then send only the new commits, as the server needs no access to GitHub:

```sh
ssh -i "$KEY" "$HOST" "git -C $CODE rev-parse HEAD"
git fetch origin
git bundle create release.bundle OLD_SHA..origin/staging
scp -i "$KEY" release.bundle "$HOST:/root/"
```

3. On the server, note the settings, fast-forward, and check that the settings did not change:

```sh
cd "$CODE"
sha256sum infra/docker-compose.yml infra/.env
git bundle verify /root/release.bundle
git fetch /root/release.bundle refs/remotes/origin/staging
git merge --ff-only FETCH_HEAD
sha256sum infra/docker-compose.yml infra/.env
rm /root/release.bundle
```

   - Dokploy keeps its own edit in the server's Compose file. When a release changes that file, the merge stops.
   - Then release through the Dokploy screen, which writes its edit again. Never discard the edit by hand.

4. Tag the running images, so the way back needs no build:

```sh
docker tag forwend-backend:local forwend-backend:before-SHA
docker tag "$APP-web:latest" "$APP-web:before-SHA"
```

5. Build and start with Dokploy's own Docker Compose, about 4 minutes. Add `--dry-run` for a first look:

```sh
P=$(docker ps -qf name=dokploy.1)
docker exec -w "$CODE" "$P" docker compose -p "$APP" --env-file infra/.env -f ./infra/docker-compose.yml \
  up -d --build --remove-orphans > /root/deploy-SHA.log 2>&1
```

6. Run the checks under [Verification](#verification). Read the database only in a read-only session:

```sh
PGOPTIONS="-c default_transaction_read_only=on" psql
```

7. When all is well, delete the log and the `before-SHA` tags.

- To go back, tag the kept images as `forwend-backend:local` and `$APP-web:latest`, then run step 5 without `--build`.
  - Migrations are not undone. Go back only when the old code works with the new tables.
