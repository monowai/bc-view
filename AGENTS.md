# bc-view

Next.js frontend for the Beancounter financial transaction processing system.

## Related Repositories

**IMPORTANT:** Before starting work, review these related repositories for system-wide context:

| Repository  | Path             | Purpose                                                                        |
| ----------- | ---------------- | ------------------------------------------------------------------------------ |
| bc-domain   | `../bc-domain`   | **Read first** - System architecture, Auth0, service URLs, cross-service flows |
| bc-deploy   | `../bc-deploy`   | Kubernetes/Helm deployment, OpenAPI endpoints, debugging                       |
| beancounter | `../beancounter` | Spring Boot backend services (Kotlin source code)                              |

Key resources in bc-deploy/CLAUDE.md:

- Service ports (HTTP and Actuator)
- OpenAPI/Swagger URLs: `http://kauri.monowai.com:{actuator-port}/actuator/openapi`
- RabbitMQ management, health checks, debugging commands

## Technology Stack

- **Framework**: Next.js 16 with React 19
- **Language**: TypeScript 5.x
- **Styling**: Tailwind CSS 4.x + Sass
- **Authentication**: Auth0 (`@auth0/nextjs-auth0`)
- **Data Fetching**: SWR
- **Testing**: Jest 30 + React Testing Library
- **Build Tool**: Yarn 1.22 / Node.js 20+
- **Monitoring**: Sentry

## Development Commands

```bash
yarn dev           # Start with Turbopack (fast refresh)
yarn build         # Production build
yarn test          # Run tests with coverage
yarn test:watch    # Watch mode
yarn lint          # ESLint + markdownlint
yarn prettier      # Format code
yarn typecheck     # TypeScript checks, including our own .d.ts files (lib check on)
yarn check-imports # Validate import paths
```

## Local Development Setup

### 1. Environment Configuration

**Secrets should be set in your shell environment** (e.g., `.zshrc`, `.bashrc`):

```bash
# Add to your shell profile - never commit these
export AUTH0_CLIENT_ID='your-client-id'
export AUTH0_CLIENT_SECRET='your-client-secret'
export AUTH0_SECRET='your-32-byte-hex-value'  # generate with: openssl rand -hex 32
```

Then in `.env.local`, reference shell variables for secrets and set non-sensitive config:

```bash
# Auth0 - secrets come from shell environment
APP_BASE_URL='http://localhost:3000'
AUTH0_DOMAIN='beancounter.eu.auth0.com'
# AUTH0_AUDIENCE is configured in src/lib/utils/auth0.ts (not an env var in v4)

# Backend services (point to local or remote)
BC_DATA='http://localhost:9510'      # or kauri.monowai.com:30610
BC_POSITION='http://localhost:9500'  # or kauri.monowai.com:30600
BC_EVENT='http://localhost:9520'     # or kauri.monowai.com:30630

# Message broker (choose one)
BROKER_TYPE='RABBIT'                 # or 'KAFKA'
RABBIT_URL='localhost:5672'
RABBIT_EXCHANGE='bc-trn-csv-dev'
# OR
KAFKA_URL='localhost:9092'
KAFKA_TOPIC_TRN='bc-trn-csv-dev'
```

Next.js automatically merges shell environment variables with `.env.local`.

### 2. Running Locally

```bash
# Against remote kauri services (easiest)
BC_DATA='http://kauri.monowai.com:30610' \
BC_POSITION='http://kauri.monowai.com:30600' \
BC_EVENT='http://kauri.monowai.com:30630' \
yarn dev

# Against local backend (requires beancounter services running)
yarn dev
```

### 3. Testing Auth Flow

The app requires authentication. Auth callbacks only target port 3000, but the browser token
works across bc-view instances on other worktree ports. Before assuming the session is
unauthenticated, test your testing port in the browser for an active token.

For local testing:

1. Navigate to `http://localhost:3000`
2. Click login - redirects to Auth0
3. After login, session stored in cookies
4. API routes proxy authenticated requests to backend

## Project Structure

