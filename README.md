# TicketSafe

A fan-to-fan ticket resale marketplace with protected checkout. Register, find an event, add or resell a ticket, and manage purchases from My tickets. Payments stay held until admission or the end of the claim window. An open claim pauses payout; an approved refund returns every purchase amount in the ticket's resale history.

This university project runs locally with fictional events and test funds. Account registration, passwords, sessions and administrator permissions are implemented. External ticket providers, venues and real payment systems are not connected.

## Run locally

Install [Node.js 24 LTS](https://nodejs.org/) and Git, then:

~~~sh
git clone https://github.com/Niklavs-cmd/ticket-safe-demo.git
cd ticket-safe-demo
npm ci
npm run demo
~~~

Open the printed URL, normally **http://127.0.0.1:3000**, and keep the terminal running. On Windows, `start-demo.cmd` installs missing dependencies and starts the same application. The repository's `.npmrc` disables dependency installation scripts; the application runs without them.

First startup prints the administrator email and a generated password. Save it: the password is shown once. Customers use **Sign in → Create account**. Use invented contact details and a password you do not use elsewhere.

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3000` | Local HTTP port |
| `TICKETSAFE_DATA_DIR` | Project `.local-data` directory | Accounts and saved activity |
| `TICKETSAFE_ADMIN_EMAIL` | `admin@ticketsafe.local` | First administrator's email |
| `TICKETSAFE_ADMIN_PASSWORD` | Generated on first startup | First administrator's password; 10–128 characters |

Administrator variables apply when creating the first administrator; they do not replace existing credentials. The app does not load a `.env` file automatically. For another port in PowerShell, run `$env:PORT=3001` before `npm run demo`; on macOS/Linux, use `PORT=3001 npm run demo`.

Stop with `Ctrl+C`. Restarting recovers confirmed activity and accounts. After dependency installation, no internet connection, wallet extension or public testnet is needed. The server listens only on `127.0.0.1`.

## Try the product

1. **Create an account.** Registration gives you a separate simulated wallet. Buy a listed ticket, or open **Sell tickets → Add ticket** to enter a ticket reference. Use invented references in this test environment.
2. **List a ticket.** Choose an eligible ticket, set a price within face value, review the payout and publish. Seller-submitted tickets retain their provenance after resale.
3. **Buy and manage it.** Checkout transfers ownership and holds the payment. My tickets shows the pass, listing controls, claim deadline and available balance.
4. **Complete the outcome.** An administrator simulates admission or reviews a claim. Admission releases proceeds. Otherwise, undisputed payment becomes payable after event end plus 24 hours.
5. **Collect the balance.** Released proceeds and approved refunds become credits, withdrawable once to the account's test wallet.

The **Admin panel** contains admission, refund review, event setup and contract activity. Reset and clock advancement sit inside its collapsed **Test controls**. Purchases and listings always belong to the signed-in customer, including when that customer is an administrator. Sign out and sign in to a different registered account to try both sides of a resale. See the [product walkthrough](docs/DEMO.md).

## Payment and claim rules

Displayed euros are illustrative: one unit equals `10^15` wei, or `0.001` local test ETH. Test funds have no monetary value.

- Every purchase in a ticket's resale history remains held until settlement.
- Admission before event end releases each seller's proceeds and the event's share.
- A current buyer can report an issue through the final second of the 24-hour claim window after event end. Cancel a listing before claiming.
- A pending claim blocks resale, admission and scheduled payout. Approval refunds every buyer and voids the ticket; decline permits normal settlement.
- After the deadline, an undisputed no-show releases proceeds without recording attendance. Used, refunded and settled tickets cannot be resold.

The application checks due payouts every 30 seconds, on state reads and before commands, and after recovery at startup. The contract still requires a transaction; it does not wake itself. If the application is closed, due payouts wait until it runs again. Pending reviews have no automatic resolution deadline.

## Saved data and recovery

`.local-data` contains the account database, local-chain journal and process lock. Successful changes are saved before acknowledgement. Request IDs let the browser recover an uncertain result without purchasing twice. Use the displayed recovery action before starting another change.

Only one process may use a data directory. Stop the app before copying the whole directory for backup. Keep it private: it contains account details and password hashes. Do not commit it.

**Admin panel → Test controls → Reset test data** deliberately replaces tickets, purchases, claims and contract credits. It preserves accounts and test-wallet balances, invalidates old passes, and seeds future fictional events. It differs from restarting. Point `TICKETSAFE_DATA_DIR` at a new directory for a separate installation.

Corrupt or incompatible activity stops startup instead of silently resetting it. The original data remains available. The journal has a 16 MiB limit and replays local transactions on startup; this is demonstration storage.

## Verification

~~~sh
npm run check
npm test
npm audit
~~~

`check` validates JavaScript syntax and compiles Solidity. Tests cover accounting, permissions, metadata, references, authentication, deadlines, restart/retry recovery, and browser request/policy behavior. CI runs required checks on Windows and Linux with Node.js 24.

The December 10, 2026 audit reports three high-severity dependency entries through Hardhat's Zod 3 dependency. Audit reporting is separate from required functional checks. See [SECURITY.md](SECURITY.md). Tests and interface checks do not constitute a production security audit.

## Documentation

- [Architecture and stored state](docs/ARCHITECTURE.md)
- [Product scope and completion record](docs/PRODUCT.md)
- [Verification evidence](docs/VERIFICATION.md)
- [Event photograph credits](docs/IMAGE-CREDITS.md)
- [Domain glossary](docs/GLOSSARY.md)
- [Business model and operational limits](docs/BUSINESS.md)
- [Product walkthrough](docs/DEMO.md)
- [Security and dependency findings](SECURITY.md)

Course slides, presentation assets, speaker notes and their generation sources remain outside this repository.
