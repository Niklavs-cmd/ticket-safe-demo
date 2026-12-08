# Architecture and invariants

## Trust boundary

The browser sends a named action and a demo role to a loopback-only Node server. The server selects a pre-funded Hardhat signer and submits a transaction through ethers. The contract enforces issuer, holder and gate permissions. This arrangement removes wallet setup from a classroom demonstration; it does not offer user authentication or noncustodial key management.

Hardhat executes Solidity bytecode in an actual local EVM. It produces receipts, logs, block numbers and gas charges. A single development node does not demonstrate distributed consensus, fault tolerance, finality on a public network or realistic throughput.

The HTTP adapter allows a fixed set of actions, checks the Host and Origin headers, requires JSON and a custom header for mutations, limits request size, and serializes requests across reads, transactions and reset. It exposes no general JSON-RPC endpoint. Server serialization makes UI snapshots consistent. Contract tests also submit competing transactions directly, bypassing that adapter.

## On-chain data

| Object     | Fields                                                                                      |
| ---------- | ------------------------------------------------------------------------------------------- |
| Event      | Name, face value in wei, organizer fee in basis points, capacity and issued count           |
| Ticket     | Event ID, current owner, active price or zero, listing revision, admission nonce, used flag |
| Proceeds   | Withdrawable credit for each recipient                                                      |
| Deployment | Fixed organizer and gate addresses, random deployment identifier                            |

Names are fictional event labels. No attendee names, email addresses or identity documents enter the contract. Wallet histories remain visible; absence of names does not imply anonymity.

## State transitions

```mermaid
stateDiagram-v2
    [*] --> Held: organizer issues
    Held --> Listed: owner lists at or below face value
    Listed --> Held: owner cancels
    Listed --> Held: buyer pays and becomes owner
    Held --> Used: authorized gate redeems holder proof
    Used --> [*]
```

There is exactly one owner field for each issued ticket. Used tickets cannot be listed or redeemed again. Admission requires an unlisted ticket. Listing, cancellation, purchase and redemption advance the admission nonce, invalidating older signatures.

Only `buy` changes an existing ticket's owner. `issue` creates a new right; it cannot reassign an old one. There is no free-transfer or ERC-721 approval route. The tradeoff is reduced compatibility with generic NFT wallets and marketplaces.

## Atomic resale and pull payments

The seller sets a nonzero price at or below face value. Updating a listing advances its revision. Checkout supplies the ticket ID, the observed revision and exact native test-ETH payment.

The contract checks availability, current revision, distinct buyer and seller, and exact payment. It then changes ownership, clears the listing and advances revision/nonce. It credits `price - fee` to the seller and `fee` to the organizer, with `fee = floor(price * feeBps / 10000)` in wei. All changes occur in one transaction. A reverted transaction leaves the ticket and credits unchanged; a mined failed transaction can still consume gas.

At 80 DEMO and 500 basis points, the buyer receives the ticket, Alice receives a withdrawable credit of 76, and the organizer receives 4. Funds remain in the contract until recipients withdraw. The sale never invokes an arbitrary recipient callback. Withdrawal zeroes the credit before the external call and uses `nonReentrant`; failure reverts the zeroing.

## Entry proof

An owner requests a short-lived pass in My tickets. The adapter signs this EIP-712 structure with that demo account:

```text
Domain: name=TicketSafe, version=1, chainId=31337, verifyingContract=current contract
Entry: ticketId, owner, gate, nonce, deadline, deploymentId
```

The deadline is normally 180 seconds from the later of current wall-clock time and chain time. The contract rejects expired deadlines and deadlines more than 300 seconds ahead of its block time. The gate submits the ticket ID, deadline and signature. The contract rebuilds the digest using the current owner, current nonce and its own gate/deployment ID. The current owner must recover from the signature. It then marks the ticket used.

The random deployment ID prevents a proof surviving a process restart even when a fresh deterministic local chain reuses the same contract address. Reset within a running process also deploys to a different address.

Compared with the original proposal, this MVP generates a gate-bound holder proof from the wallet view; it does **not** implement a gate-issued challenge service, proximity check or camera scanner. That is an explicit next step. A copied, unexpired proof can race the holder for first use. Replay prevention guarantees at most one successful redemption, not that the intended person enters first.

## Source map

| Path                       | Responsibility                                                       |
| -------------------------- | -------------------------------------------------------------------- |
| `contracts/TicketSafe.sol` | Contract invariants, settlement and entry verification               |
| `server/chain.mjs`         | Local network, compilation, seeded fixtures, signing and state reads |
| `server/http.mjs`          | Bounded local HTTP API and static assets                             |
| `server/start.mjs`         | One-command application lifecycle                                    |
| `web/`                     | Browser user interface                                               |
| `test/`                    | Contract and HTTP integration tests                                  |

## References

- [Solidity security considerations](https://docs.soliditylang.org/en/latest/security-considerations.html)
- [EIP-712 typed structured data](https://eips.ethereum.org/EIPS/eip-712)
- [Hardhat Network Manager](https://hardhat.org/docs/reference/network-manager)
- [ethers v6 documentation](https://docs.ethers.org/v6/)
- [OpenZeppelin cryptography utilities](https://docs.openzeppelin.com/contracts/5.x/api/utils#cryptography)
