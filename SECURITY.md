# Security and product scope

TicketSafe is a local prototype with fictional events and test funds. It has not received an independent security audit. It must not receive real funds, real barcodes, payment credentials or confidential complaint evidence. Local registration and administrator permissions do not make it ready for public hosting.

## Implemented protections

- Passwords are salted and hashed with scrypt. Session tokens are random, stored as hashes and expire after eight hours. Cookies are HttpOnly and SameSite=Strict; logout invalidates the session.
- HTTP derives customer identity from the session for every account, including administrators. Administrator permissions protect event setup, admission, review, clock advancement and reset. No account can select a different customer's identity for purchases or listings.
- Local registration/sign-in limits and bounded concurrent password hashing constrain repeated requests. Account data stays separate from the chain journal.
- Loopback binding, Host/Origin checks, a custom mutation header, content-type validation, body size/time limits and a restrictive content security policy constrain local requests. No general JSON-RPC endpoint is exposed.
- The contract enforces holder, issuer, gate and reviewer permissions, capacity, price caps, exact payment, listing revision and single-use admission.
- Submission references are normalized and hashed. Duplicate hashes for an event are rejected. Only the hash and provenance enter contract activity.
- Every purchase remains held until one settlement outcome. Pending claims block payout, resale and entry. Deadline payout is separate from attendance.
- Settlement work is bounded to 20 purchases. Withdrawals use checks before external calls and OpenZeppelin reentrancy protection.
- Passes bind holder, gate, nonce, chain, contract, deployment and a short expiry. Reset invalidates old deployments.
- A durable journal supports restart and request deduplication. Failed saves roll back local changes; checksums/runtime validation reject damaged or incompatible activity. An operating-system-backed lock excludes concurrent writers.

These are tested controls, not proof of complete security.

## Trust and remaining limits

| Area | Current limit |
| --- | --- |
| Test wallets | Server-controlled deterministic wallets use public development material. Never reuse them with real assets. |
| Administrator | Operates admission and review; customer purchases and listings still use the administrator's own wallet. The organizer is also the reviewer. |
| External inventory | References are not verified with a provider. Hash uniqueness does not establish authenticity or prevent guessing a short reference. |
| Admission | A copied pass can win first use. There is no physical identity check, gate challenge, real venue or offline fallback. |
| Support | Evidence intake, appeals, review deadlines and escalation are absent. An open claim can hold payment indefinitely. |
| Scheduling | The application submits payout transactions. If stopped, settlement waits for restart; the contract does not run a timer itself. |
| Accounts | No email verification, password recovery, multi-factor authentication or public abuse controls. Local rate limits reset with the process. |
| Transport | HTTP is restricted to loopback. Cookies are not configured for a public HTTPS deployment. |
| Privacy | Names/emails are in the local database; wallet relationships remain visible to the operator. Reference hashing is not a privacy guarantee. |
| Storage | The journal has a 16 MiB limit and replays transactions. No production migration, reconciliation or capacity-management system exists. |
| Test controls | Collapsed administrator controls can advance time or reset the active scenario. Reset replaces tickets, claims and contract credits while preserving accounts and test-wallet balances. |

The initial administrator password comes from an environment variable or is printed once. Do not share that terminal output. Bootstrap variables do not change an existing password. Keep the data directory private and stop the app before copying it for backup.

A holder may file only one claim during an ownership period. Rejection does not permit another claim from that holder; a subsequent purchase opens a new claim period. This bounded local rule is not a full customer-appeal policy.

## Dependency audit, December 10, 2026

`npm audit` reports **three high-severity entries** through Zod 3.25.76, `@nomicfoundation/hardhat-zod-utils` and Hardhat. They concern the same underlying [Zod collection-validation denial-of-service advisory](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5). Hardhat 3.24.0 requires Zod 3; the advisory's fixed version is Zod 4.6.6. A forced major replacement would violate the declared dependency contract.

The application uses fixed local Hardhat configuration and exposes no JSON-RPC listener or user-controlled Hardhat configuration. HTTP inputs are bounded and mapped to named commands. This limits the relevant exposure without removing the finding. Recheck upstream fixes before broader deployment.

Compatible overrides pin `ws` 8.23.1 and `tmp` 0.2.7. Installation scripts are disabled in `.npmrc`; compilation and the application use the installed packages directly. Do not run `npm audit fix --force` without reviewing dependency changes and rerunning required checks.

CI treats audit reporting as informational. Syntax, compilation and functional tests remain required on Windows and Linux.

## Reporting a bug

Open a repository issue with the action sequence and error text. Exclude passwords, session cookies, administrator startup output, account databases, real wallet keys, barcodes and personal complaint evidence. Reproduce with invented sample data.
