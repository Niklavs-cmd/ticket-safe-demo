# Demonstration and troubleshooting

## Before showing the project

1. Run `npm ci` while internet is available. Node.js 24 LTS is the recommended runtime.
2. Run `npm run check` and `npm test`.
3. Run `npm run demo`, open the printed loopback URL and keep the terminal open.
4. Begin with a fresh process or use Organizer studio / Reset demo. Choose Bob.

No wallet extension, testnet faucet, real venue, camera or external account is needed. The QR image and the text field encode the same signed proof.

## Primary demo

Use the walkthrough in the README. Ticket #1 starts with Alice, listed at 80 DEMO. Show the 76/4 split, Bob's ownership, a successful admission and rejection of a repeated pass. The ledger contains actual contract event records.

## Additional scenarios

| Scenario              | Steps                                                                                | Expected result                                                   |
| --------------------- | ------------------------------------------------------------------------------------ | ----------------------------------------------------------------- |
| Issue a ticket        | Organizer creates an event and issues to Charlie                                     | New owner and ticket ID appear in the ledger and Charlie's wallet |
| Cancel resale         | Alice cancels ticket #3's listing                                                    | It disappears from the marketplace and can create an entry pass   |
| Refresh stale view    | Open two tabs, buy a listing in one, attempt the old checkout in the other           | Transaction rejected; refresh updates the visible state           |
| Old pass after resale | Alice creates a pass for #2, lists it, Bob buys it, Gate submits Alice's pass        | Invalid owner proof                                               |
| Expired pass          | Create a pass, wait more than three minutes, then submit it                          | Expired proof rejected; generate a new pass                       |
| Wrong role            | Try an organizer transaction as a fan through the API                                | Contract rejects the sender                                       |
| Above-cap price       | Normal form validates the maximum; run the contract test for a direct bypass attempt | Smart contract rejects the transaction even without the form      |
| Reset                 | Organizer resets, then Gate submits an old pass                                      | Proof belongs to another instance                                 |

The contract tests cover competing buyers and redemptions directly. A browser demo across two tabs also illustrates stale state, but it is not a load test.

## Troubleshooting

- **Page cannot connect:** keep the server terminal open and use the exact printed URL. There is no external hosting dependency.
- **Port is busy:** use `PORT=3001` (see platform-specific README instructions).
- **Proof expired:** create a new entry pass. Use the pass promptly after demonstrating other screens.
- **Ticket listed:** cancel its listing before generating an entry pass.
- **Ticket already used:** this is expected on repeated admission. Reset for a new run.
- **Listing changed:** another action changed that ticket. Refresh before purchasing.
- **Install fails on a different Node version:** use Node.js 24 LTS, then rerun `npm ci`.
- **Restart changes everything:** state is intentionally in memory. No real data needs migration.

## Verification boundaries

Automated tests run in seconds on a local EVM, but their elapsed time is not a public-blockchain latency measurement. The test suite checks the declared invariants, not all possible attacks. Browser validation covers the core path and desktop layout; real device, assistive-technology and production load testing remain future work.
