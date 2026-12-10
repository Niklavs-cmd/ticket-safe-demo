export const MAX_RESALES = 20;

export function stateBelongsToSession(snapshot, user) {
  return (
    snapshot?.viewerRole === (user?.role ?? null) &&
    (!user ||
      Boolean(snapshot.accounts?.some((account) => account.role === user.role)))
  );
}

export function accessibleRoute(view, user) {
  if (["sell", "wallet", "presenter"].includes(view) && !user) return "login";
  if (view === "presenter" && !user?.isAdmin) return "market";
  return view;
}

export function ticketActions(
  ticket,
  fan,
  now = Math.floor(Date.now() / 1000),
) {
  const owned = ticket.ownerRole === fan;
  const ready =
    owned &&
    !ticket.used &&
    !ticket.voided &&
    !ticket.settled &&
    ticket.claimStatus !== "pending";
  const listed = Number(ticket.price) > 0;
  const eventOpen = !ticket.eventEnd || now < ticket.eventEnd;
  const claimOpen = !ticket.claimDeadline || now <= ticket.claimDeadline;
  return {
    entry: ready && !listed && eventOpen,
    sell:
      ready &&
      !listed &&
      eventOpen &&
      Number(ticket.escrow?.purchaseCount || 0) < MAX_RESALES,
    cancel: ready && listed,
    claim:
      ready &&
      !listed &&
      claimOpen &&
      Boolean(ticket.escrow) &&
      ticket.claimStatus !== "rejected",
  };
}
export function ticketStatus(ticket, now = Math.floor(Date.now() / 1000)) {
  if (ticket.voided) return "Refund approved";
  if (ticket.used) return "Attended";
  if (ticket.claimStatus === "pending") return "Claim in review";
  if (ticket.settled) return "Event ended · payout released";
  if (ticket.eventEnd && now >= ticket.eventEnd) return "Event ended";
  if (Number(ticket.price) > 0) return "On sale";
  return "Ready for your night";
}
export function deadlineLabel(seconds) {
  if (!seconds) return "24 hours after the event ends";
  return (
    new Intl.DateTimeFormat("en-GB", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "Europe/Riga",
    }).format(new Date(seconds * 1000)) + " (Riga time)"
  );
}
export function money(value) {
  const amount = Number(value || 0);
  if (amount > 0 && amount < 0.01) return "Less than €0.01";
  return new Intl.NumberFormat("en-IE", {
    style: "currency",
    currency: "EUR",
    maximumFractionDigits: 2,
  }).format(amount);
}
export function eventMetadata(event) {
  return {
    tag: "Live event",
    date: "Date to be announced",
    time: "",
    city: "",
    venue: "Venue to be announced",
    category: "Other",
    description: "",
    line: "",
    style: "forum",
    ...event,
    style: ["afterglow", "sound", "forum"].includes(event.style)
      ? event.style
      : "forum",
  };
}
