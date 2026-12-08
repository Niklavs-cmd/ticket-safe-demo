# Business rationale and next steps

The project asks whether independent ticket marketplaces can rely on a common ownership record and common resale rules. The prototype focuses on the transaction boundary: the buyer receives an admission right in the same transaction that credits the seller's proceeds.

## What changed from the proposal

The initial idea covered event issuance, primary purchase, transfers, resale and entry on an Ethereum test network. The MVP uses an isolated local EVM, organizer-issued fictional tickets, controlled resale and a gate simulator. This makes the complete technical flow reproducible without a venue partnership, external wallet or testnet service. Public deployment, fiat payment and paid primary issuance remain outside scope.

“Validated” means issued by the recognized organizer contract. An uploaded PDF or copied barcode does not become authentic just because its hash is stored on a blockchain. Real external imports need issuer verification and cancellation or replacement of the original admission right to prevent parallel use.

## Alternatives

| Approach                                | Fit                                                    | Tradeoff                                                      |
| --------------------------------------- | ------------------------------------------------------ | ------------------------------------------------------------- |
| Official resale service with a database | One operator controls events, resale and gates         | Participants trust that operator's records and corrections    |
| Named tickets with identity checks      | Attendee identity is the principal concern             | Privacy, transfer friction and recovery procedures            |
| Shared ticket contract                  | Independent interfaces need a common verifiable record | Contract risk, fees, wallet operations and confirmation delay |

A blockchain is not necessary to enforce a price cap or single-use admission. Its possible business benefit is independent verification across organizations. This MVP runs one interface and one local node; a multi-marketplace deployment is a future validation exercise.

## Course concepts applied

- **Programmed decisions:** ownership, price and used-status checks have explicit inputs and rules. Recovery, exceptions and disputes require organizational judgment.
- **Rules, artifacts and practice:** a cap in the contract governs recorded payments. Side payments and wallet sales can still defeat the wider policy.
- **Organizational flows:** the contract coordinates data and simulated financial settlement. The interface communicates results. Venue staff still govern physical admission.
- **Transformation:** a shared contract could support integration across ticketing services. Business network redesign additionally requires agreements about valid issuers, responsibility and disputes.
- **Network effects and switching costs:** organizers need access to fans and integrations; fans need useful events. A technical improvement alone does not establish adoption.

## Future development and commercialization

1. Validate the problem with a small organizer and compare against an ordinary resale database. Measure willingness to adopt, support costs and integration effort.
2. Define refunds, cancellation funding, issuer onboarding, recovery and accountability. Add authentication and owner-approved wallet signing.
3. Build a second independent marketplace interface, gate-issued challenges and a controlled public-testnet pilot. Measure confirmation times and admission failure rates under realistic network conditions.
4. Commission security review and resolve dependency findings before handling real value. Assess privacy and applicable consumer/payment requirements with qualified specialists.

Potential revenue models include organizer subscriptions or disclosed service fees. The demo's 5% organizer share is an illustrative event policy, not validated pricing or a platform revenue forecast. Adoption and unit economics remain hypotheses to test.

## Lessons

Keep payment and ownership in one transaction. Design every ownership-changing path around the policy. State clearly what the contract can verify and what still depends on people and institutions.
