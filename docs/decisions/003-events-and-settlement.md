# Complete events and explicit settlement outcomes

Status: accepted.

An Event has one complete server-owned record. The contract stores its immutable price policy, capacity, start and end times. Validated descriptive metadata supplies city, venue, category and customer copy. Browser screens consume the combined record rather than matching event IDs to an unrelated array.

Fans can register a fictional sample ticket reference for an event. Normalization and a per-event reference hash prevent duplicate sample submissions. Provenance remains seller-submitted; this does not verify an outside ticket or replace its provider's barcode. Only invented references belong in the demo.

Every purchase in a ticket's resale chain stays held. Successful authorized admission releases proceeds. An approved claim refunds every buyer and voids the ticket. Otherwise proceeds become releasable after the event end plus 24 hours, provided no claim is pending. Claims are accepted through the deadline; expiry settlement requires a timestamp strictly later than it.

Settlement and attendance are separate states. A no-show release never marks a ticket used. Pending review blocks release until a decision; rejecting a claim after the deadline permits settlement. Each purchase settles once, with bounded work for at most 20 purchases per ticket.

The running local application invokes due settlement every 30 seconds and before relevant reads and commands, including recovery. The contract does not wake itself. After downtime, the application synchronizes recorded time with wall time and submits any due transactions. Administrative clock advancement is an explicit simulation affecting all events; it is recorded for restart recovery.

Admission before the scheduled start remains available for demonstration. Admission, new sales and ticket submission stop at event end. Real venue integration would need operational admission windows, reliable evidence and a cancellation process.
