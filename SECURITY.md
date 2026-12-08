# Security and scope

This is a classroom MVP for local use. It has not received an independent security audit. Never deposit real funds or connect real wallets. Do not deploy this demo server or its known development accounts to a public network.

## Protections implemented and tested

- Contract authorization for issuance, listing and redemption.
- Immutable event policy, bounded issuance and one current owner.
- Exact payment, current listing revision and atomic ownership/proceeds settlement.
- No unrestricted token transfer or approval bypass.
- Pull-payment credits with OpenZeppelin reentrancy protection.
- Typed entry signatures bound to the current owner, gate, nonce, chain, contract and randomized demo instance.
- Unused/unlisted checks, short proof expiry and one successful redemption.
- HTTP loopback binding, Host/Origin checks, explicit mutation header, limited actions, input validation, response CSP and no exposed RPC port.

## Residual risks

| Risk                                             | Demo treatment / further work                                                             |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------- |
| Everybody can choose a role                      | Intentional local simulation. Real users need authentication and wallet consent.          |
| Fake real-world event or invalid external ticket | Issuer is trusted. External validation/import is not implemented.                         |
| Copied pass wins the first-use race              | Single use only. Add a gate challenge, secure transport and admission procedures.         |
| Compromised issuer or gate                       | Fixed authorities in MVP. Production governance, revocation and key rotation need design. |
| Lost key, dispute or cancelled event             | Recovery, refund funding and dispute processes are out of scope.                          |
| Side payments, wallet sale, bots                 | Cannot be prevented by this contract alone.                                               |
| Network outage and admission queues              | No offline fallback. Local timing is not a public-chain performance benchmark.            |
| Privacy                                          | Wallet histories can reveal associations. A public deployment needs privacy assessment.   |
| Persistence                                      | Chain is in memory. Restart discards all state.                                           |
| Unbounded use                                    | Designed for small demonstrations, not a public service or large indexed event store.     |

## Dependency audit, December 8, 2026

`npm audit` reports **3 high-severity entries**: Zod 3.25.76 and its dependency paths through `@nomicfoundation/hardhat-zod-utils` and Hardhat. These entries refer to the same underlying [Zod collection-validation denial-of-service advisory](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5). Hardhat 3.24.0 requires Zod 3, while the advisory identifies a fix in Zod 4.6.6. Forcing a major-version replacement would violate Hardhat's declared dependency contract.

This demo does not accept user-supplied Hardhat configuration and does not expose a JSON-RPC listener. Application request bodies are bounded, and the local HTTP API passes fixed action names and validated arguments. This narrows exposure but does not erase the advisory. Recheck upstream fixes before any broader deployment. The GitHub CI dependency-audit step reports this finding as informational; compilation and functional tests remain required.

Pinned compatible overrides use `ws` 8.23.1 and `tmp` 0.2.7 to address the other findings encountered during setup. Do not run `npm audit fix --force` blindly: the suggested changes can downgrade major application dependencies and break the project.

## Reporting

For a reproducible local-demo bug, open a repository issue with the action sequence and error text. Do not include real wallet keys, passwords, admission credentials or personal data.
