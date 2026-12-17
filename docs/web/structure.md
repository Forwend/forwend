# Web file and folder structure

These are Forwend's placement and naming rules for new code and explicitly scoped refactors (D-11).
Do not move unrelated code while delivering a feature.
Redux Toolkit with RTK Query is the request cache (D-47); this document does not authorize other state tools,
adding services, or creating empty folders.
Create only the parts a task needs. Behavior and design rules remain in [rules.md](rules.md).
`structure-check` enforces kind folders, file names, `.tsx` placement, test folders and import directions.
It also enforces the one `createApi`, no direct `fetch`, raw controls and raw hex colors; its messages state each rule.

## App ownership

```text
apps/web/src/
  app/                         Next.js routes, layouts, metadata, loading and error boundaries (framework files)
  screens/                     full screens that assemble features; one folder per screen
  features/                    product behavior, one folder per domain, every one laid out the same way
  shared/                      code with a concrete purpose and unrelated consumers, laid out like a feature
  store/                       Redux store assembly (store.ts)
  providers/                   application provider composition
  proxy.ts                     Next.js proxy: the /embed frame policy
```

## One layout everywhere

A folder holds one kind of code, so where a thing lives follows from what it is. A feature, `shared/` and a
screen with supporting code use the same kind folders, created only when the first file of that kind exists:

```text
features/invoices/
  api/          invoices-api.ts         RTK Query endpoints (injectEndpoints) and their generated hooks
  schemas/      invoices.ts             Zod schemas for requests and responses; types are inferred from them
  types/        invoices.ts             interfaces and type aliases; unions derived from constants/ with `typeof`
  constants/    invoices.ts             finite values and limits (`as const`); invoices-copy.ts: the feature's text
  lib/          invoices.ts             pure functions: no React, no requests
  hooks/        (balances: use-chart.ts) one hook per file, named after it; a React context lives with its hook
  components/   invoice-detail.tsx      React components, and nothing else is .tsx
  tests/        invoices.test.ts        unit tests of this owner
```

- A file in `types/`, `constants/` or `lib/` is named after its owner or topic (`invoices.ts`, `receive-address.ts`);
  the folder says the kind. A private helper stays in the file of the only code that uses it.
- `shared/` uses the same folders at its top: `shared/components/chains/token-mark.tsx`, `shared/lib/chains.ts`,
  `shared/constants/chains.ts`, plus `api/` (the RTK Query base), `config/`, `assets/`, `examples/` and `hooks/`.
- A screen folder holds its `.tsx` screen and section components; supporting code goes in the same kind folders
  beside them (`screens/app-shell/lib/app-nav.ts`, `screens/landing/sections/hero/constants/hero-content.ts`).
- A feature owns its components, requests, hooks, state, constants and types. Do not use `shared/` for code whose
  owner is unclear: identify the feature first.
- Put component-only props beside the component, domain types in the feature's `types/`, and shared types in
  `shared/types/`. Define each domain concept once; derive related types from the owner (`Pick`, `extends`, an indexed
  type) instead of copying fields. Keep HTTP request and response shapes apart from internal types when they differ.
- Keep finite domain values in `constants/` and derive unions from them.

## Shared owners

Shared owners already exist for money text and parsing, dates, chains and tokens, countries and accepted assets.
So do failed requests, profile API paths, URL parameters, motion classes, list hooks and page parts. Search `shared/lib`,
`shared/constants`, `shared/hooks`, `shared/api` and `shared/components` before writing a helper.

## TypeScript and React conventions

- A component is a function declaration with its props typed on the parameter: `export function TokenMark({ chainId }:
  TokenMarkProps)`.
- Props of an exported component are an `interface <Component>Props` beside it; a private component may type its
  props inline.
- Let TypeScript infer a component's return type; annotate the return type of exported non-component functions.
- Prefer `interface` for object shapes and `type` for unions, mapped types and aliases.
- Use the shared kit (`@forwend/ui-web`) for every control. A link that looks like a button uses `buttonClasses`.
  A raw control is allowed only where the kit has none, in the files `structure-check` lists.
  Add a kit component instead the second time one is needed.

## Landing sections

The landing lives in `screens/landing/`: one folder per section with supporting files, section-only styles beside
their component. Group the hero's rendering and supporting copy together. A folder is useful when a section has
supporting files, not merely because it appears on the page. An image also used by sign-in is shared branding, not
landing-only data: the site bar and the landscape page shared with sign-in live in `shared/components/`.

## Requests, services and hooks

| Kind | Job | Example |
|---|---|---|
| API file | Request definitions, response mapping and request-cache rules | `features/profiles/api/profiles-api.ts` |
| Logic | A meaningful operation independent of React | `features/invoices/lib/invoices.ts` |
| Hook | React state, lifecycle or interaction coordination | `features/profiles/hooks/use-app-session.ts` |
| Component | Rendering and simple event handling | `features/profiles/components/new-profile-form.tsx` |

