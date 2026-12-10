# Architecture and protection rules

TicketSafe combines a customer marketplace, local account authentication and an administrator panel with a real local EVM. The Node.js application owns the test signers; customers do not connect wallets or approve external payments. This trust model is suitable for the local prototype only.

## Execution and storage

~~~mermaid
flowchart LR
    Browser[Customer and admin interface] --> HTTP[HTTP authorization]
    HTTP --> Accounts[Account and session database]
    HTTP --> Application[Serialized application module]
    Application --> Commands[Validated commands]
    Commands --> EVM[Local EVM contract]
    Application --> Journal[Durable transaction journal]
    EVM --> State[Complete marketplace snapshot]
    State --> Browser
~~~

| Module | Responsibility |
| --- | --- |
| `server/auth.mjs` | Accounts, password hashing, sessions and local rate limits |
| `server/http.mjs` | Bounded local requests, session authorization, private state filtering and static files |
| `server/application.mjs` | Ordered commands, durable completion, retries, rollback, recovery and due payouts |
| `server/journal.mjs` | Checksummed atomic file replacement and exclusive process ownership |
| `server/commands.mjs` | Validated named contract actions |
| `server/catalog.mjs` | Complete event metadata, sample schedules and reference normalization |
| `server/chain.mjs` | Compilation, network, test wallets, deployment, signatures and snapshots |
| `contracts/TicketSafe.sol` | Ownership, capacity, price caps, claims, settlement and admission invariants |
| `web/api.js` and `web/model.js` | Pending-request recovery and permitted customer actions |
| `web/app.js` and `web/presenter.js` | Customer journeys and administrator controls |

State reads, commands, reset and due settlement share one queue. Request parsing and password hashing happen outside it, so a slow request body does not freeze unrelated application work.

Each mutation checkpoints the EVM, executes the command, checks due payouts and persists new blocks and deployment metadata before acknowledgement. Save failures roll back chain and metadata changes. The journal retains signed transactions, timestamps, transaction hashes, receipt status and completed request IDs. Recovery replays transactions and checks their results before reattaching the saved contract. Contract/toolchain incompatibility and damaged records stop recovery rather than replacing data.

The journal has a 16 MiB limit. It is not a public-marketplace database or index. SQLite holds the process lock; a separate SQLite database stores accounts and sessions. Back up the entire data directory with the application stopped.

## Identity and privacy

Registration creates a local account and deterministic test wallet, funded through a recorded organizer transfer. Passwords are salted and hashed with scrypt. Session cookies are HttpOnly and SameSite=Strict; the database stores token hashes. Sessions expire after eight hours. Names and emails stay outside contract activity, in the account database and the signed-in user's session response.

HTTP derives a customer's role from the session and rejects a conflicting supplied role. Customer actions always use that account's wallet, including for administrators. Administrative actions require an administrator session and use the separate organizer or gate signer. There is no customer-identity switch. All signer material is reproducible development material; it must never secure real assets.

Customer responses exclude the administrator ledger and unrelated balances. Customers see their tickets and transaction relationships plus available listings. These restrictions do not hide blockchain history from the local operator.

## Events, inventory and purchases

An Event has an immutable contract policy: name, face value, fee basis points, capacity and start/end timestamps. Venue, city, category, artwork and descriptive text live in the persisted catalog. Snapshots join these by Event ID. Dates display in Europe/Riga time; event-form inputs use the browser's local time.

A Ticket retains its owner, listing revision, admission nonce and separate `used`, `voided` and `settled` flags. Seller-submitted tickets retain their provenance. Reference normalization ignores case, spaces and hyphens; only a hash reaches the contract. One event cannot accept the same hash twice. Issued and submitted tickets share capacity. This establishes local uniqueness, not external authenticity. Initial inventory belongs to seeded test wallets; these are not registered customer accounts or selectable login identities.

Each ticket stores at most 20 Purchases: seller, buyer, amount and fee. A Credit is a withdrawable amount still inside the contract. Claims store bounded reasons and review status, without personal evidence or free-text complaints.

## Settlement and deadlines

Checkout binds the exact amount to the current listing revision. Ownership changes, the listing clears and the purchase joins the held balance atomically. Reselling does not pay earlier sellers.

| Outcome | Credits | Ticket result |
| --- | --- | --- |
| Admission | Each sale's seller proceeds and organizer share | Used and settled |
| Approved claim | Every purchase's full amount to its buyer | Voided and settled |
| Deadline passes without a pending claim | Each sale's proceeds and organizer share | Settled without attendance |
| Pending claim | None | Held for review |

For each purchase, `fee = floor(price * feeBps / 10000)` in wei. If Mara sells to Leo for 80 and Leo resells to Nora for 90 at a 5% share, settlement releases 76 to Mara, 85.5 to Leo and 8.5 to the organizer. An approved refund instead credits Leo 80 and Nora 90. The event share is not a separate platform fee, and the organizer's contract credit is separate from the administrator's personal customer wallet.

Listing, checkout, issuance, submission and admission stop at event end. Early admission remains possible in the test environment. The current buyer may report through `endsAt + 86400`, inclusive. `releaseExpired` becomes valid strictly afterward, while payment remains held and no claim is pending. Settlement clears any listing and cannot repeat. A rejected overdue claim allows settlement; approval refunds it. Pending reviews have no automatic decision or escalation deadline.

The application invokes due settlement every 30 seconds, on reads and before commands, and at startup. It reconciles EVM time with elapsed wall time and journals necessary clock advancement. Administrators can advance the clock under the collapsed Test controls. The contract has no background scheduler; a public deployment would need an operational transaction sender.

Withdrawal clears a credit before the external call and uses OpenZeppelin reentrancy protection. Failed transfer reverts the clearing. Settlement changes credits without invoking recipient callbacks.

## Entry passes

EIP-712 messages contain ticket ID, owner, gate, nonce, deadline and deployment ID. The domain includes chain ID and contract address. Passes normally last three minutes and never extend beyond event end.

Admission checks current ownership, authorized gate, listing and claim state, signature and expiry. It records one use and settles atomically. Ownership, listing and claim transitions invalidate previous passes. Restart preserves the deployment; explicit reset replaces it and invalidates old passes.

A copied unexpired pass can race its holder. There is no physical identity check, camera integration, venue challenge or offline gate. Single-use admission does not verify an external ticket.

## Deliberate limits

There are no unrestricted ERC-721 transfers or approvals that bypass resale rules. The organizer also acts as reviewer. Evidence collection, appeals, real provider imports, payment processing, email verification, password recovery, public hosting and independent security review remain outside the implementation.

One Hardhat node executes actual bytecode and returns local receipts and logs. It does not demonstrate distributed consensus, public-network finality or venue throughput.
