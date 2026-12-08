# TicketSafe

**A fan-to-fan ticket resale marketplace with protected checkout.** Discover an event, buy a ticket, resell when plans change, and request a review if admission fails. Payments stay held while the ticket is being traded; successful entry releases the sale proceeds. An approved refund unwinds the ticket's purchase chain.

This is a working product prototype for a university project. Its customer interface is separate from the presenter controls used to simulate different fans, the gate and support. It runs entirely on your computer with fictional events and test funds.

## Run locally

Install [Node.js 24 LTS](https://nodejs.org/) and Git, then:

```sh
git clone https://github.com/Niklavs-cmd/ticket-safe-demo.git
cd ticket-safe-demo
npm ci
npm run demo
```

Open **http://127.0.0.1:3000** after the ready message. Keep the terminal running. On Windows, double-click `start-demo.cmd` from the project directory instead. After dependency installation, the demo needs no internet, wallet extension, public testnet, payment account or venue.

Stop with `Ctrl+C`. Restarting creates a fresh local chain. The reset control in the presenter area restores sample inventory by deploying a new contract; previously generated passes become invalid. Reset preserves test-wallet balances on that chain, while restarting resets them too.

If port 3000 is busy, run `$env:PORT=3001; npm run demo` in PowerShell, or `PORT=3001 npm run demo` on macOS/Linux. Use the printed URL. The server binds to `127.0.0.1`; it is not configured for public hosting.

## The product journey

| Customer task       | What the prototype does                                                           |
| ------------------- | --------------------------------------------------------------------------------- |
| Find an event       | Browse event artwork, prices and available resale tickets                         |
| Buy a ticket        | Transfer ownership and hold the exact purchase amount in one transaction          |
| Change plans        | List an owned ticket at or below its face value                                   |
| Enter the event     | Generate a short-lived signed pass; the authorized gate records one admission     |
| Get paid            | After admission, each seller's proceeds and the event's share become withdrawable |
| Report failed entry | Open a claim for review; support can approve a refund or decline the claim        |

The euro prices in the interface are **sample prices for the product preview**, not real EUR payments. Internally, one displayed unit is `10^15` wei, or `0.001` local test ETH. Test funds have no monetary value. The account menu simulates separate fans; it is not production authentication.

### Successful purchase, resale and entry

1. As Bob, buy Alice's **Riga Afterglow ticket #1 for 80**. Bob receives the ticket; the 80 remains held.
2. In My tickets, list it for **90**, below its **100** face-value cap.
3. Switch the preview fan to Charlie and buy that listing. Charlie owns the ticket, and **170** in total remains held across both purchases.
4. Generate Charlie's entry pass. Use the gate controls in the presenter area to admit him.
5. Admission releases credits of **76 to Alice**, **85.5 to Bob** and **8.5 to the organizer**. Recipients can withdraw their credits separately.
6. Submit the same pass again. The gate rejects it as already used. The transaction ledger shows the recorded actions.

### Failed-entry claim

Start a fresh scenario and buy a ticket. Report an entry problem from My tickets, then use the support controls to review the claim. An approved claim invalidates the ticket and makes each purchase amount refundable to its buyer. For the 80-then-90 example, Bob receives a credit of **80** and Charlie a credit of **90**; neither seller proceeds nor organizer fees are released.

A buyer's report alone does **not** release a refund. The prototype simulates a trusted support decision; it does not collect evidence from a real venue. A declined claim restores the ticket's normal entry/resale flow.

See [the demo guide](docs/DEMO.md) for presentation scenarios and recovery steps.

## What the blockchain enforces

- One current owner, bounded ticket supply and resale at or below face value.
- Exact payment and listing revision, preventing stale checkout and double purchase.
- Held funds for every purchase in a ticket's resale chain, with settlement or refund exactly once.
- A pending claim blocks resale and admission while it is reviewed.
- Only the authorized gate can admit; only the support authority can resolve a refund claim.
- Entry proofs bind the current holder, gate, nonce, chain, contract and random demo instance.
- Pull-payment credits and reentrancy protection for withdrawals.

A maximum of 20 purchases per ticket bounds settlement work. The contract is deliberately not ERC-721 compatible: unrestricted transfers or approvals would bypass the resale and protection rules.

## Product scope

The marketplace uses sample tickets created in its own contract. It does **not** verify arbitrary uploaded PDFs, replace an external venue's barcode, process real payments, or promise that an outside ticket will be accepted. Buyer protection is a settlement and review workflow, not an authenticity certificate.

Real operation would need ticket import/transfer arrangements, dependable admission evidence, independent support procedures, payment services, authentication, event cancellation and deadline policies. No automatic payout or refund deadline is implemented: without admission or approved review, funds remain held. These are explicit product requirements before handling real customers.

## Architecture and verification

The frontend is HTML, CSS and JavaScript. A loopback-only Node.js adapter controls pre-funded demo accounts through ethers. Solidity 0.8.39 and OpenZeppelin provide the ticket contract and signature checks, running on an in-memory Hardhat EVM. The ledger displays actual local transaction hashes, receipts and events. A single local node does not demonstrate decentralized consensus or public-network performance.

```sh
npm run check
npm test
npm audit
```

`check` validates JavaScript syntax and compiles the contract. The 38 tests exercise purchase/settlement/refund invariants, competing transactions, invalid proofs, authorization and local HTTP flows. No running demo server is needed. Functional tests are not an independent security audit.

The dependency audit recorded on December 8, 2026 has **3 high-severity reports through Hardhat's Zod 3 dependency**. Compatible `ws` and `tmp` overrides address the other setup findings. The CI audit step is informational; compilation and tests are required. See [SECURITY.md](SECURITY.md).

## Project documentation

- [Architecture, escrow accounting and state transitions](docs/ARCHITECTURE.md)
- [Business model and validation plan](docs/BUSINESS.md)
- [Presentation demo scenarios](docs/DEMO.md)
- [Security boundaries and dependency findings](SECURITY.md)

Only application code, tests and project documentation belong in this repository. Course slides, the final presentation, speaker notes, assets and presentation-generation scripts remain outside it on the author's PC.
