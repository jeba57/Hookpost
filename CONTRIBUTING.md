# Contributing

1. Fork, then branch: `feature/short-name` or `fix/short-name`.
2. Run the services (`npm run docker:up`), then `npm run migrate`, `npm run typecheck` and `npm test`.
3. Add a test for any new behaviour. Keep commits short: `feat: add stripe provider`, `fix: handle empty body`.
4. Open a pull request that says what changed and why.

To add a webhook provider, add one entry to `packages/shared/src/providers.ts` (signature check, event id header, event type) and a test.