```
src/
├── components/
│   ├── errors/      # Error handling, boundaries
│   ├── features/    # Feature components (holdings, portfolios, transactions)
│   ├── layout/      # Header, navigation
│   └── ui/          # Reusable UI components
├── lib/utils/
│   ├── api/         # Backend configuration, fetch helpers
│   ├── broker/      # Kafka/RabbitMQ message broker abstraction
│   ├── holdings/    # Holdings calculations, sorting
│   └── trns/        # Transaction utilities
├── pages/
│   ├── api/         # Next.js API routes (auth proxy)
│   ├── holdings/    # Holdings views
│   ├── portfolios/  # Portfolio management
│   └── trns/        # Transaction entry (trade, cash, events)
└── providers/       # React context providers

styles/              # Global Sass styles
types/               # TypeScript type definitions
tests/               # Test utilities and fixtures
```

## Path Aliases

Configured in `tsconfig.json`:

```typescript
import { Something } from "@components/ui/Something"
import { fetchHelper } from "@utils/api/fetchHelper"
import { HoldingType } from "@types/holdings"
```

**`@lib/*` and `@utils/*` both resolve to `src/lib/utils/*`** at compile
time (`tsconfig.json`), but **`@lib/api/*` BREAKS at runtime** — the
Next.js bundler fails to resolve it and returns 500. A pre-commit hook
(`scripts/check-imports.js`) blocks `@lib/api` imports for this reason.

Rules for new code:

- API fetch helpers: **must** use `@utils/api/...` (e.g.,
  `@utils/api/fetchHelper`). Never `@lib/api/...`.
- Other lib subdirs (assets, independence, broker, etc.): either alias
  works; prefer `@lib/...` for consistency with newer code.
- Never `@lib/utils/...` — double-`utils`; the alias already points
  inside `src/lib/utils/`.

AI reviewers get this wrong; reject any suggestion that rewrites
`@utils/api/*` to `@lib/api/*`.

## API Routes

Most API routes go through a centralised handler (`src/lib/api/createApiHandler.ts`)
that applies Auth0 v4 session handling and proxies to the backend. ~11 routes import
`@auth0/nextjs-auth0` directly (register, admin-check, trns/import, assets/_,
portfolios/_, holdings/weights, admin/services).

The v3 helper `withApiAuthRequired` has been removed — use `auth0.getSession(req)`

- `auth0.getAccessToken(req, res)` for manual access-token handling.

Common proxy routes:

| Endpoint                  | Backend     | Purpose                |
| ------------------------- | ----------- | ---------------------- |
| `/api/portfolios`         | bc-data     | Portfolio CRUD         |
| `/api/holdings/[code]`    | bc-position | Portfolio holdings     |
| `/api/trns/*`             | bc-data     | Transaction operations |
| `/api/corporate-events/*` | bc-event    | Corporate actions      |
| `/api/assets/[id]`        | bc-data     | Asset lookup           |
| `/api/currencies`         | bc-data     | Currency list          |

## Message Broker

Supports both Kafka and RabbitMQ for CSV imports:

```typescript
// Automatically uses BROKER_TYPE from environment
import { getBroker } from "@lib/broker"

const broker = getBroker()
await broker.send(csvData)
```

## Key Pages

| Route                                        | Purpose                                |
| -------------------------------------------- | -------------------------------------- |
| `/portfolios`                                | List user portfolios                   |
| `/holdings/[code]`                           | View portfolio holdings with valuation |
| `/portfolios/trades/[portfolioId]/[assetId]` | Trade history                          |
| `/trns/trade`                                | Redirects to the portfolio list        |
| `/trns/cash`                                 | Enter cash transaction                 |
| `/trns/events/[portfolioId]/[assetId]`       | Corporate event transactions           |

## Testing

```bash
# Run all tests
yarn test

# Watch mode for development
yarn test:watch

# Run specific test file
yarn test src/components/features/holdings/__tests__/Summary.test.tsx
```

Test files are colocated with source in `__tests__` directories.

### Shared Fixtures

Domain-type builders live at `src/test-fixtures/beancounter.ts`, exposed via
the `@test-fixtures/*` path alias (wired into both `tsconfig.json` and
`jest.config.js`). Use these instead of hand-rolling `Portfolio` / `Position` /
`Holdings` shapes — keeps fixtures consistent as types evolve.

