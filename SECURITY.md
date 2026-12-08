# Security and product scope

TicketSafe is a local product prototype with fictional events and test funds. It has not received an independent security audit. Never deposit real funds or connect real wallets. The customer-facing design does not make the demo accounts, reviewer controls or server suitable for public operation.

## Enforced protections

- Issuer, owner, gate and refund-reviewer authorization in the contract.
- Immutable event policy, bounded issuance and one current owner.
- Exact payment, current listing revision and atomic ownership/held-payment changes.
- Held funds for every purchase until admission or approved refund; no early seller withdrawal.
- Pending claims block listing, proof generation and admission.
- Gate admission releases each held purchase once; approved review refunds each buyer once and voids the ticket.
- A 20-purchase cap bounds settlement/refund loops.
- No unrestricted token transfer or approval bypass.
- Pull-payment credits with OpenZeppelin reentrancy protection.
- Typed entry signatures bound to current owner, gate, nonce, chain, contract and random demo instance.
- Unused/unlisted/non-void checks, short proof expiry and one successful redemption.
- Loopback HTTP binding, Host/Origin checks, explicit mutation header, input limits, response CSP and no exposed RPC port.

The 38 contract and HTTP tests include permission failures, payment conservation, full-chain refunds, conflicting transactions and isolation between tickets. They check declared behavior; they cannot establish all possible security properties.

## Operational trust and remaining risks

| Risk                                                  | Current boundary and needed work                                                                                                                                    |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Anyone can select a preview account or presenter role | Intentional local simulation. Real operation needs authentication, separate permissions and user-approved payments.                                                 |
| Invalid external ticket                               | Sample inventory is issued within this contract. No uploaded PDF validation, external barcode replacement or real venue integration exists.                         |
| False or dishonest refund decision                    | A trusted reviewer resolves a claim. The contract does not establish whether entry actually failed. Evidence, investigation, appeals and accountability are needed. |
| Funds remain held                                     | No event-end timeout, automatic escalation, no-show payout or automatic refund deadline exists. Without admission or approved review, funds remain in the contract. |
| Claim delays all sellers in a resale chain            | Every purchase remains held until the final outcome. Review service expectations and the seller-liquidity tradeoff need validation.                                 |
| Copied pass wins first use                            | Single-use checking does not prove physical identity. Add secure gate challenges, transport and admission procedures.                                               |
| Compromised organizer/reviewer or gate                | Fixed authorities in MVP. Role separation, governance, revocation and key rotation need design.                                                                     |
| Lost key or payment-provider reversal                 | Recovery and real payment reconciliation are absent. Test credits are not bank or payment-processor balances.                                                       |
| Side payments, wallet sales and bots                  | Cannot be prevented by this contract alone.                                                                                                                         |
| Network outage and admission queues                   | No offline fallback. Local timing does not measure public-chain performance.                                                                                        |
| Privacy                                               | Wallet histories can reveal associations. The prototype stores coded claim reasons, not personal evidence; a real service needs a separate evidence/privacy design. |
| Persistence and scale                                 | In-memory chain; restart discards state. The adapter is intended for small demonstrations, not a public indexed marketplace.                                        |

A buyer may report only once in an ownership period. A rejected claim can be followed by entry or resale, and a subsequent purchase opens a new claim period. This is a bounded prototype rule, not a complete customer-appeal policy. A real support system must define how new evidence and disputed decisions are handled.

## Dependency audit, December 8, 2026

`npm audit` reports **3 high-severity entries**: Zod 3.25.76 and its dependency paths through `@nomicfoundation/hardhat-zod-utils` and Hardhat. These entries refer to the same underlying [Zod collection-validation denial-of-service advisory](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5). Hardhat 3.24.0 requires Zod 3, while the advisory identifies a fix in Zod 4.6.6. Forcing a major-version replacement would violate Hardhat's declared dependency contract.

This demo does not accept user-supplied Hardhat configuration and does not expose a JSON-RPC listener. Application request bodies are bounded, and the HTTP API passes fixed action names and validated arguments. This narrows exposure but does not erase the advisory. Recheck upstream fixes before broader deployment. The GitHub CI dependency-audit step reports this finding as informational; compilation and functional tests remain required.

Pinned compatible overrides use `ws` 8.23.1 and `tmp` 0.2.7 to address the other findings encountered during setup. Do not run `npm audit fix --force` blindly: suggested changes can downgrade major application dependencies and break the project.

## Reporting a prototype bug

Open a repository issue with the reproducible action sequence and error text. Do not include real wallet keys, passwords, admission credentials, complaint evidence or personal data.
