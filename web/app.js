const $ = (s) => document.querySelector(s);
const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const money = (x) =>
  new Intl.NumberFormat("en-IE", {
    style: "currency",
    currency: "EUR",
    maximumFractionDigits: 2,
  }).format(Number(x || 0));
const short = (x) => (x ? x.slice(0, 7) + "…" + x.slice(-5) : "");
const names = {
  bob: "Bob",
  alice: "Alice",
  charlie: "Charlie",
  organizer: "Support",
  gate: "Gate staff",
};
const catalog = [
  {
    tag: "Electronic · Live",
    date: "18 JUN 2027",
    time: "19:00",
    venue: "Riverside Hall",
    city: "Riga",
    category: "Music",
    style: "afterglow",
    line: "A night worth staying out for.",
    description:
      "A warm summer evening of electronic music, light and late-night energy by the river. Bring your people. Find your moment.",
  },
  {
    tag: "Alternative · Live",
    date: "25 JUN 2027",
    time: "18:30",
    venue: "The Sound Factory",
    city: "Riga",
    category: "Music",
    style: "sound",
    line: "Find your new favourite sound.",
    description:
      "Independent artists, unexpected collaborations and a room full of people who came for the music.",
  },
  {
    tag: "Ideas · Culture",
    date: "03 JUL 2027",
    time: "10:00",
    venue: "Culture House",
    city: "Riga",
    category: "Culture",
    style: "forum",
    line: "Good ideas deserve a room.",
    description:
      "An inspiring day of conversations, creative practice and ideas for what comes next.",
  },
];
let state,
  fan = "bob",
  view = "market",
  detailId = 1,
  category = "All events",
  search = "",
  busy = false,
  savedProof = "",
  gateResult = "",
  tool = "gate",
  toastTimer,
  selectedSell = 0;
try {
  const stored = sessionStorage.getItem("ticketsafe-fan");
  if (["alice", "bob", "charlie"].includes(stored)) fan = stored;
} catch {}
const eventFor = (t) => state.events.find((e) => e.id === t.eventId);
const meta = (e) =>
  catalog[e.id - 1] || {
    tag: "Live event",
    date: "DATE TO BE ANNOUNCED",
    time: "",
    venue: "Venue to be announced",
    city: "Riga",
    category: "Other",
    style: "forum",
    line: "Make room for something good.",
    description: "A sample event created for this product preview.",
  };
const own = (t) => t.ownerRole === fan;
const acct = () => state.accounts.find((a) => a.role === fan);
const listings = (e) =>
  state.tickets.filter(
    (t) => t.eventId === e.id && Number(t.price) > 0 && !t.used && !t.voided,
  );
