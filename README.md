# TicketSafe

A working local Ethereum prototype for **issuer-validated tickets, capped resale, atomic payment and one-time admission**. Built for a university demonstration of blockchain for business.

**Everything runs on your computer.** The app uses fictional events, pre-funded test accounts and an in-memory Hardhat EVM (chain ID `31337`). No wallet extension, cryptocurrency purchase, public testnet, external API key or real venue is required. After installing dependencies, the demo works without internet.

## Run the demo

Install [Node.js 24 LTS](https://nodejs.org/) and Git, then:

```sh
git clone https://github.com/Niklavs-cmd/ticket-safe-demo.git
cd ticket-safe-demo
npm ci
npm run demo
```

Open **http://127.0.0.1:3000** after the ready message. Keep the terminal running. On Windows, you can also double-click `start-demo.cmd` from the project directory.

Stop with `Ctrl+C`. Restarting resets the local chain. The Organizer studio also has a reset button that deploys a new contract and restores the sample tickets without restarting the server. Old passes become invalid. Reset preserves test-wallet balances on that chain; restart resets them too.

If port 3000 is busy:

```powershell
$env:PORT=3001
npm run demo
```

On macOS/Linux: `PORT=3001 npm run demo`. Use the printed URL. The server deliberately binds only to `127.0.0.1` and accepts localhost Host headers. Do not expose it through a public tunnel or deploy it as a production service.

## A two-minute walkthrough

1. Keep **Bob · buyer** selected. Review the **Riga Afterglow** ticket, priced at **80 DEMO**, then buy it.
2. The receipt confirms a real local transaction. Bob now owns ticket #1. Alice has a credit of **76 DEMO** and the organizer has **4 DEMO**.
3. Open **My tickets**, create an entry pass for ticket #1, then choose **Open gate demo**.
4. Click **Validate and admit**. The contract records the ticket as used.
5. Submit the same pass again. It fails with **Ticket already used**.
6. Switch to **Alice** and open **My tickets** to withdraw her sale proceeds. Check the **Transaction ledger** for contract events and hashes.

For issuing, choose **Organizer**, create a fictional event and issue a ticket to Alice, Bob or Charlie. For resale, switch to its owner and list it from **My tickets**. You can cancel a listing before creating an entry pass.

`1 DEMO = 0.001 local test ETH`. DEMO is a display unit, not a separate token, fiat money or a redeemable asset. Gas also uses simulated ETH. Fee rounding happens in integer wei.

## What is implemented

| Capability               | Enforcement                                                                                   |
| ------------------------ | --------------------------------------------------------------------------------------------- |
| Recognized ticket origin | Only the deployment's organizer can create events or issue tickets                            |
| Supply limit             | Each event has a capacity checked on-chain                                                    |
| Resale price cap         | Positive listing price cannot exceed that event's face value                                  |
| Organizer share          | Fixed per event, configurable from 0 to 10%                                                   |
| Atomic settlement        | One transaction assigns ownership and credits sale proceeds                                   |
| Stale-listing protection | Buyer submits the exact listing revision and payment seen at checkout                         |
| Entry authorization      | EIP-712 signature from the current holder, bound to gate, nonce, chain, contract and instance |
| Single use               | Authorized gate marks the unused ticket redeemed in one transaction                           |
| Proceeds withdrawal      | Pull-payment credits and reentrancy protection                                                |
| Review evidence          | Actual EVM event log, transaction hashes and block numbers in the interface                   |

The contract is intentionally **not ERC-721 compatible**. It has no unrestricted transfer or approval functions that could bypass the resale policy. Initial issuance assigns a ticket to a fan; a paid primary-sale checkout is outside this MVP.

## Stack and architecture

```mermaid
flowchart LR
    A[Browser: marketplace, wallet, issuer and gate] -->|Local HTTP| B[Node.js demo adapter]
    B -->|ethers test signers| C[TicketSafe Solidity contract]
    C --> D[Hardhat in-memory EVM]
    D -->|State, receipts and events| B
```

- Frontend: HTML, CSS and JavaScript. No CDN assets or frontend build step.
- Server: Node.js HTTP server with a small local demo API.
- Blockchain: Hardhat 3 EDR, ethers 6 and Solidity 0.8.39, compiled from the pinned npm package. No compiler download at runtime.
- Cryptography: OpenZeppelin EIP712, ECDSA and ReentrancyGuard.
- QR encoding: `qrcode`. The gate simulator accepts the same payload as text, so a camera is unnecessary.

The server controls all demo signers. **The role selector is a demonstration convenience, not authentication.** The smart contract checks its callers, but anybody operating this local app can select a demo role. No raw RPC endpoint is exposed.

## Verify the implementation

```sh
npm run check
npm test
npm audit
```

The automated suite has 25 tests, including competing purchases, competing redemptions, unauthorized issuance, stale listings, invalid payments, stale/former-owner proofs, domain separation, expiry, fee accounting and local HTTP flows. It runs on fresh in-memory EVM instances and needs no running demo server. `npm run check` checks JavaScript syntax and compiles the contract.

Browser walkthrough verified: purchase, updated ownership, signed pass, successful gate admission and rejection of the repeated pass. Automated tests are functional checks, not a smart-contract audit or proof of production security.

Dependency audit on December 8, 2026: **3 high-severity reports remain through Hardhat's Zod 3 dependency**. Compatible fixes were applied for `ws` and `tmp` using pinned overrides. See [SECURITY.md](SECURITY.md) for the residual finding and local-only boundary.

## Read more

- [Technical architecture and state transitions](docs/ARCHITECTURE.md)
- [Threat model, limits and dependency findings](SECURITY.md)
- [Demo scenarios and troubleshooting](docs/DEMO.md)
- [Business rationale, alternatives and next steps](docs/BUSINESS.md)

Only application code, tests and project documentation belong in this repository. Course slides, lecture documents, the final presentation, speaker notes and all presentation-generation scripts remain outside the repository on the author's PC.
