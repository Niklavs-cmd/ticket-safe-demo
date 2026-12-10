# Product completion

TicketSafe is a fan resale marketplace with held payments and reviewed refunds. The local prototype must demonstrate the customer experience without real payments, wallets or venues. A seller-submitted sample ticket is not an authenticity certificate.

## Acceptance criteria

- Discover events with complete dates, venues, descriptions and available prices.
- Register and sign in to a persistent local customer account with a private session.
- Give each registered customer their own simulated wallet and ticket inventory.
- Restrict event management, gate checks, refund review and testing controls to an authenticated admin.
- Add a sample ticket as a fan, with explicit seller-submitted provenance and duplicate-reference protection.
- List an eligible owned ticket within its price cap; review and publish the listing.
- Buy the exact listing shown, receive ownership, and see the held payment.
- Resell a purchased ticket while all payments remain protected.
- Admit the current holder once; reject expired, stale or reused passes.
- Report an entry problem, freeze the ticket during review, and demonstrate approval or decline.
- Credit each buyer on an approved refund, or each seller after settlement; collect credits once.
- Preserve confirmed activity through process restart; explicit reset starts a fresh scenario.
- Recover from changed listings, failed requests and uncertain responses without false success or duplicate effects.
- Use the main journeys with a keyboard and a narrow viewport, with readable validation and progress states.
- Present ordinary customer tasks without repeated demonstration wording or account impersonation; keep test controls separate.
- Keep setup, tests, security limits and usage documentation consistent with the program.
- Publish only product code, tests and documentation; verify CI for the pushed revision.

## Ordered work record

| Work | State | Completion evidence |
| --- | --- | --- |
| Inspect branch, history, instructions and existing behavior | Complete | Clean baseline `d066ec1`; existing contract and HTTP paths inspected |
| Select architecture and interface changes | Complete | Durable execution, complete Event records, shared mutation recovery |
| Durable local execution and restart recovery | Complete | Recovery, interrupted-save, exact-retry, reset and process-crash tests pass |
| Complete Event catalog and fan submission | Complete | Validation, duplicate reference, ownership and deadline tests pass |
| Customer interaction and accessibility improvements | Complete | Desktop journeys and 390-pixel layouts inspected; checkout keyboard navigation and focus restoration checked |
| Registration, login and admin authorization | Complete | Password/session and HTTP account-boundary tests pass; registration/login checked in browser |
| Decide no-show settlement policy | Complete | Release after event end + 24 hours unless a claim is pending; attendance stays separate |
| Review and verify integrated journeys | Complete | 95 automated checks pass; independent review findings fixed; browser and mutation checks recorded in VERIFICATION.md |
| Refresh documentation | Complete | Account setup, recovery, deadlines, administration and product walkthrough match the implementation |
| Verify each published revision | Revision-specific | Required Windows and Linux results are recorded in the pull request and GitHub Actions |

## Scope assumptions

All inventory and money remain simulated. Fan submission records a reference and provenance; it neither imports a real provider ticket nor validates an outside barcode. Customers have local password-protected accounts. Administrators manage events, gate operation and support decisions without impersonating customers. Reset and clock advancement are separate testing controls. Public-service account recovery, email verification, payment services, venue integrations and evidence collection remain future work.

Buyers may report a problem through the 24-hour claim window after the event ends. Unclaimed held payments become payable after that deadline. An open claim pauses release until support resolves it. Successful admission can release funds earlier. A no-show settlement does not count as admission.

Presentation files and their generation sources remain outside this repository.
