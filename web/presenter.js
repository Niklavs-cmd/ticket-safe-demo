export function renderPresenter(
  { state, tool, savedProof, gateResult },
  { heading, esc, money, eventFor, roleName, short, deadlineLabel },
) {
  const pending = state.tickets.filter((t) => t.claimStatus === "pending");
  const recipients = state.accounts.filter((account) =>
    /^user_\d+$/.test(account.role),
  );
  const nav = `<div class="presenter-nav">${[
    ["gate", "Admission"],
    ["support", "Refund review"],
    ["organizer", "Events & tickets"],
    ["ledger", "Activity"],
  ]
    .map(
      ([key, label]) =>
        `<button class="category-chip ${tool === key ? "active" : ""}" data-tool="${key}" aria-pressed="${tool === key}">${label}</button>`,
    )
    .join("")}<button class="quiet" id="refresh">Refresh</button></div>`;
  let body = "";
  if (tool === "gate")
    body = `<div class="two-col"><section class="panel"><h2>Admission desk</h2><p>Enter the pass from the customer’s My tickets page.</p><form id="redeem" class="form-stack"><div class="field"><label for="gate-proof">Signed entry pass</label><textarea id="gate-proof" name="proof" required>${esc(savedProof)}</textarea></div><button class="btn">Check ticket & admit</button></form>${gateResult}</section><section class="panel"><h2>Admission rules</h2><p>Accepting a valid pass marks the ticket used and releases held seller payouts. A ticket can be admitted only once.</p><p>If a pass has expired, ask the customer to refresh it in My tickets. If entry cannot be resolved, the customer can open a claim before the deadline.</p><p>A rejected scan does not automatically authorize a refund.</p></section></div>`;
  if (tool === "support")
    body = `<section class="panel"><h2>Refund review</h2><p>Review the reported admission issue before deciding. A rejected scan by itself does not prove a refund is due.</p>${pending.map((t) => `<article class="claim-card"><div class="section-head"><div><span class="badge">Awaiting decision</span><h3>${esc(eventFor(t).name)} · Ticket #${t.id}</h3><p>Buyer: ${esc(roleName(t.ownerRole))} · Claim: ${esc(t.claimReason?.replaceAll("_", " "))}</p><p>Current buyer paid ${money(t.escrow?.amount)}. Total held across purchases: ${money(t.escrow?.totalHeld)}.</p></div></div><div class="row wrap"><button class="btn" data-resolve="${t.id}" data-approved="true">Review refund approval</button><button class="btn secondary" data-resolve="${t.id}" data-approved="false">Decline claim</button></div></article>`).join("") || '<div class="empty"><h3>No claims waiting</h3><p>New admission claims will appear here.</p></div>'}</section>`;
  if (tool === "organizer")
    body = `<div class="two-col"><section class="panel"><h2>Create event</h2><form id="create-event" class="form-stack"><div class="field"><label for="event-name">Event name</label><input id="event-name" name="name" maxlength="60" required></div><div class="field"><label for="face-value">Face value (€)</label><input id="face-value" name="faceValue" type="number" min=".01" max="10000" step=".01" value="100" required></div><div class="field"><label for="event-fee">Organizer share (%)</label><input id="event-fee" name="fee" type="number" min="0" max="10" step=".01" value="5" required></div><div class="field"><label for="capacity">Capacity</label><input id="capacity" name="capacity" type="number" min="1" max="1000" value="50" required></div><div class="field"><label for="event-start">Starts (your local time)</label><input id="event-start" name="startsAt" type="datetime-local" required></div><div class="field"><label for="event-end">Ends (your local time)</label><input id="event-end" name="endsAt" type="datetime-local" required></div><div class="field"><label for="event-city">City</label><input id="event-city" name="city" maxlength="60" required></div><div class="field"><label for="event-venue">Venue</label><input id="event-venue" name="venue" maxlength="80" required></div><div class="field"><label for="event-category">Category</label><select id="event-category" name="category"><option>Music</option><option>Culture</option><option>Other</option></select></div><div class="field"><label for="event-description">Description</label><textarea id="event-description" name="description" maxlength="600" required></textarea></div><button class="btn">Create event</button></form></section><section class="panel"><h2>Issue ticket</h2><p>Add a ticket to a registered customer’s account.</p><form id="issue-ticket" class="form-stack"><div class="field"><label for="issue-event">Event</label><select name="eventId" id="issue-event">${state.events.map((e) => `<option value="${e.id}">${esc(e.name)}</option>`).join("")}</select></div><div class="field"><label for="recipient">Customer</label><select name="recipient" id="recipient" required>${recipients.map((account) => `<option value="${esc(account.role)}">${esc(roleName(account.role))}</option>`).join("")}</select></div><button class="btn">Issue ticket</button></form></section></div>`;
  if (tool === "ledger")
    body = `<section class="panel"><h2>Activity</h2><p>Local chain ${state.chainId} · Block ${state.block}</p><p class="footer-note">Contract: ${esc(state.contract)}</p><div class="table-wrap"><table><thead><tr><th>Block</th><th>Action</th><th>Ticket</th><th>Transaction</th></tr></thead><tbody>${state.activity.map((a, i) => `<tr><td>${a.block}</td><td>${esc(a.type)}</td><td>${a.args.ticketId ? "#" + a.args.ticketId : "—"}</td><td><button class="text-link" data-log="${i}">${short(a.hash)}</button></td></tr>`).join("")}</tbody></table></div></section>`;
  const controls = `<details class="panel test-controls"><summary>Test controls</summary><div class="test-controls-body"><p>Tools for this test environment. They change shared data for every signed-in account.</p><button class="btn secondary" id="reset-test-data">Reset test data</button><h2>Event deadlines</h2><p>Advance the clock past an event’s claim deadline to check payout release. This moves the clock for every event; open claims keep their funds held.</p>${state.events.map((e) => `<div class="receipt-row"><div><strong>${esc(e.name)}</strong><small>Claims close ${deadlineLabel(e.claimDeadline)}</small></div><button class="btn secondary small" data-advance-event="${e.id}">Advance past deadline</button></div>`).join("")}</div></details>`;
  return (
    heading(
      "Administration",
      "Manage events, tickets, admission and refund decisions.",
    ) +
    nav +
    body +
    controls
  );
}