Logic is plain functions in `lib/`. Do not add a service that only forwards a request, or wrap a generated query
hook without additional behavior. Backend services remain responsible for authorization, transactions and
money rules. Frontend validation does not replace backend validation.

## Redux and request caching

The store holds only the RTK Query request cache. What exists:

- `store/store.ts`: `makeStore`, `AppStore`, `RootState` and `AppDispatch`; one store per tab, never a server-wide
  singleton.
- `providers/store-provider.tsx` (the `(app)` group, inside Privy) and `providers/public-store-provider.tsx` (no
  token: the `(checkout)` group with `/pay`, `/embed` and `/l`, plus `/reminders/<token>` and `/w/<token>`).
- `providers/waiting-store-provider.tsx`: the app shell's store while the profiles load. It never sends a request.
- `shared/api/api-slice.ts`: the one `apiSlice` with the common request setup. Each feature injects its endpoints in
  `features/<feature>/api/<feature>-api.ts` with `injectEndpoints`; no endpoints in the shared file.

No slices, typed store hooks or plain fetch client exist. `shared/api/server-reach.ts` reads the cache with `useSelector`
and `RootState`. Add typed hooks in `store/` and a slice in `features/<feature>/store/` only with the first client
state shared across screens.

Keep menu state, forms and animations local. Put shareable filters in the URL. Use a request cache for server
data; do not also copy the same responses into ordinary slices. Redux is for client state shared across screens.
Profile-specific queries include the profile identity in their cache arguments, and sign-out clears private
cached data. Preserve the project's exact money representation; do not convert amounts to floating point to
fit a store.

Server Components do not read or write Redux. Fetch server-rendered data on the server, in a file `structure-check` allows
(`FETCH_OK`); use RTK Query for client requests. Follow [Redux with Next.js](https://redux.js.org/usage/nextjs) and [endpoint splitting](https://redux.js.org/toolkit/rtk-query/usage/code-splitting).

## Shared UI package

Group by the purpose of the component. The groups below place the current component families; add another only
for a distinct family of real components. Avoid one flat folder for every component in the package.

Families: `buttons`, `forms` (with `date-picker/`), `navigation`, `overlays`, `feedback`, `display` and `payments`
under `components/`; package-wide `hooks/`, `lib/`, `types/` and `icons/`; `index.ts` holds the stable public exports.

- A component starts as one file in its family folder, such as `packages/ui-web/src/components/buttons/button.tsx`.
  When it gains supporting files, give it a folder and name each file after its topic.
  `packages/ui-web/src/components/payments/money/` holds `money.tsx`, `big-amount.tsx` and `token-amount.ts`.
  Keep simple props in the component file. Do not create a folder just to hold a single file.
- Keep related compound parts together: `Menu`, `MenuItem` and `MenuTrigger` share
  `packages/ui-web/src/components/overlays/menu.tsx`.
  Independently maintained components deserve separate files. Split by responsibility, not an arbitrary line limit.
- Put family-only hooks, styles, types and constants in that family; promote them to package-wide folders only
  for real reuse. Avoid a mixed file containing props for unrelated components.
- App features import public `@forwend/ui-web` exports. Package internals use direct local imports, not their own
  root index. Moving files must preserve public names and the kit examples.

## Names, imports and checks

- PascalCase for components and types, `useX` for hooks and verbs for operations. Avoid `manager`, `helpers`,
  `common`, `misc`, numbered files and repeated `global` prefixes that do not explain the responsibility.
- Routes and providers compose the app. Screens import features and shared code. A feature does not import
  another feature's private files. Compose independent features in a screen; any necessary public dependency
  between features must be named in the architecture and remain acyclic.
- Use direct imports inside an owner. Do not add an `index.ts` in every directory. Keep a deliberate public entry
  point where there is a real package boundary. Keep server-only modules out of client import paths and preserve
  small client boundaries; see [Next.js server and client components](https://nextjs.org/docs/app/getting-started/server-and-client-components).
- No repository-wide folder for application tests. The other packages and `apps/example-merchant` keep their `test/`
  folders. Flow and browser tests stay in `apps/web/e2e/`; the live Privy tests share their sign-in setup in
  `e2e/privy/`.
  - Browser tests run fully parallel with no retries (R-257): each test sets up its own state.
  - Go tests follow [backend rules](../backend/rules.md#layout).
- `apps/web/vitest.setup.ts` holds the jsdom setup every web unit test shares: the same-origin `Request` and the modal
  `<dialog>`. Do not copy it into a test file.
- When moving existing tests, update Vitest discovery and prove the same tests still run. Update aliases, package
  exports, fixtures and docs with a move.
- A structure refactor preserves routes, rendered behavior, API contracts and package exports. Run the existing
  relevant unit, type, build and browser checks through the harness. Do not install new state tools as part of a move.
