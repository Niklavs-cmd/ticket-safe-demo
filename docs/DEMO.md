# Demonstrating the TicketSafe product

## Prepare a fresh preview

1. Install dependencies with `npm ci` while internet is available. Node.js 24 LTS is recommended.
2. Run `npm run check` and `npm test`.
3. Run `npm run demo`, open its printed URL and keep the terminal running.
4. Begin with a fresh process, or open **Presenter tools** in the footer and use **Reset preview**. Choose Bob from the account menu.

The main screens are a customer marketplace. Account switching, admission, refund review, event setup and the ledger are simulation controls for the presenter. Prices use sample euros; all payments and refunds are local test funds. No camera, wallet extension, payment account or real venue is needed.

## Product story: purchase, resale and entry

Aim to spend most of the demonstration in the customer interface. Open the presenter area only to simulate an external gate or show technical evidence.

| Step           | Action                                                                                                             | Point to show                                                                     |
| -------------- | ------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------- |
| Discover       | Browse Explore and open Riga Afterglow                                                                             | Fans start with the event and available tickets                                   |
| Buy            | As Bob, choose ticket #1 at 80, then **Buy ticket** and **Confirm preview purchase**                               | Bob receives the ticket; 80 is held, not paid out                                 |
| Resell         | Open **Sell tickets**, choose #1, set 90, acknowledge the conditions, **Review listing**, then **Publish listing** | Guided resale remains below the original 100 face-value cap                       |
| Buy the resale | Choose Charlie from the account menu and purchase #1 for 90                                                        | Ownership changes again; both payments, 170 in total, remain held                 |
| Enter          | Charlie's **My tickets** → **Show entry pass** → **Try admission preview** → **Check ticket & admit**              | The authorized gate admits the current holder and releases the held sale proceeds |
| Prevent reuse  | Submit the same pass again                                                                                         | **Ticket already used** is the expected rejection                                 |
| Inspect        | **Presenter tools** → **Technical evidence**                                                                       | Real local contract events, block numbers and transaction hashes                  |

After admission, the credits are **76 for Alice**, **85.5 for Bob** and **8.5 for the organizer**. The account's **Collect balance** action withdraws an available credit; simulated gas makes the wallet balance change slightly smaller. This is separate from the held balance visible before admission.

Suggested narration: “You buy a ticket from another fan. We hold the payment while the ticket is being traded. Successful entry releases the proceeds. If entry fails, there is a review process and the funds are still available for an approved refund.”

## Product story: an entry problem and refund

Use a new preview so the ticket has not already been admitted.

1. As Bob, buy Riga Afterglow #1 for 80.
2. Open **My tickets** and **Problem at entrance?** Choose a reason, then **Submit claim for review**.
3. Show that this is a pending claim, not an instant refund. Listing and admission are blocked during review.
4. Open **Presenter tools → Refund review**. Use **Review refund approval**, inspect the affected purchase, then **Confirm support decision**.
5. Return to Bob's My tickets. The ticket is invalidated and the full 80 is available as a refund credit. Use **Collect balance** to withdraw it.

For an optional multi-sale example, perform the 80-then-90 resale before Charlie reports the problem. Approval credits Bob 80 and Charlie 90, with no seller payout or event fee. This demonstrates that the original seller cannot escape the protection process by receiving funds early.

Explain the review honestly: “We are simulating the support decision here. A real marketplace needs reliable venue evidence and a fair investigation process. The buyer's report alone cannot prove that admission failed.” A declined claim restores entry and resale, but the holder must generate a new pass.

Do not treat the deliberate **Ticket already used** result after a successful admission as evidence for a new refund. A paid, unused ticket and a reviewable claim are required.

## Further reviewer questions

| Scenario                                 | Expected behavior                                         |
| ---------------------------------------- | --------------------------------------------------------- |
| Price above face value                   | Form validation and the contract reject it                |
| Another buyer purchases an old listing   | The revision check prevents stale checkout                |
| Previous owner presents an old pass      | Current owner/nonce validation rejects it                 |
| Pending claim attempts resale or entry   | Both are blocked                                          |
| Fan attempts to approve their own refund | Reviewer authorization rejects it                         |
| Repeated approval or repeated admission  | No second payout/refund/admission                         |
| More than 20 purchases of one ticket     | The purchase-chain limit rejects further resale purchases |
| Unrelated ticket has a pending claim     | Its funds and state do not affect another ticket          |
| Gate and claim transactions compete      | Only a valid ordered state transition can succeed         |

## Recovery during a presentation

- **Cannot connect:** keep the server terminal open and use the exact printed URL.
- **Port busy:** choose another port using the README instructions.
- **Pass expired:** generate a fresh pass immediately before admission. Passes normally last three minutes.
- **Ticket listed:** cancel its listing before generating a pass or reporting an issue.
- **Claim declined:** generate a new pass; the older proof was invalidated.
- **Ticket used or refunded:** reset for another run. Those outcomes are terminal for that ticket.
- **No seller funds to collect:** before admission, the proceeds are intentionally held.
- **Restart/reset:** sample state is restored and old passes become invalid. Do not mix screenshots or passes from separate runs.

The 38 automated tests check contract and HTTP behavior, including escrow accounting and disputed admission. They are functional checks, not a production audit or a real-venue trial. Real device, accessibility and production load testing remain future work.
