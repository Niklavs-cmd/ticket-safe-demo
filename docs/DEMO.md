# Product walkthrough

## Prepare

Run `npm ci`, `npm run check`, `npm test` and `npm run demo`. Open the printed local URL. First startup supplies administrator credentials in the terminal. The application uses fictional events and simulated payments; use invented account details and ticket references.

Create three customer accounts named Mara, Leo and Nora, each with a different email address and a password of at least ten characters. Sign out and sign in to change customers, or use separate browser profiles. The administrator also has a personal customer wallet; administrative permissions do not allow switching into another customer's identity.

Initial listings come from seeded test wallets. They are useful for a quick purchase, but the complete resale example below starts with a registered seller so every customer's payout can be collected through their own account.

**Admin panel → Test controls → Reset test data** starts another scenario while preserving registered accounts and test-wallet balances. It replaces tickets, claims and contract credits. Restarting the process instead recovers the current scenario.

## Register and list

1. Sign in as Mara and open **Sell tickets → Add ticket**.
2. Select Riga Afterglow and enter an invented reference such as `TICKET-RIGA-2048`. Complete the required confirmation and add the ticket.
3. Note its ticket ID so you can distinguish it from the other listings. Set the asking price to **80**, choose **Review listing**, then **Publish listing**.
4. Sign in as Leo. Open the same event, locate Mara's ticket ID and choose **Buy ticket**. Review the price and payment-hold terms, then confirm.
5. Find the purchased ticket in Leo's My tickets. Mara's proceeds remain held.

The event's face value is 100 and its organizer share is 5%. Reusing the same reference for this event fails; case, spaces and hyphens do not make a reference different. The ticket retains seller-submitted provenance after resale. This checks local uniqueness, not validation by an external ticket provider.

## Resale and admission

Continue with the ticket Leo bought:

| Step | Action | Expected result |
| --- | --- | --- |
| Resell | As Leo, publish that ticket for 90 | Price remains below face value 100 |
| Buy again | Sign in as Nora and purchase that listing | Nora owns it; all 170 remains held |
| Generate a pass | Open Nora's My tickets and copy the entry pass | A short-lived pass for the current holder |
| Admit | Sign in as administrator, open Admin panel → Admission and paste the pass | One admission; held proceeds become credits |
| Check reuse | Submit the same pass again | Already used; no second payout |
| Collect | Sign in as Mara, then Leo, and collect their available balances | Each customer's credit withdraws once |

Admission credits **Mara 76**, **Leo 85.5** and the **organizer 8.5**. The organizer's credit belongs to the separate contract authority, not the administrator's personal customer wallet. Local gas slightly reduces a wallet's net balance change.

Use separate customer and administrator browser profiles to avoid losing time between copying and checking the pass. A pass lasts at most three minutes; generate a fresh one if needed. Customers cannot admit themselves. Early admission is allowed in this test environment.

## Claim and refund

Use a new ticket or reset the scenario before this check; an admitted ticket cannot receive an entry-failure refund.

1. As Mara, add and list a ticket for 80. As Leo, buy it.
2. In Leo's My tickets, choose **Problem at the entrance?**, select a reason and submit the claim.
3. Verify that payment stays held while entry and resale pause.
4. Sign in as administrator, open **Admin panel → Refund review**, review approval and confirm the decision.
5. Sign back in as Leo. The ticket is void and the full 80 is available as a credit. Collect it once.

A report does not automatically authorize a refund. The administrator makes the review decision; no venue evidence is collected automatically. Decline a claim in a separate scenario to check that the ticket becomes usable before event end, with a new pass.

For a multi-sale refund, complete the 80-then-90 resale before Nora claims. Approval credits **Leo 80** and **Nora 90**, with no seller proceeds or organizer fee.

## No-show payout and pending review

Buy an unused ticket, then sign in as administrator and expand **Test controls**. Choose **Advance past deadline** for that event. This moves the shared clock beyond event end plus 24 hours and checks due payouts. The ticket should report that the event ended and payout was released, without claiming attendance. Entry and resale are unavailable.

Repeat with a pending claim before advancing. Funds must remain held. Approval refunds the buyer; decline after the deadline allows payout. An open claim always requires a support decision.

Clock advancement affects every event. Reset seeds future event dates so another scenario remains usable.

## Event administration

Under **Admin panel → Events & tickets**, use **Create event** to enter the name, schedule, venue, category, description, face value, share and capacity. The event appears in the customer catalog with those details. **Issue ticket** assigns inventory to an existing customer; customers can also add their own tickets through Sell tickets.

Administrative actions use the signed-in administrator's permissions. Ordinary customers cannot access event management, admission, refund decisions or test controls.

## Restart and failure recovery

- Buy or list a ticket, stop with `Ctrl+C`, and restart. Ownership, purchases, claims, event details and transaction history should remain.
- Restart during a pending claim. It should remain pending, with payment held.
- If a response is interrupted, use the browser's recovery action. It resends the same request ID and retrieves the result without repeating payment.
- A stale listing should show an error and refresh availability. Review the current ticket instead of retrying an old price.
- If the data directory is open elsewhere, stop the other process or choose another `TICKETSAFE_DATA_DIR`.
- Corrupt or incompatible activity stops startup and remains preserved. Keep that directory for investigation; a separate directory starts an independent installation.

For keyboard checks, use Tab and Shift+Tab through navigation, forms and dialogs; verify visible focus and readable validation. Check the same journeys at a narrow viewport. Contract and HTTP tests cannot replace interface checks.
