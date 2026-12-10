# Product and business model

TicketSafe helps fans buy and resell tickets while the money remains available for an approved refund. That promise needs both reliable settlement records and fair handling of admission problems.

The local product demonstrates discovery, registration, ticket submission, resale, protected checkout, admission, refunds and recovery. Events and funds are fictional. A seller-submitted reference does not prove that an external ticket exists or will be accepted.

## Customer journey and payment policy

1. A fan selects an event and ticket with visible price, provenance and protection terms.
2. Checkout transfers ownership and holds the payment.
3. Resale adds another held purchase. Earlier sellers remain unpaid until the outcome is known.
4. Admission releases seller proceeds. Without admission, undisputed proceeds become payable 24 hours after event end.
5. A claim filed within that window pauses payout. Approval refunds every buyer in the purchase chain and voids the ticket; decline permits normal settlement.

Holding the full purchase chain preserves funds if a later buyer reports a problem, but delays seller liquidity. A repeat buyer must fund a new purchase while the previous payment remains held. These tradeoffs need customer testing.

The face-value cap remains part of the prototype. Real imported inventory needs a trustworthy source of face value; a seller-entered number alone cannot support a meaningful cap.

## Revenue hypothesis

A disclosed fee per completed resale is a candidate revenue model. Its amount, payer and refund treatment need validation. The contract's current 0–10% event share belongs to the organizer account; it is not TicketSafe platform revenue. Checkout adds no separate buyer fee.

Payment processing, investigations, disputed decisions, customer acquisition and provider integrations affect unit economics. The prototype does not establish margins, market demand or commercial viability.

## What the prototype establishes

| Requirement | Implemented locally | Needed for real customers |
| --- | --- | --- |
| Accounts | Registration, password verification, sessions and admin permissions; each customer acts through their own account | Verified contact details, account recovery and a public security model |
| Ticket intake | Complete catalog and seller-submitted provenance | Provider agreements, authentic inventory and duplicate-barcode handling |
| Purchase protection | Exact-price checkout, held purchase history and single settlement | Payment custody, reconciliation and chargeback treatment |
| Admission | Authorized single-use check against current ownership | Venue evidence, secure gate procedures and outage handling |
| Refund review | Restricted decision, full-chain refund and invalidation | Evidence collection, trained review, appeals and accountability |
| Payout deadline | Entry or event end plus 24 hours, with pending claims held | Service commitments and monitoring of overdue reviews |
| Recovery | Local accounts, journal and retry protection | Production backups, migrations, monitoring and capacity planning |

An invalid scan can mean an old pass, previous use, the wrong gate or an outage. A report alone cannot establish fraud. Open claims currently hold payment until a reviewer decides; a review deadline and escalation policy are still needed before real use.

The event-cancelled claim reason supports individual review. There is no venue cancellation feed or event-wide automatic refund campaign.

## Where blockchain helps

The contract makes recorded ownership, held funds and permitted outcomes inspectable. Different interfaces could share that record. This application demonstrates the rules, not a decentralized operating model or a verified external ticket network.

A conventional database can implement the same marketplace rules. Blockchain introduces key management, transaction costs and contract risk without establishing admission evidence or review fairness. Its value would depend on actual partners sharing the record and accepting those costs.

## Next validation work

Test whether customers understand the price cap, provenance labels, payout deadline and refund review. Measure whether delayed payout discourages honest sellers. Establish a narrow provider and venue integration before claiming broad coverage. Model support costs, define review and appeal deadlines, and test transparent pricing before handling real payments.