```ts
import {
  makePortfolio,
  makePosition,
  makeHoldingGroup,
  makeHoldings,
  makeAsset,
  makeCashAsset,
  USD,
  NZD,
  SGD,
} from "@test-fixtures/beancounter"

const position = makePosition({ price: 150, quantityValues: { total: 100 } })
const holdings = makeHoldings({
  holdingGroups: { Equity: makeHoldingGroup({ positions: [position] }) },
})
```

Each builder accepts a `Partial<T>` overrides object. `makePosition` also
accepts a top-level `price` shortcut that sets `priceData.close`.

### Global Jest Mocks

Common cross-cutting mocks live in `jest.setup.js` — **don't re-mock these
locally** unless you need per-test overrides:

| Module                       | Behavior                                               |
| ---------------------------- | ------------------------------------------------------ |
| `next/router`                | `useRouter` returns fixed shape with `push: jest.fn()` |
| `next/link`                  | Renders as plain `<a href>`                            |
| `react-markdown`             | Renders `<div data-testid="markdown">{children}</div>` |
| `remark-gfm`                 | No-op                                                  |
| `@auth0/nextjs-auth0/client` | `useUser` returns mock user, providers pass through    |
| `global.fetch`               | Returns `{ data: [] }`                                 |

Override locally only when the test asserts on a specific call (e.g.
`expect(mockPush).toHaveBeenCalledWith(...)`) or stubs different state per
test (`(useRouter as jest.Mock).mockReturnValue(...)`).

## TDD Workflow

Follow Red-Green-Refactor:

1. **Write failing test first** - Cover expected behavior
2. **Implement minimal code** - Just enough to pass
3. **Refactor** - Improve while keeping tests green
4. **Lint** - Lastly, lint the code and resolve warnings and errors then rerun the tests

```bash
# Typical TDD cycle
yarn test:watch  # Keep running in terminal
# Write test -> Watch fail -> Implement -> Watch pass -> Refactor
```

## React Compiler

React Compiler is enabled (Next 16 / `eslint-plugin-react-hooks` v7). All
`react-hooks/*` rules are at **error** level in `eslint.config.mjs` — CI
blocks any new compiler bailout. `yarn lint` is the gate.

**Don't add `"use no memo"` or `@ts-expect-error react-compiler`.** Fix the
bailout instead. Intentional bailouts are scoped via
`// eslint-disable-next-line` at the call site, with a comment explaining
why. Acceptable patterns (currently allowed):

- **External-trigger effects** — modal-open reset, URL `?action=...`
  side effects, `phases/displayCurrency` mark-stale (`MovePositionDialog`,
  `HoldingActions`, `StressTestTab`). Listing the omitted dep changes
  behaviour (re-fires on every state tick), not just shuts the linter up.

**Common false bailouts and how to clear them:**

- **Pure helper inside component** — hoist to module scope, type the arg
  directly instead of `(typeof someState)[0]`. See `getNetRentalIncome` in
  `ContributionsStep.tsx`.
