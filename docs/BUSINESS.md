# TicketSafe business model

TicketSafe is a fan-to-fan resale marketplace for people whose plans change and people who still want to attend. The product proposition is a clear purchase journey with held payments and a route to a reviewed refund if entry fails. Fans should see events, prices, tickets and support; the blockchain operates underneath that experience.

## Customer problem and proposed value

A buyer can pay a stranger and still be refused entry. A seller can have a genuine spare ticket but struggle to reassure a buyer. The marketplace brings both parties into one transaction and explains when money is held, when a seller is paid, and how an entry problem is reviewed.

The prototype demonstrates these rules on fictional inventory. It does not label external tickets as authentic merely because they are recorded on a blockchain. Real admission and the truth of a refund claim remain operational questions.

## How the proposed business works

1. A fan offers a transferable ticket under the marketplace's listing policy.
2. The buyer checks the event, seat/admission information, total price and protection conditions before paying.
3. The purchase amount is held. Ownership of the marketplace ticket moves to the buyer.
4. If the buyer resells, the next payment is also held. Earlier sellers are not paid early.
5. Confirmed admission releases each sale's seller proceeds and event share. A reviewed, approved claim instead returns each purchase amount to its buyer and invalidates the ticket.

Holding the complete purchase chain prevents an early seller from receiving proceeds before a later purchaser discovers a problem. It also delays seller liquidity and makes repeat buyers fund a new purchase while earlier payments remain held. Those tradeoffs need customer testing.

The MVP retains a face-value price cap from the initial proposal. Its applicability to imported tickets depends on having a reliable face value; an unverified seller-entered number would not establish a meaningful cap.

## Revenue hypothesis

A disclosed service fee per completed resale is a candidate revenue model. Its amount, payer and refund treatment require validation. A later partner offering might charge for inventory, transfer or admission integrations.

The current contract's 0-10% event share belongs to the organizer account. It is an illustrative settlement policy, **not platform revenue** or a forecast. The prototype does not implement a separate TicketSafe service fee. Unit economics must account for payment processing, support work, disputed claims, customer acquisition and integration costs before pricing can be judged viable.

## What makes the promise credible

| Requirement            | Prototype                                              | Needed for real customers                                                    |
| ---------------------- | ------------------------------------------------------ | ---------------------------------------------------------------------------- |
| Clear purchase terms   | Price cap, held payment and review outcome are visible | Complete fee, payout, cancellation and claim policies                        |
| Transferable ticket    | Internal ticket has one current owner                  | External transfer/import arrangements and duplicate-barcode handling         |
| Evidence of admission  | Authorized local gate accepts a signed pass            | Reliable venue evidence, or a defensible evidence and investigation process  |
| Refund review          | Trusted support account approves or declines           | Trained staff, audit trail, appeals, fraud controls and service expectations |
| Available refund funds | All purchase amounts remain held                       | Suitable payment arrangements, operational controls and treatment of costs   |
| Payout completion      | Credits can be withdrawn after entry                   | Deadlines, no-show handling, cancellation handling and reconciliation        |

An invalid scan is not automatically proof of a dishonest seller. It could reflect a previously used ticket, a different gate, a timing error or an operational outage. Likewise, a buyer's report alone is not reliable proof of failed admission. Support decisions must address these possibilities without making honest customers wait indefinitely.

## Where blockchain helps and where it does not

The contract makes the recorded ownership, held funds and permitted settlement paths inspectable. Independent interfaces could use the same record instead of maintaining separate ownership databases. That is a possible integration advantage to test, not a result established by a single local application.

A conventional marketplace database can implement the same product rules. It may be simpler when one operator controls checkout, support and settlement. Blockchain adds key management, transaction costs and contract risk; it does not establish that a real ticket is valid, that a person entered a venue, or that a support decision is fair.

## Validation and launch sequence

- Test the discovery, purchase, resale and claim journeys with potential buyers and sellers. Measure whether people understand held payments and whether the payout delay discourages sellers.
- Establish a reliable way to import or transfer inventory and gather admission evidence. Test a narrow event/category before promising broad coverage.
- Model support cost and dispute rates, then test transparent service-fee pricing against those costs.
- Define event deadlines, automatic escalation, no-show handling, cancellation funding, appeals and seller accountability. The prototype currently has no automatic release deadline.
- Add production identity, user-approved payments, durable records, monitoring and independent security review before a controlled real-customer pilot.

## Relation to the original course proposal

The original proposal concerned controlled resale, organizer shares and a common ownership record. The current product keeps the cap, ownership and single-use mechanics, while moving the customer proposition to protected checkout and reviewed refunds. It replaces the testing-workspace interface with a consumer marketplace and keeps simulation controls in a presenter area.

This applies the course's distinction between programmed decisions and judgment: arithmetic, permissions and state changes can be coded; admission evidence, exceptions and dispute resolution still need institutional responsibility. Commercial viability depends on that operating model as well as the contract.
