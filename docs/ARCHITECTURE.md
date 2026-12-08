# Architecture and protection rules

## Trust boundary

The customer interface offers event discovery, checkout, resale, My tickets and entry-problem reporting. Presenter tools expose the simulated gate, refund reviewer, event setup and technical evidence. Neither a customer-looking account menu nor the separated presenter screen provides authentication: the local server controls every pre-funded demo signer.

The browser sends a named action and role to a loopback-only Node.js adapter. The adapter submits transactions through ethers. Solidity enforces issuer, holder, reviewer and gate permissions. The reviewer uses the same fixed address as the organizer in this MVP. A real service needs separate operational roles, user consent and key management.

Hardhat executes actual EVM bytecode and returns receipts, logs, block numbers and gas charges. A single development node does not demonstrate distributed consensus, public-network finality or realistic admission throughput.

The HTTP adapter allows a fixed action set, checks Host and Origin, requires JSON and a custom mutation header, bounds request size and serializes state reads, transactions and reset. It exposes no general JSON-RPC endpoint. Contract tests also exercise competing transactions directly, bypassing that HTTP queue.

## Stored data

| Object     | Relevant data                                                                                    |
| ---------- | ------------------------------------------------------------------------------------------------ |
| Event      | Name, face value in wei, organizer fee basis points, capacity and issued count                   |
| Ticket     | Event, owner, listing price/revision, admission nonce, used/voided status and claim state        |
| Purchase   | Seller, buyer, paid amount and calculated fee; the API derives settlement status from the ticket |
| Credit     | Withdrawable amount belonging to a recipient                                                     |
| Deployment | Fixed organizer/reviewer and gate addresses, random deployment identifier                        |

Each ticket retains its purchase chain, up to 20 purchases. The snapshot reports `protectionStatus` as `not_purchased`, `held`, `under_review`, `released` or `refunded`; `claimStatus` is `none`, `pending`, `rejected` or `approved`. Accounts expose held purchase/sale amounts separately from withdrawable credits.

Claim reasons are bounded codes: entry refused, event cancelled or other. No personal evidence, free-text complaint, email or identity document is stored on-chain. Wallet histories remain visible; absence of names does not imply anonymity.

## Ticket and claim transitions

```mermaid
stateDiagram-v2
    [*] --> Owned: issue sample ticket
    Owned --> Listed: owner lists within cap
    Listed --> Owned: cancel listing
    Listed --> Owned: buy and append held purchase
    Owned --> UnderReview: current buyer reports issue
    UnderReview --> Owned: support declines claim
    UnderReview --> Voided: support approves full-chain refund
    Owned --> Used: authorized gate admits and settles
    Used --> [*]
    Voided --> [*]
```

Only `buy` changes an existing ticket's owner. `issue` creates a new right; it cannot reassign an old one. There is no unrestricted transfer or ERC-721 approval route. That preserves the resale and protection rules at the cost of generic NFT wallet/marketplace compatibility.

Entry requires an unused, unlisted, non-void ticket with no pending claim. A pending claim also blocks listing and new entry proofs. A report can be submitted only by the current holder of a purchased, unused, unlisted ticket, once during that ownership period. A declined claim restores entry and listing; a later purchase starts a new claim period. An approved claim permanently voids the ticket.

## Held-payment accounting

Checkout supplies the ticket ID, the observed listing revision and the exact payment. The contract checks availability, current revision, distinct buyer/seller, purchase-chain capacity and payment amount. In one transaction it changes ownership, clears the listing, advances revision/nonce and appends the purchase to the held-funds chain. It does **not** make seller proceeds withdrawable at checkout.

For each purchase, `fee = floor(price * feeBps / 10000)` in wei. Fees remain held with the rest of the price. All purchases remain pending even when the ticket is resold again. This avoids paying an earlier seller before the final holder discovers an entry problem.

| Scenario                            | Held in contract          | Credits after successful admission | Credits after approved refund |
| ----------------------------------- | ------------------------- | ---------------------------------- | ----------------------------- |
| Alice sells to Bob for 80, 5% share | 80                        | Alice 76; organizer 4              | Bob 80                        |
| Bob then sells to Charlie for 90    | 170 across both purchases | Alice 76; Bob 85.5; organizer 8.5  | Bob 80; Charlie 90            |

Authorized admission settles every held purchase and marks the ticket used atomically. Approved review refunds each purchase's full amount to its buyer and marks the ticket void atomically. The same held amount cannot be both released and refunded. Approval releases no organizer fee. The 20-purchase cap bounds the loops used for both outcomes.

Credits are still inside the contract until recipients withdraw. Withdrawal clears the credit before the external call and uses OpenZeppelin `nonReentrant`; failure reverts the clearing. The contract does not invoke arbitrary recipient callbacks during purchase, admission or claim resolution.

There is no event-end payout, claim deadline, automatic escalation or no-show rule. Without admission or approved review, funds remain held. Support decisions are trusted inputs, not facts independently discovered by the contract. These are material operating-model limits.

## Entry proof

The demo adapter creates a short-lived EIP-712 signature for the selected holder:

```text
Domain: name=TicketSafe, version=1, chainId=31337, verifyingContract=current contract
Entry: ticketId, owner, gate, nonce, deadline, deploymentId
```

The usual deadline is 180 seconds from the later of wall-clock and chain time. The contract rejects expired deadlines and deadlines more than 300 seconds beyond block time. It rebuilds the digest with its current owner, nonce, gate and deployment ID and checks the recovered signer before admitting and settling the ticket.

Ownership, listing and claim changes invalidate previous proofs through nonce changes. After a declined claim, generate a fresh proof. A random deployment ID also prevents restart replay when a fresh deterministic local chain reuses the same address; reset within one process deploys a different address too.

The pass is gate-bound but there is no gate-issued challenge service, proximity check or camera integration. A copied, unexpired proof can race the holder for first use. Single-use admission prevents a second successful redemption; it does not identify the human who enters first or validate an unrelated venue's ticket.

## API and source map

The new protection actions are `reportIssue { ticketId, reason }` and `resolveRefund { ticketId, approved }`. Reports use one of `entry_refused`, `event_cancelled` or `other`. Approval is a Boolean; the server calls the organizer/reviewer signer only when that presenter role is selected. Contract authorization remains authoritative.

| Path                       | Responsibility                                                          |
| -------------------------- | ----------------------------------------------------------------------- |
| `contracts/TicketSafe.sol` | Ownership, held purchase chain, review, settlement and entry invariants |
| `server/chain.mjs`         | Local network, compilation, fixtures, signing and state snapshots       |
| `server/http.mjs`          | Bounded local actions and static files                                  |
| `server/start.mjs`         | One-command application lifecycle                                       |
| `web/`                     | Customer marketplace and separated presenter tools                      |
| `test/`                    | Contract and HTTP integration tests                                     |

## Technical references

- [Solidity security considerations](https://docs.soliditylang.org/en/latest/security-considerations.html)
- [EIP-712 typed structured data](https://eips.ethereum.org/EIPS/eip-712)
- [Hardhat Network Manager](https://hardhat.org/docs/reference/network-manager)
- [ethers v6 documentation](https://docs.ethers.org/v6/)
- [OpenZeppelin cryptography utilities](https://docs.openzeppelin.com/contracts/5.x/api/utils#cryptography)