- **Effect dep is a fresh fn from a hook** — wrap the function in
  `useCallback` inside the source hook (deps must themselves be stable —
  SWR's `mutate` is). Then the consumer can list it honestly. See
  `useIndependenceSettings.updateSettings`.
- **Inline object/array prop causing child re-render** — `useMemo` at the
  call site or hoist a constant if truly static.

When in doubt: prefer refactoring the _source_ (hook author) over
suppressing at the _consumer_ — one fix removes N suppressions.

## Debugging

```bash
# Node.js inspector
yarn node-debug
# Then open chrome://inspect

# Check for import issues (prevents 500 errors)
yarn check-imports
```

## Common Issues

**Auth redirect loop**: Check `APP_BASE_URL` matches actual URL

**Backend connection refused**: Verify `BC_DATA`, `BC_POSITION`, `BC_EVENT` URLs are accessible

**CORS errors**: Backend services must allow origin from `APP_BASE_URL`

**Message broker connection failed**: Check `RABBIT_URL` or `KAFKA_URL` and `BROKER_TYPE`

## Standards

General rules are in the harness plugin: [ways of working](../monowai-harness/plugins/mh/standards/ways-of-working.md),
[TypeScript, React and Next.js](../monowai-harness/plugins/mh/standards/typescript.md), [client calls](../monowai-harness/plugins/mh/standards/client-calls.md)
and the [standards index](../monowai-harness/plugins/mh/standards/README.md). This app is the model for the TypeScript
standard. What follows is specific to this app.

## Styling and dev-server notes

- **Tailwind with cascade layers: keep an icon library's display rules off the icon element.**
  Unlayered icon-font rules such as `.fas` can beat a layered `hidden sm:inline`.
  Put display utilities on a wrapper `<span>`. Run the failing browser test again
  after a CSS fix, before you start the full suite.
- **Tailwind: class-based dark mode with semantic tokens.** Enable the variant
  with `@custom-variant dark (&:where(.dark, .dark *))` and toggle a `.dark` class on
  the root element. Do not fall back to `prefers-color-scheme`; the user's choice
  wins.
- **Wide views lift their own width cap.** Keep the page frame one width on every
  view so the header never moves. A view that needs more room lifts the cap in its
  own styles.
- **A dev server can serve a stale bundle.** After edits to many files, the page
  renders and the console is clean, but your change is missing. This looks like a
  render bug. Fetch the loaded script chunks and search them for a string that only
  the new code has. If it is absent, restart the dev server. A browser hard reload
  does not help.
- **Allow time for the first paint after a restart.** In dev it can take 20 to 40
  seconds. Read `document.body.innerText` before you decide the page is broken.
- **Never delete the build cache folder while the dev server runs.** The bundler can
  then fail every request, including font loading. Serve a branch from the checkout
  that already has a warm cache.
- **CI artifact upload: include hidden files.** `actions/upload-artifact` drops
  dot-prefixed paths such as `.next/` unless `include-hidden-files: true` is set. The
  image then rebuilds without the public build-time variables, and the browser bundle
  ships them as `undefined`.
- **Public build-time variables go to every build path.** Pass a `NEXT_PUBLIC_*`
  value to the CI build step and to the image build arguments. Assert after the build
  that the value is present in the client chunk, so a missing value fails the build.

## Docker Build

```bash
# Standard build
docker build . -t monowai/bc-view

# With specific broker URL
docker build --build-arg KAFKA_URL=host.minikube.internal:9092 . -t monowai/bc-view
```

Output is `standalone` mode for containerized deployment.

### CI build pipeline

`.github/workflows/build.yml` flow:

1. **`build` job (CI runner)** — runs on every push and PR. Compiles `.next/`,
   runs the Sentry DSN pre-build and post-build guards as a fast-fail signal.
   Uploads `.next/` + `public/` + `package.json` + `yarn.lock` as the
   `build-output` artifact **only when the docker job will run** (push to
   `main` or `workflow_dispatch + build_image`). PR builds skip the upload
   entirely, so they don't consume artifact storage.
2. **`docker` job (matrix, main / workflow_dispatch only)** — downloads the
   `build-output` artifact. The Dockerfile's builder stage detects `.next/`
   in the context and reuses it (skipping `yarn build`); if `.next/` is
   missing (e.g. local `docker build`) it falls back to running `yarn build`
   inside the container with `NEXT_PUBLIC_SENTRY_DSN` from `--build-arg`.
   Either path ends at the same post-build `RUN` assertion that the DSN's
   project ID appears in the instrumentation-client chunk — image build
   fails if not.

Critical configuration:

- `actions/upload-artifact@v6+`: `include-hidden-files: true` is **required**.
  Without it the action silently drops dot-prefixed paths like `.next/`. This
  is the trap PRs #762–#766 chased: artifact appeared to upload but `.next/`
  was missing, Dockerfile rebuilt without `NEXT_PUBLIC_*` secrets, browser
  bundle shipped with `undefined` DSN.
- `NEXT_PUBLIC_SENTRY_DSN` must be in both the CI `Build application` step
  env AND the docker job's `build-args`. Belt-and-suspenders so the fallback
  rebuild path is also covered.
- The Dockerfile's post-build assertion runs against the final `.next/` that
  the runner stage will COPY, so neither path (handoff or rebuild) can ship
  a missing DSN.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
