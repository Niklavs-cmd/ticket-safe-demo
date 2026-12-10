# Product verification

Verified locally on Windows with Node.js 24.15.0 on December 10, 2026. GitHub Actions runs the same required checks on Windows and Linux for each published revision.

## Automated checks

- `npm run check`: JavaScript syntax and Solidity compilation passed.
- `npm test`: 95 tests passed, with no skipped or failed tests.
- A clean `npm ci` with dependency installation scripts disabled completed successfully. The local EVM, compiler and bundled native build dependencies loaded successfully.

The suite covers purchase accounting, resale chains, full refunds, one-time admission, authorization, registration, session expiry, event metadata, reference uniqueness and exact deadline boundaries. Recovery checks include process crashes, exclusive data-directory access, interrupted saves, corrupt or incompatible state, reset rollback, stale checkouts and safe retries after uncertain responses.

Independent review covered correctness, readability, architecture, security and performance. Findings about cross-tab identity, stale deployments and retired-account request recovery were fixed and received regression coverage.

Targeted mutation checks removed a refund guard, weakened a deadline boundary and inverted event eligibility. Each caused the corresponding test to fail. A body-size mutation initially exposed missing boundary coverage; the added test then rejected that mutation. All temporary mutations were restored.

## Browser checks

The running application was exercised through its actual interface:

- Register and sign in as distinct customers; add a ticket, publish a listing, buy and resell it.
- Generate the current holder's pass, admit it as administrator, and reject reuse.
- Open a claim, approve it as administrator and collect the refund once.
- Restart the process and retain the signed-in session and ticket state.
- Reject a checkout opened before another tab resets the installation, with a readable recovery action.
- Release an undisputed no-show payout after the deadline without reporting that the holder attended.
- Verify normal account menus, hidden customer access to administration and collapsed administrator test controls.

Desktop screenshots and real 390-pixel layouts were inspected for the marketplace, event details, checkout, ticket submission, registration and event administration. An event-detail overflow was fixed and rechecked. Tab and Shift+Tab moved through checkout controls; Escape closed the dialog and restored focus to the purchase button. Route and error headings received focus as intended. These checks are a focused accessibility pass, not a complete screen-reader or device certification.

## Limits

No real payment processor, external ticket provider or venue was used. Account details and funds used for checks were fictional. The local browser inspection helper, saved application state and presentation materials are excluded from the repository.

The dependency audit reports three high-severity entries through the development toolchain's Zod 3 dependency. Details and operating boundaries are in [SECURITY.md](../SECURITY.md). Functional checks do not replace a production security audit.
