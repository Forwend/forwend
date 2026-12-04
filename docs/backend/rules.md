# Backend code rules

Read this before adding files or packages. These rules apply the official
[Go layout guide](https://go.dev/doc/modules/layout), [package naming advice](https://go.dev/blog/package-names)
and [interface guidance](https://go.dev/wiki/CodeReviewComments#interfaces).

## Layout

`structure-check` enforces the import, environment-variable, `init()` and package-name rules. Keep the current Go
backend; do not copy frontend folders or NestJS layers into it.

Most `internal/` packages say what they own in their package comment (`go doc ./internal/<name>`). These have none:

- `httpapi/router.go`: `NewMux` adds the shared middleware, then mounts every module's `Routes`.
  `server.go`: `Serve` drains requests and shuts down.
- `httpapi/mid/`: sign-in, profile access (`Guards`), rate limits and security headers.
- `httpapi/httpio/`: JSON in and out, the error shape and its codes, query parsing.
- `httpapi/paymentio/`: payment JSON that the invoice, checkout and payment modules share; not a module.
- `httpapi/<name>api/`: one module per API area. `moneyapi` holds balances, activity, transactions and the statement.
  `reauthapi` holds the Confirm it's you codes; `x402api` holds agent payments.
- `httpapi/tests/`: API tests through the whole router, one file per feature.
- `database/`: the connection pool and the embedded migrations in `migrations/`.
- `outbound/`: an HTTP client that connects only to public addresses.
- `databasetest`, `historytest`, `ledgertest`: test helpers for their package.

- `cmd/` owns startup, wiring and process lifetime. Reusable behavior belongs in a named `internal/` package.
- Group by domain (`profile`, `invoice`, `ledger`), not global `services/`, `repositories/` or `controllers/`
  packages. A directory is a Go package boundary, not just a visual folder.
- Start a small feature in one or two files. Split a growing package into files by operation, such as
  `create.go`, `signup.go` or `reopen.go`. Do not move unrelated operations into `service.go`, or split files only
  to meet a line count.
- Add a subpackage only when it has its own responsibility and a small usable public interface. If two proposed
  packages constantly need each other's private details, keep them together.
- HTTP handlers parse and validate the request shape, apply route authorization, call a feature operation, and map
  the result to HTTP. Domain services own business decisions and transactions. Keep HTTP request/response structs
  at the HTTP boundary and domain types with their domain.
- A new API area is a module, `internal/httpapi/<name>api/`, mounted by one line in `router.go`.
  - `routes.go` has `func Routes(mux, guards, deps...)`, listing its routes and the guard each needs.
  - `model.go` holds its request and response JSON; handler files are named for what they do.
  - Route-specific limits stay in their module.
- API tests go through `httpapi.NewMux` like a client and live in `internal/httpapi/tests/`, one file per feature.
  Unit tests stay beside their package, helpers in `<package>test`, fixtures in the owner's `testdata/`, and
  cross-process flows in `e2e/`.
- The operation owns its transaction boundary. Keep handwritten SQL with its feature, in a dedicated file when
  it grows; do not add a repository interface just to move files.
- Do not edit generated code; regenerate it. Adding a SQL-generation tool is a separate task.

## Naming

- A package name is short, lowercase and one noun. No stutter: `invoice.Service`, not `invoice.InvoiceService`.
- Constructors name their type: `invoice.NewService`, `watcher.NewChain`. Bare `New` only when it returns the type
  named like the package.
- Files: descriptive lowercase names, with underscores for multiple words (`payment_readiness.go`). Name a file for
  its operation (`invoice/create.go`), not `invoice_service_impl.go`.
- Keep domain structs, constants and errors with their owner, not central `types.go` or `constants.go` files.
  Export only what another package needs.

## Code

- Config: one loader per set of needs (`LoadAPI`, `LoadWorker`) in `internal/config`.
- Dependencies come through constructors. No mutable global dependencies; named errors and embedded migration files
  are allowed.
- `context.Context` is the first parameter of anything doing I/O.
- Errors: wrap with `%w`; expected failures are sentinel errors (`invoice.ErrConflict`). Never panic on input.
- Interfaces only for an external boundary tests must replace (Privy) or two real implementations. Declare a
  small interface in the consuming package and return concrete types from constructors.
- Money: decimal strings in JSON, never `float64` (the root AGENTS.md money rule).
- Logs: `log/slog` (the root AGENTS.md secret rule applies).
  - A request logs its route pattern (`r.Pattern`), never its path: a path can carry a link token.
- New dependency only when stdlib can't do it in a few lines; say why in the PR.
- HTTP API: [api.md](api.md). Money and chain code: [money-safety.md](money-safety.md).

## Tests

- Real Postgres and real Anvil with the real contracts. No SQL or chain mocks (D-17).
  - `databasetest.Migrated(t, database.Migrate)` copies a template migrated once per migration set; it is fast.
  - `databasetest.New(t)` is an empty database, for tests that migrate step by step.
  - The template stays in the local Postgres as a cache (`test_template_<hash>`); a new migration set replaces it.
  - `chaintest` deploys and sends over RPC, never through a forge or cast process per call.
  - Code that waits on a chain takes its poll interval as a field, so a test on Anvil polls in milliseconds.
- Tests follow [Which tests to keep](../workflow.md#which-tests-to-keep); table tests for rules.
- `go test -race` runs in the backend check.
- In `httpapi/tests`, `ledger`, `settlement`, `database` and `e2e/`, each top-level test calls `t.Parallel()`: it owns its database and Anvil (R-257).
  - A test that writes process-wide state stays sequential: `slog.SetDefault`, `http.DefaultTransport`, `chain.EthUSD`.
  - Go runs every sequential test before the parallel ones, so a parallel test never sees such a write.
  - Package variables shared by tests stay read-only.

## Errors and shutdown

- Database functions add operation context with `%w`; services translate expected failures to named domain errors.
  HTTP handlers use `errors.Is` to map those errors to the API response. Log unexpected errors once at the boundary.
- `cmd/api` wires config, database and listener. `httpapi.Serve` owns request draining and its deadline; close the pool
  after it returns.