function toast(message, error = false) {
  clearTimeout(toastTimer);
  $("#toast").textContent = message;
  $("#toast").className = error ? "error" : "";
  $("#toast").hidden = false;
  toastTimer = setTimeout(() => ($("#toast").hidden = true), 6500);
}
function modal(html) {
  $("#modal-content").innerHTML = html;
  if (!$("#modal").open) $("#modal").showModal();
}
function close() {
  $("#modal").close();
}
function heading(title, sub, extra = "") {
  return `<div class="page-head"><div><p class="eyebrow">TICKETSAFE</p><h1>${title}</h1><p>${sub}</p></div>${extra}</div>`;
}
function poster(e, extra = "") {
  const m = meta(e);
  return `<div class="poster poster-${m.style} ${extra}" aria-hidden="true"><span class="poster-kicker">${esc(m.tag)}</span><strong class="poster-title">${esc(e.name)}</strong><span class="poster-bottom">${esc(m.date)}<br>${esc(m.city)} · ${esc(m.venue)}</span></div>`;
}
function navigate(next, id) {
  view = next;
  if (id) detailId = Number(id);
  const hash = next === "event" ? "event/" + detailId : next;
  if (location.hash.slice(1) !== hash) location.hash = hash;
  render();
  window.scrollTo({ top: 0, behavior: "instant" });
}
function route() {
  const [v, id] = location.hash.slice(1).split("/");
  view = [
    "market",
    "event",
    "wallet",
    "sell",
    "protection",
    "presenter",
  ].includes(v)
    ? v
    : "market";
  if (v === "event") detailId = Number(id) || 1;
  if (state) render();
}
function setBusy(on) {
  busy = on;
  document.querySelectorAll("button,input,select,textarea").forEach((el) => {
    if (on) {
      el.dataset.disabled = String(el.disabled);
      el.disabled = true;
    } else {
      el.disabled = el.dataset.disabled === "true";
      delete el.dataset.disabled;
    }
  });
}
async function refresh() {
  const r = await fetch("/api/state");
  const d = await r.json();
  if (!r.ok) throw Error(d.error);
  state = d;
  render();
}
async function action(name, data = {}, actor = fan) {
  if (busy) return null;
  setBusy(true);
  try {
    const r = await fetch("/api/action", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Ticket-Demo": "1" },
      body: JSON.stringify({ action: name, role: actor, ...data }),
    });
    const d = await r.json();
    if (!r.ok) throw Error(d.error);
    if (d.state) state = d.state;
    return d;
  } finally {
    setBusy(false);
  }
}
function eventCard(e) {
  const m = meta(e),
    ts = listings(e),
    price = ts.length ? Math.min(...ts.map((t) => Number(t.price))) : null;
  return `<article class="event-card"><button class="poster-link" data-event="${e.id}" aria-label="View ${esc(e.name)}">${poster(e)}</button><div class="card-body"><div class="card-meta"><span>${m.date}</span><span>${m.category}</span></div><h3><button class="text-link" data-event="${e.id}">${esc(e.name)}</button></h3><p class="muted">${esc(m.venue)} · ${esc(m.city)}</p><div class="price-line"><span>${ts.length ? ts.length + " ticket" + (ts.length === 1 ? "" : "s") + " available" : "No tickets listed"}</span><strong>${price !== null ? "From " + money(price) : "Explore event"}</strong></div></div></article>`;
}
function market() {
  const events = state.events.filter(
    (e) =>
      (category === "All events" || meta(e).category === category) &&
      (e.name + " " + meta(e).city + " " + meta(e).venue)
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  return `<section class="hero"><div class="hero-copy"><p class="eyebrow">GOOD PLANS DESERVE A SECOND CHANCE</p><h1>Your next night out.<br><em>With a backup plan.</em></h1><p>Buy and sell tickets with other fans. Your payment stays protected until entry, with a refund review if something goes wrong.</p><form id="search-form" class="search-bar"><input name="search" aria-label="Search events or cities" placeholder="Search events, artists or cities" value="${esc(search)}"><button class="btn" type="submit">Find tickets ↗</button></form><button class="text-link" data-view="protection">How buyer protection works →</button></div><div class="hero-art" aria-hidden="true"><div class="hero-ticket">${poster(state.events[0])}</div><div class="hero-ticket secondary-ticket">${poster(state.events[1] || state.events[0])}</div><div class="hero-sticker">MORE NIGHTS.<br>FEWER WHAT IFS.</div></div></section><div class="trust-row"><span>↔ Tickets from fellow fans</span><span>◇ Payment held until entry</span><span>↶ Refunds after claim approval</span></div><section id="events"><div class="section-head"><div><p class="eyebrow">FIND YOUR NEXT YES</p><h2>Worth being there for.</h2></div><span class="muted">Sample events in Riga</span></div><div class="categories">${["All events", "Music", "Culture", "Other"].map((c) => `<button class="category-chip ${category === c ? "active" : ""}" data-category="${c}" aria-pressed="${category === c}">${c}</button>`).join("")}</div><div class="card-grid event-grid">${events.map(eventCard).join("") || '<div class="empty"><h3>No events found</h3><p>Try a different city or event name.</p><button class="btn secondary" id="clear-search">Clear filters</button></div>'}</div></section><section class="seller-banner"><div><p class="eyebrow">PLANS CHANGE. THE NIGHT GOES ON.</p><h2>Can’t make it? Pass it on.</h2><p>Set a fair price, find another fan and track your payout in one place.</p></div><button class="btn" data-view="sell">Sell a ticket ↗</button></section>`;
}
function eventPage() {
  const e = state.events.find((e) => e.id === detailId);
  if (!e)
    return '<div class="empty"><h1>Event not found</h1><button class="btn" data-view="market">Browse events</button></div>';
  const m = meta(e),
    ts = listings(e);
  return `<button class="text-link back-link" data-view="market">← Explore events</button><div class="details-grid"><section>${poster(e, "detail-poster")}<p class="eyebrow">${esc(m.tag)}</p><h1>${esc(e.name)}</h1><p class="event-subtitle">${esc(m.line)}</p><div class="event-facts"><div><strong>${m.date}</strong><span>Doors ${m.time || "TBA"}</span></div><div><strong>${esc(m.venue)}</strong><span>${esc(m.city)}</span></div><div><strong>General admission</strong><span>One person per ticket</span></div></div><h2>The experience</h2><p>${esc(m.description)}</p><p class="footer-note">This event and venue are fictional samples for the product preview.</p></section><aside class="purchase-panel panel"><p class="eyebrow">TICKETS FROM OTHER FANS</p><h2>Make it your night.</h2><p class="muted">Face value ${money(e.faceValue)}. Resale stays at or below this price.</p>${ts.map((t) => `<div class="listing-row"><div class="seller-avatar">${esc(names[t.ownerRole]?.slice(0, 1) || "F")}</div><div class="listing-info"><strong>${esc(names[t.ownerRole] || "Fan")}’s ticket</strong><small>General admission · 1 ticket</small></div><div><strong class="price">${money(t.price)}</strong><button class="btn small ${own(t) ? "secondary" : ""}" data-buy="${t.id}">${own(t) ? "Manage listing" : "Buy ticket"}</button></div></div>`).join("") || '<div class="empty"><p>No tickets are listed right now.</p></div>'}<div class="notice"><strong>Your payment stays on hold.</strong><p>The seller is paid after successful entry. If entry fails, open a claim for support to review.</p><button class="text-link" data-view="protection">Read buyer protection →</button></div></aside></div>`;
}
function walletCard(t) {
  const e = eventFor(t),
    status = t.voided
      ? "Refund approved"
      : t.used
        ? "Attended"
        : t.claimStatus === "pending"
          ? "Claim in review"
          : Number(t.price) > 0
            ? "On sale"
            : "Ready for your night";
  return `<article class="ticket-card">${poster(e)}<div class="card-body"><div class="card-meta"><span>Ticket #${String(t.id).padStart(3, "0")}</span><span class="badge ${t.voided ? "refunded" : t.used ? "used" : ""}">${status}</span></div><h3>${esc(e.name)}</h3><p class="muted">${meta(e).date} · ${esc(meta(e).venue)}</p><div class="wallet-actions">${t.voided ? "<p>Your claim was approved and a full refund was credited to your balance. This ticket is no longer valid.</p>" : t.used ? "<p>You’re checked in. Seller payouts have been released.</p>" : t.claimStatus === "pending" ? '<div class="notice"><strong>We’re reviewing your entry issue.</strong><p>Payment stays held. Entry and resale are paused until the decision.</p></div>' : Number(t.price) > 0 ? `<p>Listed for <strong>${money(t.price)}</strong></p><button class="btn secondary full" data-cancel="${t.id}">Cancel listing</button>` : `<button class="btn full" data-proof="${t.id}">Show entry pass</button>${Number(t.escrow?.purchaseCount || 0) < 20 ? `<button class="btn secondary full" data-sell-ticket="${t.id}">Sell this ticket</button>` : '<p class="footer-note">Resale limit reached. This ticket can still be used for entry.</p>'}${t.escrow && t.claimStatus !== "rejected" ? `<button class="text-link" data-claim="${t.id}">Problem at the entrance?</button>` : ""}${t.claimStatus === "rejected" ? '<p class="footer-note">Claim declined. Your ticket is active and payment remains held.</p>' : ""}`}</div></div></article>`;
}
function wallet() {
  const a = acct(),
    tickets = state.tickets.filter(own),
    sales = state.tickets.flatMap((t) =>
      (t.purchases || [])
        .filter((p) => p.sellerRole === fan)
        .map((p) => ({ t, p })),
    );
  return (
    heading(
      "Your tickets. Your next plans.",
      `Everything for your next event, in one place. You’re browsing as ${names[fan]}.`,
    ) +
    `<div class="stat-row"><div class="stat"><strong>${tickets.filter((t) => !t.used && !t.voided).length}</strong><span>Upcoming tickets</span></div><div class="stat"><strong>${money(a.pendingSales)}</strong><span>Seller payouts waiting for entry</span></div><div class="stat"><strong>${money(a.credits)}</strong><span>Available balance</span></div></div>${Number(a.credits) > 0 ? `<div class="notice row wrap"><div><strong>Your balance is ready.</strong><p>Includes released sales and approved refunds.</p></div><button class="btn" data-withdraw>Collect ${money(a.credits)} balance</button></div>` : ""}<div class="card-grid">${tickets.map(walletCard).join("") || '<div class="empty"><h2>Your next plan starts here.</h2><p>Tickets you buy will appear here, ready for entry or resale.</p><button class="btn" data-view="market">Explore events</button></div>'}</div>${sales.length ? `<section class="panel"><div class="section-head"><h2>Your sales</h2><span class="muted">Payouts follow admission</span></div>${sales.map(({ t, p }) => `<div class="receipt-row"><div><strong>${esc(eventFor(t).name)}</strong><small>Ticket #${t.id} · Buyer: ${esc(names[p.buyerRole])}</small></div><div><strong>${money(Number(p.amount) - Number(p.fee))}</strong><small>${p.status === "held" ? "Held until entry" : p.status === "refunded" ? "Cancelled · buyer refunded" : "Released to balance"}</small></div></div>`).join("")}</section>` : ""}`
  );
}
function sell() {
  const eligible = state.tickets.filter(
    (t) =>
      own(t) &&
      !t.used &&
      !t.voided &&
      !Number(t.price) &&
      t.claimStatus !== "pending" &&
      Number(t.escrow?.purchaseCount || 0) < 20,
  );
  const t = eligible.find((t) => t.id === selectedSell) || eligible[0];
  if (t) selectedSell = t.id;
  return (
    heading(
      "Someone else’s best night starts here.",
      "Sell a ticket you can no longer use. Keep the price fair. Keep everything in one place.",
    ) +
    `<div class="progress-steps"><span class="active">01 · Choose your ticket</span><span>02 · Set your price</span><span>03 · Publish your listing</span></div>${t ? `<div class="details-grid"><section class="panel"><h2>Let’s find your ticket a new fan.</h2><form id="sell-form" class="form-stack"><div class="field"><label for="sell-ticket">Choose a ticket from your account</label><select id="sell-ticket" name="ticketId">${eligible.map((x) => `<option value="${x.id}" ${x.id === t.id ? "selected" : ""}>${esc(eventFor(x).name)} · #${x.id}</option>`).join("")}</select></div><div class="field"><label for="sell-price">Your asking price (€)</label><input id="sell-price" name="price" type="number" step="0.01" min="0.01" max="${eventFor(t).faceValue}" value="${eventFor(t).faceValue}" required><small>Maximum ${money(eventFor(t).faceValue)} — the original face value.</small></div><div id="sell-estimate"></div><label class="checkbox-row"><input type="checkbox" required> I understand payout happens after the buyer’s successful entry, and an approved claim refunds the buyer.</label><button class="btn full">Review listing →</button></form></section><aside class="sell-summary">${poster(eventFor(t))}<div class="panel"><h3>A fair handover.</h3><p>The buyer pays at checkout. Funds stay held until the ticket is admitted. You can track the sale in My tickets.</p><p class="footer-note">This preview lists sample tickets already in your account. Importing tickets from other providers is a future integration.</p></div></aside></div>` : '<div class="empty"><h2>No tickets ready to sell</h2><p>Buy a ticket first, or cancel an existing listing from My tickets.</p><button class="btn" data-view="wallet">View my tickets</button></div>'}`
  );
}
function protection() {
  return (
    heading(
      "A backup plan for your plans.",
      "Clear rules before checkout. A clear path if entry goes wrong.",
    ) +
    `<div class="three-col"><section class="panel"><p class="eyebrow">01 · BUY</p><h2>Your money stays held.</h2><p>Ownership moves to your account at checkout. The seller’s payout waits until admission.</p></section><section class="panel"><p class="eyebrow">02 · GO</p><h2>Get in. Enjoy the night.</h2><p>The entry check marks the ticket used and releases the held payouts. The same ticket cannot be admitted twice.</p></section><section class="panel"><p class="eyebrow">03 · GET HELP</p><h2>Entry refused? Open a claim.</h2><p>Report an issue from My tickets. Support reviews it; approved claims refund the purchase price to your balance and invalidate the ticket.</p></section></div><div class="two-col"><section class="panel"><h2>What protection means</h2><ul class="clean-list"><li>Funds remain held while a claim is reviewed.</li><li>A rejected scan does not automatically authorize a refund.</li><li>Approval returns the full purchase amount; no organizer share is retained.</li><li>Already-admitted tickets cannot receive an entry-failure refund.</li></ul></section><section class="panel"><h2>What this preview demonstrates</h2><p>Purchases, resale, payout release and refund decisions run locally with simulated money. Sample euro prices illustrate the customer experience.</p><p>Real ticket imports, independent gate evidence, card payments and support operations are not connected. They are required before launch.</p><button class="btn secondary" data-view="market">Find an event →</button></section></div>`
  );
}
function presenter() {
  const pending = state.tickets.filter((t) => t.claimStatus === "pending");
  const nav = `<div class="presenter-nav">${[
    ["gate", "Admission desk"],
    ["support", "Refund review"],
    ["organizer", "Event setup"],
    ["ledger", "Technical evidence"],
  ]
    .map(
      ([key, label]) =>
        `<button class="category-chip ${tool === key ? "active" : ""}" data-tool="${key}">${label}</button>`,
    )
    .join(
      "",
    )}<button class="quiet" id="refresh">Refresh</button><button class="quiet" id="reset-demo">Reset preview</button></div>`;
  let body = "";
  if (tool === "gate")
    body = `<div class="two-col"><section class="panel"><h2>Admission desk</h2><p>Present a pass from the customer’s My tickets page. This simulates the authorized gate.</p><form id="redeem" class="form-stack"><div class="field"><label for="gate-proof">Signed entry pass</label><textarea id="gate-proof" name="proof" required>${esc(savedProof)}</textarea></div><button class="btn">Check ticket & admit</button></form>${gateResult}</section><section class="panel"><h2>Two outcomes to demonstrate</h2><p><strong>Accepted:</strong> ticket becomes used and all held seller payouts are released. Try the same pass again to show rejection.</p><p><strong>Entry problem:</strong> switch to the customer, open a claim in My tickets, then use Refund review to simulate a support decision.</p><p class="footer-note">No real venue is connected. A duplicate or expired pass error alone is not evidence that a valid ticket deserves a refund.</p></section></div>`;
  if (tool === "support")
    body = `<section class="panel"><h2>Refund review</h2><p>In this preview you simulate a support decision. Real operations require verified admission evidence, a dispute process and a time limit.</p>${pending.map((t) => `<article class="claim-card"><div class="section-head"><div><span class="badge">Awaiting decision</span><h3>${esc(eventFor(t).name)} · Ticket #${t.id}</h3><p>Buyer: ${esc(names[t.ownerRole])} · Claim: ${esc(t.claimReason?.replaceAll("_", " "))}</p><p>Current buyer paid ${money(t.escrow?.amount)}. Total held across purchases: ${money(t.escrow?.totalHeld)}.</p></div></div><div class="row wrap"><button class="btn" data-resolve="${t.id}" data-approved="true">Review refund approval</button><button class="btn secondary" data-resolve="${t.id}" data-approved="false">Decline claim</button></div></article>`).join("") || '<div class="empty"><h3>No claims waiting</h3><p>Open a claim from a purchased ticket in My tickets.</p></div>'}</section>`;
  if (tool === "organizer")
    body = `<div class="two-col"><section class="panel"><h2>Add a sample event</h2><form id="create-event" class="form-stack"><div class="field"><label for="event-name">Event name</label><input id="event-name" name="name" maxlength="60" required></div><div class="field"><label for="face-value">Face value (sample €)</label><input id="face-value" name="faceValue" type="number" min=".01" max="10000" step=".01" value="100" required></div><div class="field"><label for="event-fee">Organizer share (%)</label><input id="event-fee" name="fee" type="number" min="0" max="10" step=".01" value="5" required></div><div class="field"><label for="capacity">Capacity</label><input id="capacity" name="capacity" type="number" min="1" max="1000" value="50" required></div><button class="btn">Create sample event</button></form></section><section class="panel"><h2>Add a sample ticket</h2><p>Seeds a ticket into a customer account. This is not an external ticket-verification service.</p><form id="issue-ticket" class="form-stack"><div class="field"><label for="issue-event">Event</label><select name="eventId" id="issue-event">${state.events.map((e) => `<option value="${e.id}">${esc(e.name)}</option>`).join("")}</select></div><div class="field"><label for="recipient">Customer</label><select name="recipient" id="recipient"><option value="alice">Alice</option><option value="bob">Bob</option><option value="charlie">Charlie</option></select></div><button class="btn">Add sample ticket</button></form></section></div>`;
  if (tool === "ledger")
    body = `<section class="panel"><h2>Contract activity</h2><p>Local EVM · Chain ${state.chainId} · Block ${state.block}</p><p class="footer-note">Sample €1 is displayed for 1 DEMO unit (0.001 test ETH). There is no fiat settlement. Contract: ${state.contract}</p><div class="table-wrap"><table><thead><tr><th>Block</th><th>Action</th><th>Ticket</th><th>Transaction</th></tr></thead><tbody>${state.activity.map((a, i) => `<tr><td>${a.block}</td><td>${esc(a.type)}</td><td>${a.args.ticketId ? "#" + a.args.ticketId : "—"}</td><td><button class="text-link" data-log="${i}">${short(a.hash)}</button></td></tr>`).join("")}</tbody></table></div></section>`;
  return (
    heading(
      "Behind the product.",
      "Presenter controls for simulated admission, support decisions and contract evidence.",
    ) +
    nav +
    body
  );
}
function render() {
  if (!state) return;
  $("#account-label").textContent = names[fan];
  document.querySelectorAll("nav [data-view]").forEach((b) => {
    b.classList.toggle("active", b.dataset.view === view);
    if (b.dataset.view === view) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  });
  $("#content").innerHTML = (
    { market, event: eventPage, wallet, sell, protection, presenter }[view] ||
    market
  )();
  if (view === "sell" && $("#sell-price")) updateEstimate();
}
function updateEstimate() {
  const t = state.tickets.find((t) => t.id === selectedSell);
  if (!t) return;
  const price = Number($("#sell-price").value) || 0,
    fee = (price * eventFor(t).feePercent) / 100;
  $("#sell-estimate").innerHTML =
    `<div class="receipt-row"><span>Organizer share (${eventFor(t).feePercent}%)</span><strong>${money(fee)}</strong></div><div class="receipt-row total"><span>You receive after entry</span><strong>${money(price - fee)}</strong></div>`;
}
function checkout(t) {
  const e = eventFor(t);
  modal(
    `<p class="eyebrow">PROTECTED CHECKOUT</p><h2>One ticket. A great plan.</h2><p>${esc(e.name)} · General admission · Ticket #${t.id}</p><div class="receipt-row"><span>Ticket from ${esc(names[t.ownerRole])}</span><strong>${money(t.price)}</strong></div><div class="receipt-row"><span>Additional buyer fee</span><strong>${money(0)}</strong></div><div class="receipt-row total"><span>Total</span><strong>${money(t.price)}</strong></div><div class="notice"><strong>Your payment is held until entry.</strong><p>If entry fails, you can open a claim. A refund requires support approval.</p></div><form id="checkout"><input name="ticketId" type="hidden" value="${t.id}"><input name="price" type="hidden" value="${t.price}"><input name="revision" type="hidden" value="${t.revision}"><label class="checkbox-row"><input type="checkbox" required> I understand the payment hold and refund review.</label><button class="btn full" type="submit">Confirm preview purchase · ${money(t.price)}</button></form><p class="footer-note">Preview checkout for ${names[fan]}. No card details or real payment are collected. Prices are illustrative.</p>`,
  );
}
document.addEventListener("click", async (ev) => {
  const b = ev.target.closest("button");
  if (!b || b.disabled) return;
  try {
    if (b.id === "close-modal") return close();
    if (b.dataset.view) {
      close();
      return navigate(b.dataset.view);
    }
    if (b.dataset.event) return navigate("event", b.dataset.event);
    if (b.dataset.category) {
      category = b.dataset.category;
      return render();
    }
    if (b.id === "clear-search") {
      search = "";
      category = "All events";
      return render();
    }
    if (b.id === "account-menu")
      return modal(
        `<p class="eyebrow">YOUR PREVIEW ACCOUNT</p><h2>Hi, ${names[fan]}.</h2><p>Switch sample customers to try both sides of a resale. This selector is for the preview; it is not a sign-in system.</p><div class="form-stack">${["bob", "alice", "charlie"].map((r) => `<button class="btn ${fan === r ? "" : "secondary"}" data-fan="${r}">${names[r]}${fan === r ? " · Current account" : ""}</button>`).join("")}</div>`,
      );
    if (b.dataset.fan) {
      fan = b.dataset.fan;
      try {
        sessionStorage.setItem("ticketsafe-fan", fan);
      } catch {}
      close();
      return render();
    }
    if (b.id === "presenter-tools") {
      tool = "gate";
      return navigate("presenter");
    }
    if (b.dataset.tool) {
      tool = b.dataset.tool;
      return render();
    }
    if (b.id === "refresh") {
      await refresh();
      return toast("Preview refreshed");
    }
    if (b.dataset.buy) {
      const t = state.tickets.find((t) => t.id === Number(b.dataset.buy));
      return own(t) ? navigate("wallet") : checkout(t);
    }
    if (b.dataset.sellTicket) {
      selectedSell = Number(b.dataset.sellTicket);
      return navigate("sell");
    }
    if (b.dataset.cancel) {
      await action("cancel", { ticketId: Number(b.dataset.cancel) });
      render();
      return toast("Listing cancelled. Your ticket is ready to use.");
    }
    if (b.hasAttribute("data-withdraw")) {
      await action("withdraw");
      render();
      return toast(
        "Your available balance has been collected in this preview.",
      );
    }
    if (b.dataset.proof) {
      const r = await action("proof", { ticketId: Number(b.dataset.proof) });
      if (!r) return;
      savedProof = r.code;
      modal(
        `<div class="proof-view"><p class="eyebrow">YOUR ENTRY PASS</p><h2>${esc(eventFor(state.tickets.find((t) => t.id === r.proof.ticketId)).name)}</h2><p>Ticket #${r.proof.ticketId} · General admission</p><img src="${r.qr}" alt="Your signed entry QR code" width="280" height="280"><p>Show this at the entrance.<br>Refresh after ${new Date(r.proof.deadline * 1000).toLocaleTimeString()}.</p><details><summary>Pass details</summary><textarea id="pass-code" aria-label="Signed entry pass" readonly>${esc(r.code)}</textarea></details><div class="row wrap"><button class="btn secondary" id="copy-pass">Copy pass</button><button class="btn" id="open-gate">Try admission preview →</button></div></div>`,
      );
      return;
    }
    if (b.id === "copy-pass") {
      try {
        await navigator.clipboard.writeText(savedProof);
        toast("Pass copied");
      } catch {
        toast("Open Pass details to copy the text.", true);
      }
      return;
    }
    if (b.id === "open-gate") {
      close();
      tool = "gate";
      gateResult = "";
      return navigate("presenter");
    }
    if (b.dataset.claim) {
      const t = state.tickets.find((t) => t.id === Number(b.dataset.claim));
      return modal(
        `<p class="eyebrow">BUYER SUPPORT</p><h2>Let’s look into it.</h2><p>${esc(eventFor(t).name)} · Ticket #${t.id}</p><p>Your payment stays held while support reviews the issue. Opening a claim pauses entry and resale.</p><form id="claim-form" class="form-stack"><input type="hidden" name="ticketId" value="${t.id}"><div class="field"><label for="claim-reason">What happened?</label><select id="claim-reason" name="reason"><option value="entry_refused">My ticket was refused at the entrance</option><option value="event_cancelled">The event was cancelled</option><option value="other">Another admission problem</option></select></div><button class="btn full">Submit claim for review</button></form><p class="footer-note">This preview records a claim category. Real support would collect and verify venue evidence before deciding.</p>`,
      );
    }
    if (b.dataset.resolve) {
      return modal(
        `<p class="eyebrow">SIMULATED SUPPORT DECISION</p><h2>${b.dataset.approved === "true" ? "Approve this refund?" : "Decline this claim?"}</h2><p>${b.dataset.approved === "true" ? "Approval invalidates the ticket and refunds every buyer in its resale history. Seller payouts are cancelled." : "The ticket becomes usable again, and payment remains held until entry. This claim cannot be submitted again for the same ownership period."}</p><p>No external evidence was checked automatically. This action represents a staff review in the local preview.</p><button class="btn full" data-confirm-resolve="${b.dataset.resolve}" data-approved="${b.dataset.approved}">Confirm support decision</button>`,
      );
    }
    if (b.dataset.confirmResolve) {
      await action(
        "resolveRefund",
        {
          ticketId: Number(b.dataset.confirmResolve),
          approved: b.dataset.approved === "true",
        },
        "organizer",
      );
      close();
      render();
      return toast("Support decision recorded.");
    }
    if (b.dataset.log !== undefined) {
      const a = state.activity[Number(b.dataset.log)];
      return modal(
        `<p class="eyebrow">CONTRACT EVENT</p><h2>${esc(a.type)}</h2><p>Block ${a.block}</p><p class="technical">${a.hash}</p>${Object.entries(
          a.args,
        )
          .map(
            ([k, v]) =>
              `<div class="field"><strong>${esc(k)}</strong><code>${esc(v)}</code></div>`,
          )
          .join(
            "",
          )}<p class="footer-note">Raw monetary values are wei. 10¹⁵ wei = 1 DEMO = sample €1 in the product preview.</p>`,
      );
    }
    if (b.id === "reset-demo")
      return modal(
        '<p class="eyebrow">PRESENTER TOOL</p><h2>Reset the product preview?</h2><p>This replaces sample tickets, purchases and claims. Previous passes stop working.</p><button class="btn" id="confirm-reset">Reset preview</button>',
      );
    if (b.id === "confirm-reset") {
      await action("reset", {}, "organizer");
      savedProof = "";
      gateResult = "";
      fan = "bob";
      try {
        sessionStorage.setItem("ticketsafe-fan", "bob");
      } catch {}
      close();
      navigate("market");
      return toast("Fresh sample events and tickets are ready.");
    }
  } catch (error) {
    toast(error.message, true);
  }
});
document.addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const f = ev.target,
    d = Object.fromEntries(new FormData(f));
  try {
    if (f.id === "search-form") {
      search = d.search;
      render();
      $("#events").scrollIntoView({ behavior: "smooth" });
      return;
    }
    if (f.id === "checkout") {
      const r = await action("buy", {
        ticketId: Number(d.ticketId),
        price: d.price,
        revision: Number(d.revision),
      });
      if (!r) return;
      render();
      modal(
        '<p class="eyebrow">YOU’RE GOING</p><h2>That ticket is yours.</h2><p>It’s waiting in My tickets. Your payment is held until entry, so the seller hasn’t been paid yet.</p><div class="notice"><strong>Purchased with buyer protection</strong><p>Need help at the entrance? Open a claim from your ticket.</p></div><button class="btn full" data-view="wallet">View my ticket →</button>',
      );
      return;
    }
    if (f.id === "sell-form") {
      const t = state.tickets.find((t) => t.id === Number(d.ticketId)),
        e = eventFor(t),
        price = Number(d.price),
        fee = (price * e.feePercent) / 100;
      modal(
        `<p class="eyebrow">REVIEW YOUR LISTING</p><h2>Ready to pass it on?</h2><p>${esc(e.name)} · Ticket #${t.id}</p><div class="receipt-row"><span>Asking price</span><strong>${money(price)}</strong></div><div class="receipt-row"><span>Organizer share</span><strong>${money(fee)}</strong></div><div class="receipt-row total"><span>You receive after entry</span><strong>${money(price - fee)}</strong></div><form id="publish-listing"><input type="hidden" name="ticketId" value="${t.id}"><input type="hidden" name="price" value="${price}"><button class="btn full">Publish listing</button></form>`,
      );
      return;
    }
    if (f.id === "publish-listing") {
      await action("list", { ticketId: Number(d.ticketId), price: d.price });
      close();
      navigate("wallet");
      return toast("Your ticket is on sale. Another fan can now buy it.");
    }
    if (f.id === "claim-form") {
      await action("reportIssue", {
        ticketId: Number(d.ticketId),
        reason: d.reason,
      });
      close();
      navigate("wallet");
      return toast("Claim submitted. Your payment remains held during review.");
    }
    if (f.id === "redeem") {
      savedProof = d.proof;
      try {
        await action("redeem", { proof: d.proof }, "gate");
        gateResult =
          '<div class="notice success"><strong>Entry accepted</strong><p>Ticket used. Held seller payouts have been released. Check again to demonstrate single use.</p></div>';
      } catch (error) {
        gateResult = `<div class="notice error"><strong>Entry refused</strong><p>${esc(error.message)}</p></div>`;
      }
      return render();
    }
    if (f.id === "create-event") {
      await action(
        "createEvent",
        {
          ...d,
          feeBps: Math.round(Number(d.fee) * 100),
          capacity: Number(d.capacity),
        },
        "organizer",
      );
      render();
      return toast("Sample event created.");
    }
    if (f.id === "issue-ticket") {
      await action("issue", { ...d, eventId: Number(d.eventId) }, "organizer");
      render();
      return toast("Sample ticket added to customer account.");
    }
  } catch (error) {
    toast(error.message, true);
  }
});
document.addEventListener("change", (ev) => {
  if (ev.target.id === "sell-ticket") {
    selectedSell = Number(ev.target.value);
    render();
  }
});
document.addEventListener("input", (ev) => {
  if (ev.target.id === "sell-price") updateEstimate();
});
$("#modal").addEventListener("click", (ev) => {
  if (ev.target === $("#modal")) close();
});
window.addEventListener("hashchange", route);
route();
refresh().catch((error) => {
  $("#content").innerHTML =
    '<div class="empty"><h1>We can’t load the preview yet.</h1><p>Start TicketSafe locally, then reload this page.</p><button class="btn" id="refresh">Try again</button></div>';
  toast(error.message, true);
});
