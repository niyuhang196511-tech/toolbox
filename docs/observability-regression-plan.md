# Observability Middleware Regression Plan

## Scope
This plan covers the middleware introduced in PR-01 across all backend services:

- `requestIdMiddleware`
- `createErrorHandler`
- server wiring order (`requestId` before routes, `errorHandler` after routes)

## Test matrix

| Service | Middleware unit tests | Package test script status |
|---|---|---|
| portal | ✅ `tests/middleware.request-id.test.ts`, `tests/middleware.error-handler.test.ts`, `tests/integration.request-id.test.ts` | ✅ `pnpm --filter @toolbox/portal test:middleware` |
| fee-schedule | ✅ `tests/middleware.request-id.test.ts`, `tests/middleware.error-handler.test.ts`, `tests/integration.request-id.test.ts` | ✅ `pnpm --filter @toolbox/fee-schedule test:middleware` |
| company-credit | ✅ `tests/middleware.request-id.test.ts`, `tests/middleware.error-handler.test.ts`, `tests/integration.request-id.test.ts` | ✅ `pnpm --filter @toolbox/company-credit test:middleware` |

## Verification commands

```bash
pnpm --filter @toolbox/portal test:middleware
pnpm --filter @toolbox/fee-schedule test:middleware
pnpm --filter @toolbox/company-credit test:middleware
```

## Reviewer checklist

1. Confirm every backend response contains `x-request-id`.
2. Confirm unhandled errors return `{ error: 'Internal Server Error', requestId }`.
3. Confirm service startup still succeeds after middleware injection.
4. Confirm no route uses `app.use(...)` as an async value source.

## Next incremental work

1. Extract middleware + logger into a shared internal package to remove duplication.
2. ✅ Added lightweight integration tests (`tests/integration.request-id.test.ts`) in portal / fee-schedule / company-credit for request-id propagation.
3. ✅ CI workflow added at `.github/workflows/observability.yml` to run `pnpm test:observability`.


## Repository setting required

- Configure branch protection in GitHub to mark **Observability Checks / observability** as a required status check.
