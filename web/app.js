import { createApiClient, RequestError } from "./api.js";
import {
  ticketActions,
  ticketStatus,
  money,
  eventMetadata,
  deadlineLabel,
  accessibleRoute,
  stateBelongsToSession,
} from "./model.js";
import { renderPresenter } from "./presenter.js";
const $ = (s) => document.querySelector(s);
const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const short = (x) => (x ? x.slice(0, 7) + "…" + x.slice(-5) : "");
const names = {
  bob: "Bob",
  alice: "Alice",
  charlie: "Charlie",
  organizer: "Support",
  gate: "Gate staff",
};
const roleName = (role) =>
  role === sessionUser?.role
    ? sessionUser.name
    : names[role] || (/^user_\d+$/.test(role) ? "Fan " + role.slice(5) : "Fan");
let sessionUser = null,
  sessionReady = false,
  afterLogin = null;
let state,
  fan = "guest",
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
const eventFor = (t) => state.events.find((e) => e.id === t.eventId);
const meta = eventMetadata;
const own = (t) => t.ownerRole === fan;
const acct = () => state.accounts.find((a) => a.role === fan);
const listings = (e) =>
  state.tickets.filter(
    (t) =>
      t.eventId === e.id &&
      Number(t.price) > 0 &&
      !t.used &&
      !t.voided &&
      !t.settled &&
      (!t.eventEnd || state.now < t.eventEnd),
  );
function toast(message, error = false) {
  clearTimeout(toastTimer);
  $("#toast").textContent = message;
  $("#toast").className = error ? "error" : "";
  $("#toast").hidden = false;
  toastTimer = setTimeout(() => ($("#toast").hidden = true), 6500);
}
function focusHeading(root = $("#content")) {
  const heading = root.querySelector("h1,h2") || root;
  heading.tabIndex = -1;
  heading.focus({ preventScroll: true });
}
function modal(html, deploymentId) {
  const source = $("#modal").open ? $("#modal-content") : $("#content");
  const displayedDeployment =
    deploymentId ?? source.dataset.deploymentId ?? state?.deploymentId;
  $("#modal-content").innerHTML = html;
  $("#modal-content").dataset.deploymentId = displayedDeployment || "";
  const title = $("#modal-content").querySelector("h2");
  if (title) {
    title.id = "modal-title";
    $("#modal").setAttribute("aria-labelledby", "modal-title");
  }
  if (!$("#modal").open) $("#modal").showModal();
  focusHeading($("#modal-content"));
  syncRequestState();
}
function close() {
  $("#modal").close();
}
function showError(error, form) {
  if (error.status === 401 && sessionUser) {
    afterLogin = { view: view === "presenter" ? "market" : view, id: detailId };
    setSession(null);
    close();
    navigate("login");
    queueMicrotask(() =>
      showError(
        new Error(
          error.message || "Your session expired. Sign in again to continue.",
        ),
      ),
    );
    return;
  }
  const root = $("#modal").open
    ? $("#modal-content")
    : form?.isConnected
      ? form
      : $("#content");
  root.querySelectorAll(".inline-error").forEach((el) => el.remove());
  const alert = document.createElement("div");
  alert.className = "notice error inline-error";
  alert.setAttribute("role", "alert");
  alert.tabIndex = -1;
  alert.innerHTML = `<strong>${error.uncertain ? "Request awaiting confirmation" : "This action could not be completed"}</strong><p>${esc(error.message)}</p>${error.uncertain ? '<button class="btn secondary small" data-retry-request>Check request result</button>' : ""}`;
  if (error.action === "buy" && !error.uncertain) {
    alert.innerHTML +=
      '<p>The latest ticket availability has been loaded.</p><button class="btn secondary small" data-view="event">Review current tickets</button>';
    root
      .querySelector('#checkout button[type="submit"]')
      ?.setAttribute("disabled", "");
  }
  root.prepend(alert);
  alert.focus();
  syncRequestState();
}
const ticketById = (id) => state?.tickets.find((t) => t.id === Number(id));
async function ticketUnavailable() {
  close();
  try {
    await api.refresh();
  } catch (error) {
    if (error.status === 401) throw error;
  }
  render();
  showError(
    new Error(
      "This ticket is no longer available. The ticket list has been updated.",
    ),
  );
}
function heading(title, sub, extra = "") {
  return `<div class="page-head"><div><h1>${esc(title)}</h1><p>${esc(sub)}</p></div>${extra}</div>`;
}
function poster(e, extra = "") {
  const m = meta(e);
  return `<div class="event-image ${extra}" aria-hidden="true"><img src="/assets/${m.style}.jpg" alt="" decoding="async"></div>`;
}
function navigate(next, id) {
  if (accessibleRoute(next, sessionUser) === "login" && next !== "login")
    afterLogin = { view: next, id };
  next = accessibleRoute(next, sessionUser);
  view = next;
  if (id) detailId = Number(id);
  const hash = next === "event" ? "event/" + detailId : next;
  if (location.hash.slice(1) !== hash) history.pushState(null, "", "#" + hash);
  render();
  focusHeading();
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
    "login",
    "register",
  ].includes(v)
    ? v
    : "market";
  if (v === "event") detailId = Number(id) || 1;
  if (sessionReady) {
    const target = accessibleRoute(view, sessionUser);
    if (target === "login" && view !== "login") afterLogin = { view, id };
    view = target;
  }
  if (state) {
    render();
    focusHeading();
  }
}
let requestStorage;
try {
  requestStorage = sessionStorage;
} catch {}
let api;
function applyState(next) {
  if (!stateBelongsToSession(next, sessionUser))
    throw new RequestError(
      "Account changed in another tab. Sign in again to continue.",
      { status: 401, code: "ACCOUNT_CHANGED" },
    );
  state = next;
  for (const a of state.accounts || []) {
    if (!names[a.role])
      names[a.role] = a.role.startsWith("user_")
        ? "Fan " + a.role.slice(5)
        : "Fan";
  }
}
function makeClient() {
  return createApiClient({
    storage: requestStorage,
    storageKey: "ticketsafe-pending-" + (sessionUser?.id || "guest"),
    getDeploymentId: () => state?.deploymentId,
    onState: applyState,
    onPending: (on) => {
      busy = on;
      syncRequestState();
    },
  });
}
function setSession(user) {
  if (sessionUser?.id !== user?.id) {
    savedProof = "";
    gateResult = "";
    selectedSell = 0;
  }
  sessionUser = user;
  fan = user?.role || "guest";
  api = makeClient();
}
setSession(null);
function accountScreen(register = false) {
  return `<section class="account-screen">
    <div><h1>${register ? "Create an account" : "Sign in"}</h1>
      <p>${register ? "Buy tickets, manage your listings and keep track of payments." : "Access your tickets, listings and account balance."}</p></div>
    <div class="panel"><form id="${register ? "register-form" : "login-form"}" class="form-stack">
      ${register ? '<div class="field"><label for="account-name">Name</label><input id="account-name" name="name" minlength="2" maxlength="60" autocomplete="name" required></div>' : ""}
      <div class="field"><label for="account-email">Email</label><input id="account-email" name="email" type="email" maxlength="254" autocomplete="username" required></div>
      <div class="field"><label for="account-password">Password</label><input id="account-password" name="password" type="password" minlength="${register ? "10" : "1"}" maxlength="128" autocomplete="${register ? "new-password" : "current-password"}" required>${register ? "<small>Use at least 10 characters.</small>" : ""}</div>
      <button class="btn full">${register ? "Create account" : "Sign in"}</button>
    </form><p class="footer-note">${register ? "Already have an account?" : "New to TicketSafe?"} <button class="text-link" data-view="${register ? "login" : "register"}">${register ? "Sign in" : "Create account"}</button></p></div>
  </section>`;
}
function syncRequestState() {
  const status = $("#request-status");
  if (status) {
    status.hidden = !busy && !api.pending;
    status.innerHTML = busy
      ? '<span role="status">Saving your request. Please wait…</span>'
      : api.pending
        ? '<span>A previous request needs confirmation.</span><button class="btn secondary small" data-retry-request>Check request result</button>'
        : "";
  }
  $("#content").setAttribute("aria-busy", String(busy));
  $("#modal-content").setAttribute("aria-busy", String(busy));
  document.querySelectorAll("button,input,select,textarea").forEach((el) => {
    if (busy) {
      if (el.dataset.disabled === undefined)
        el.dataset.disabled = String(el.disabled);
      el.disabled = true;
    } else if (el.dataset.disabled !== undefined) {
      el.disabled = el.dataset.disabled === "true";
      delete el.dataset.disabled;
    }
  });
}
async function refresh() {
  await api.refresh();
  render();
}
async function action(name, data = {}, actor = fan) {
  const root = $("#modal").open ? $("#modal-content") : $("#content");
  const deploymentId = root.dataset.deploymentId || state?.deploymentId;
  return api.run(name, { deploymentId, ...data }, actor);
}
async function authAction(endpoint, fields = {}, applyResult = () => {}) {
  if (busy) throw new Error("Please wait for the current request to finish.");
  busy = true;
  syncRequestState();
  try {
    const result = await api.auth(endpoint, fields);
    await applyResult(result);
    return result;
  } catch (error) {
    if (!error.status)
      throw new Error(
        "The account request could not be confirmed. Check the connection, then try signing in.",
      );
    throw error;
  } finally {
    busy = false;
    syncRequestState();
  }
}
function eventCard(e) {
  const m = meta(e),
    ts = listings(e),
    price = ts.length ? Math.min(...ts.map((t) => Number(t.price))) : null;
  return `<article class="event-row">
    <button class="event-row-media" data-event="${e.id}" aria-label="View ${esc(e.name)}">${poster(e)}</button>
    <div class="event-row-body">
      <p class="event-row-date">${esc(m.date)}</p>
      <h3><button class="text-link" data-event="${e.id}">${esc(e.name)}</button></h3>
      <p class="muted">${esc(m.venue)}, ${esc(m.city)}</p>
      <span class="event-availability">${ts.length ? ts.length + " ticket" + (ts.length === 1 ? "" : "s") + " available" : "No tickets listed"}</span>
    </div>
    <div class="event-row-price">
      ${price !== null ? `<small>From</small><strong>${money(price)}</strong>` : ""}
      <button class="btn secondary small" data-event="${e.id}">${ts.length ? "View tickets" : "Event details"}</button>
    </div>
  </article>`;
}
function market() {
  const events = state.events.filter(
    (e) =>
      (category === "All events" || meta(e).category === category) &&
      (e.name + " " + meta(e).city + " " + meta(e).venue)
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  return `<section class="market-intro">
    <h1>Browse events</h1>
    <p>Buy and sell tickets directly with other fans.</p>
    <form id="search-form" class="search-bar">
      <input name="search" aria-label="Search events or cities" placeholder="Search by event, venue or city" value="${esc(search)}">
      <button class="btn" type="submit">Search</button>
    </form>
  </section>
  <div class="market-layout">
    <section id="events">
      <div class="section-head"><h2>${search ? "Search results" : "Events"}</h2><span>${events.length} ${events.length === 1 ? "event" : "events"}</span></div>
      <div class="categories">${["All events", "Music", "Culture", "Other"].map((c) => `<button class="category-chip ${category === c ? "active" : ""}" data-category="${c}" aria-pressed="${category === c}">${c}</button>`).join("")}</div>
      <div class="event-list">${events.map(eventCard).join("") || '<div class="empty"><h3>No events found</h3><p>Try a different event, venue or city.</p><button class="btn secondary" id="clear-search">Clear filters</button></div>'}</div>
    </section>
    <aside class="marketplace-help">
      <section><h2>Protected payments</h2><p>The seller is paid after admission, or 24 hours after the event ends if no claim is open.</p><button class="text-link" data-view="protection">How buyer protection works</button></section>
      <section><h2>Have a ticket to sell?</h2><p>List it at or below face value. Track the sale and payout from your account.</p><button class="btn secondary" data-view="sell">Sell a ticket</button></section>
    </aside>
  </div>`;
}
function eventPage() {
  const e = state.events.find((e) => e.id === detailId);
  if (!e)
    return '<div class="empty"><h1>Event not found</h1><button class="btn" data-view="market">Browse events</button></div>';
  const m = meta(e),
    ts = listings(e);
  return `<button class="text-link back-link" data-view="market">All events</button>
  <section class="event-summary">
    ${poster(e, "detail-image")}
    <div class="event-summary-copy">
      <p class="event-category">${esc(m.category)}</p><h1>${esc(e.name)}</h1>
      <div class="event-facts">
        <div><strong>${esc(m.date)}</strong><span>Doors ${esc(m.time || "TBA")}</span></div>
        <div><strong>${esc(m.venue)}</strong><span>${esc(m.city)}</span></div>
      </div>
    </div>
  </section>
  <div class="event-purchase-grid">
    <section class="offer-section">
      <div class="section-head"><h2>Available tickets</h2><span>Face value ${money(e.faceValue)}</span></div>
      <p class="muted">One person per ticket. Resale prices cannot exceed face value.</p>
      ${ts.map((t) => `<div class="listing-row">
        <div class="seller-avatar">${esc(roleName(t.ownerRole)?.slice(0, 1) || "F")}</div>
        <div class="listing-info"><strong>${esc(roleName(t.ownerRole) || "Fan")}’s ticket</strong><small>General admission · Ticket #${t.id}</small><small>${t.provenance === "seller_submitted" ? "Seller submitted · Not independently verified" : "Issued ticket"}</small></div>
        <div><strong class="price">${money(t.price)}</strong><button class="btn small ${own(t) ? "secondary" : ""}" data-buy="${t.id}">${own(t) ? "Manage listing" : "Buy ticket"}</button></div>
      </div>`).join("") || '<div class="empty"><h3>No tickets listed</h3><p>There are no resale tickets available for this event.</p></div>'}
    </section>
    <aside class="protection-summary">
      <h2>Buyer protection</h2>
      <p>Your payment stays held until admission or the claim deadline. An open claim pauses the seller’s payout.</p>
      <p>If entry fails, report the problem from My tickets. Refunds require support approval.</p>
      <button class="text-link" data-view="protection">Read the protection policy</button>
    </aside>
  </div>
  <section class="event-about"><h2>About the event</h2><p>${esc(m.description)}</p></section>`;
}
function walletCard(t) {
  const e = eventFor(t),
    allowed = ticketActions(t, fan, state.now),
    status = ticketStatus(t, state.now);
  let controls = "";
  if (t.voided)
    controls =
      "<p>Your approved refund was credited to your balance. This ticket is no longer valid.</p>";
  else if (t.used)
    controls = "<p>You’re checked in. Seller payouts have been released.</p>";
  else if (t.claimStatus === "pending")
    controls =
      '<div class="notice"><strong>Your entry issue is in review.</strong><p>Payment stays held. Entry and resale are paused until the decision.</p></div>';
  else if (t.settled)
    controls =
      "<p>The event ended and the claim window closed. Seller payouts were released. This ticket was not checked in.</p>";
  else {
    if (allowed.cancel)
      controls += `<p>Listed for <strong>${money(t.price)}</strong></p><button class="btn secondary full" data-cancel="${t.id}">Cancel listing</button>`;
    if (allowed.entry)
      controls += `<button class="btn full" data-proof="${t.id}">Show entry pass</button>`;
    if (allowed.sell)
      controls += `<button class="btn secondary full" data-sell-ticket="${t.id}">Sell this ticket</button>`;
    if (!allowed.entry && !Number(t.price))
      controls += "<p>Entry has closed for this event.</p>";
    if (allowed.claim)
      controls += `<button class="text-link" data-claim="${t.id}">Problem at the entrance?</button>`;
    if (t.claimStatus === "rejected")
      controls +=
        '<p class="footer-note">Claim declined. Payment remains held until entry or the claim deadline.</p>';
  }
  return `<article class="ticket-card">${poster(e)}<div class="card-body"><div class="card-meta"><span>Ticket #${String(t.id).padStart(3, "0")}</span><span class="badge ${t.voided ? "refunded" : t.used || t.settled ? "used" : ""}">${status}</span></div><h3>${esc(e.name)}</h3><p class="muted">${esc(meta(e).date)} · ${esc(meta(e).venue)}</p><p class="ticket-origin">${t.provenance === "seller_submitted" ? "Seller submitted · Not independently verified" : "Issued ticket"}</p><div class="wallet-actions">${controls}</div>${t.escrow && !t.settled && !t.voided && !t.used ? `<p class="footer-note">Report an entry issue by ${deadlineLabel(t.claimDeadline)}. An open claim keeps payment held.</p>` : ""}</div></article>`;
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
      "My tickets",
      "Manage entry passes, listings and payments.",
    ) +
    `<div class="stat-row"><div class="stat"><strong>${tickets.filter((t) => !t.used && !t.voided && !t.settled && (!t.eventEnd || state.now < t.eventEnd)).length}</strong><span>Upcoming tickets</span></div><div class="stat"><strong>${money(a.pendingSales)}</strong><span>Seller payouts on hold</span></div><div class="stat"><strong>${money(a.credits)}</strong><span>Available balance</span></div></div>${Number(a.credits) > 0 ? `<div class="notice row wrap"><div><strong>Your balance is ready.</strong><p>Includes released sales and approved refunds.</p></div><button class="btn" data-withdraw>Collect ${money(a.credits)} balance</button></div>` : ""}<div class="card-grid">${tickets.map(walletCard).join("") || '<div class="empty"><h2>No tickets in your account</h2><p>Tickets you buy will appear here, ready for entry or resale.</p><button class="btn" data-view="market">Explore events</button></div>'}</div>${sales.length ? `<section class="panel"><div class="section-head"><h2>Your sales</h2><span class="muted">Payout status</span></div>${sales.map(({ t, p }) => `<div class="receipt-row"><div><strong>${esc(eventFor(t).name)}</strong><small>Ticket #${t.id} · Buyer: ${esc(roleName(p.buyerRole))}</small></div><div><strong>${money(Number(p.amount) - Number(p.fee))}</strong><small>${p.status === "held" ? "Held until entry or claim deadline" : p.status === "refunded" ? "Cancelled · buyer refunded" : "Released to balance"}</small></div></div>`).join("")}</section>` : ""}`
  );
}
function sell() {
  const eligible = state.tickets.filter(
    (t) => ticketActions(t, fan, state.now).sell,
  );
  const t = eligible.find((t) => t.id === selectedSell) || eligible[0];
  if (t) selectedSell = t.id;
  return (
    heading(
      "Sell a ticket",
      "Add a ticket or choose one from your account to list for sale.",
    ) +
    `<div class="section-head"><p>Choose your ticket, set a price, then review before publishing.</p><button class="btn secondary" id="add-ticket">Add ticket</button></div>${t ? `<div class="details-grid"><section class="panel"><h2>Listing details</h2><form id="sell-form" class="form-stack"><div class="field"><label for="sell-ticket">Choose a ticket from your account</label><select id="sell-ticket" name="ticketId">${eligible.map((x) => `<option value="${x.id}" ${x.id === t.id ? "selected" : ""}>${esc(eventFor(x).name)} · #${x.id}</option>`).join("")}</select></div><div class="field"><label for="sell-price">Your asking price (€)</label><input id="sell-price" name="price" type="number" step="0.01" min="0.01" max="${eventFor(t).faceValue}" value="${eventFor(t).faceValue}" required><small>Maximum ${money(eventFor(t).faceValue)} — the original face value.</small></div><div id="sell-estimate"></div><label class="checkbox-row"><input type="checkbox" required> I understand payout happens after entry or the claim deadline. An open claim keeps payment held, and an approved claim refunds the buyer.</label><button class="btn full">Review listing</button></form></section><aside class="sell-summary">${poster(eventFor(t))}<div class="panel"><h3>When you get paid</h3><p>The buyer pays at checkout. Funds stay held until admission or 24 hours after the event ends. Open claims pause release. Track the sale in My tickets.</p><p class="footer-note">Add a ticket using its reference, or resell one already in your account. Seller submissions are not independently verified.</p></div></aside></div>` : '<div class="empty"><h2>No tickets ready to sell</h2><p>Add a ticket to begin, or cancel an existing listing from My tickets.</p><button class="btn" data-view="wallet">View my tickets</button></div>'}`
  );
}
function protection() {
  return (
    heading(
      "Buyer protection",
      "How payments, admission and refund reviews work.",
    ) +
    `<div class="three-col"><section class="panel"><h2>At checkout</h2><p>Ownership moves to your account at checkout. The seller’s payout waits until admission, or 24 hours after the event ends if no claim is open.</p></section><section class="panel"><h2>At the gate</h2><p>The entry check marks the ticket used and releases the held payouts. The same ticket cannot be admitted twice.</p></section><section class="panel"><h2>If entry fails</h2><p>Report an issue from My tickets. Support reviews it; approved claims refund the purchase price to your balance and invalidate the ticket.</p></section></div><div class="two-col"><section class="panel"><h2>What protection means</h2><ul class="clean-list"><li>Report an entry issue within 24 hours after the event ends.</li><li>If you do not attend or open a claim, payouts release after that deadline.</li><li>Funds remain held while a claim is reviewed.</li><li>A rejected scan does not automatically authorize a refund.</li><li>Approval returns the full purchase amount; no organizer share is retained.</li><li>Already-admitted tickets cannot receive an entry-failure refund.</li></ul></section><section class="panel"><h2>Know where your ticket comes from</h2><p>Seller-submitted tickets are not independently verified. Check the listing details before buying.</p><p>Buyer protection provides a review process for eligible admission problems. It does not guarantee a ticket’s authenticity or make every refused scan eligible for a refund.</p><button class="btn secondary" data-view="market">Find an event</button></section></div>`
  );
}
function presenter() {
  return renderPresenter(
    { state, tool, savedProof, gateResult },
    { heading, esc, money, eventFor, roleName, short, deadlineLabel },
  );
}
function render() {
  if (!state && !["login", "register"].includes(view)) {
    syncRequestState();
    return;
  }
  $("#account-label").textContent = sessionUser ? sessionUser.name : "Sign in";
  $("#account-menu").setAttribute(
    "aria-label",
    sessionUser ? "Account menu" : "Sign in",
  );
  $("#presenter-tools").hidden = !sessionUser?.isAdmin;
  document.querySelectorAll("nav [data-view]").forEach((b) => {
    b.classList.toggle("active", b.dataset.view === view);
    if (b.dataset.view === view) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  });
  $("#content").innerHTML = (
    {
      market,
      event: eventPage,
      wallet,
      sell,
      protection,
      presenter,
      login: () => accountScreen(),
      register: () => accountScreen(true),
    }[view] || market
  )();
  $("#content").dataset.deploymentId = state?.deploymentId || "";
  if (view === "sell" && $("#sell-price")) updateEstimate();
  const pageTitle =
    view === "market"
      ? "Browse events"
      : $("#content h1")?.innerText.replace(/\s+/g, " ").trim() ||
        "Browse events";
  document.title = `${pageTitle} — TicketSafe`;
  syncRequestState();
}
function updateEstimate() {
  const t = state.tickets.find((t) => t.id === selectedSell);
  if (!t) return;
  const price = Number($("#sell-price").value) || 0,
    fee = (price * eventFor(t).feePercent) / 100;
  $("#sell-estimate").innerHTML =
    `<div class="receipt-row"><span>Organizer share (${eventFor(t).feePercent}%)</span><strong>${money(fee)}</strong></div><div class="receipt-row total"><span>Your payout after release</span><strong>${money(price - fee)}</strong></div>`;
}
function checkout(t) {
  const e = eventFor(t);
  const deploymentId =
    $("#content").dataset.deploymentId || state?.deploymentId;
  modal(
    `<h2>Confirm purchase</h2><p>${esc(e.name)} · General admission · Ticket #${t.id}</p><div class="receipt-row"><span>Ticket from ${esc(roleName(t.ownerRole))}</span><strong>${money(t.price)}</strong></div><div class="receipt-row"><span>Additional buyer fee</span><strong>${money(0)}</strong></div><div class="receipt-row total"><span>Total</span><strong>${money(t.price)}</strong></div><div class="notice"><strong>Your payment is held until entry or the claim deadline.</strong><p>Report an entry problem by ${deadlineLabel(e.claimDeadline)}. An open claim pauses payout; otherwise it releases 24 hours after the event ends. Refunds require support approval.</p></div><form id="checkout"><input name="deploymentId" type="hidden" value="${esc(deploymentId)}"><input name="ticketId" type="hidden" value="${t.id}"><input name="price" type="hidden" value="${t.price}"><input name="revision" type="hidden" value="${t.revision}"><label class="checkbox-row"><input type="checkbox" required> I understand the payment hold and refund review.</label><button class="btn full" type="submit">Buy ticket · ${money(t.price)}</button></form><p class="footer-note">Payment is simulated. No card is charged.</p>`,
  );
}
document.addEventListener("click", async (ev) => {
  const b = ev.target.closest("button");
  if (!b || b.disabled) return;
  try {
    if (b.id === "retry-start") {
      await start();
      return;
    }
    if (b.id === "close-modal") return close();
    if (b.hasAttribute("data-retry-request")) {
      await api.retry();
      close();
      render();
      focusHeading();
      return toast(
        "Request confirmed. Your tickets and balance are up to date.",
      );
    }
    if (b.dataset.advanceEvent)
      return modal(
        `<h2>Advance the test clock?</h2><p>This advances the whole local chain past this event’s claim deadline. Every other event whose deadline has passed can also settle. Open claims keep their funds held.</p><button class="btn" data-confirm-advance="${b.dataset.advanceEvent}">Advance clock</button>`,
      );
    if (b.dataset.confirmAdvance) {
      await action(
        "advanceClock",
        { eventId: Number(b.dataset.confirmAdvance) },
        "organizer",
      );
      close();
      render();
      focusHeading();
      return toast("Test clock advanced and due payouts checked.");
    }
    if (b.id === "add-ticket" && !sessionUser) return navigate("login");
    if (b.id === "add-ticket")
      return modal(
        `<h2>Add ticket</h2><p>Choose the event and enter your ticket reference. Seller submissions are not independently verified.</p><form id="add-ticket-form" class="form-stack"><div class="field"><label for="add-event">Event</label><select id="add-event" name="eventId">${state.events.map((e) => `<option value="${e.id}">${esc(e.name)}</option>`).join("")}</select></div><div class="field"><label for="ticket-reference">Ticket reference</label><input id="ticket-reference" name="reference" minlength="6" maxlength="64" pattern="[A-Za-z0-9 -]+" placeholder="e.g. RIGA-2048" required><small>Use 6–64 letters, numbers, spaces or hyphens. Each reference can be added once per event.</small></div><label class="checkbox-row"><input type="checkbox" required>I own this ticket and understand it has not been independently verified.</label><button class="btn full">Add ticket to my account</button></form>`,
      );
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
    if (b.id === "account-menu") {
      if (!sessionUser) return navigate("login");
      return modal(
        `<h2>${esc(sessionUser.name)}’s account</h2><p>${esc(sessionUser.email)}</p><div class="form-stack"><button class="btn secondary" data-view="wallet">My tickets</button>${sessionUser.isAdmin ? '<button class="btn secondary" data-view="presenter">Admin panel</button>' : ""}<button class="btn secondary" id="logout">Sign out</button></div>`,
      );
    }
    if (b.id === "logout") {
      await authAction("logout", {}, async () => {
        setSession(null);
        close();
        navigate("market");
        await refresh();
      });
      return toast("Signed out.");
    }
    if (b.id === "presenter-tools" && sessionUser?.isAdmin) {
      tool = "gate";
      return navigate("presenter");
    }
    if (b.dataset.tool && sessionUser?.isAdmin) {
      tool = b.dataset.tool;
      return render();
    }
    if (b.id === "refresh") {
      await refresh();
      return toast("Updated");
    }
    if (b.dataset.buy) {
      if (!sessionUser) {
        afterLogin = { view: "event", id: detailId };
        return navigate("login");
      }
      const t = ticketById(b.dataset.buy);
      if (!t || (!own(t) && !(Number(t.price) > 0)))
        return ticketUnavailable();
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
      return toast("Available balance collected.");
    }
    if (b.dataset.proof || b.dataset.refreshProof) {
      const r = await action("proof", {
        ticketId: Number(b.dataset.proof || b.dataset.refreshProof),
      });
      if (!r) return;
      savedProof = r.code;
      const passTicket = ticketById(r.proof.ticketId);
      modal(
        `<div class="proof-view"><p class="eyebrow">Your entry pass</p><h2>${esc(passTicket ? eventFor(passTicket).name : "Entry pass")}</h2><p>Ticket #${r.proof.ticketId} · General admission</p><img src="${r.qr}" alt="Your signed entry QR code" width="280" height="280"><p>Show this at the entrance.<br>Valid until ${new Date(r.proof.deadline * 1000).toLocaleTimeString()}.</p><details><summary>Pass details</summary><textarea id="pass-code" aria-label="Signed entry pass" readonly>${esc(r.code)}</textarea></details><div class="row wrap"><button class="btn secondary" data-refresh-proof="${r.proof.ticketId}">Refresh entry pass</button><button class="btn secondary" id="copy-pass">Copy pass</button></div></div>`,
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
    if (b.dataset.claim) {
      const t = ticketById(b.dataset.claim);
      if (!t) return ticketUnavailable();
      return modal(
        `<h2>Report an entry problem</h2><p>${esc(eventFor(t).name)} · Ticket #${t.id}</p><p>Your payment stays held while support reviews the issue. Opening a claim pauses entry and resale. Report by ${deadlineLabel(t.claimDeadline)}.</p><form id="claim-form" class="form-stack"><input type="hidden" name="ticketId" value="${t.id}"><div class="field"><label for="claim-reason">What happened?</label><select id="claim-reason" name="reason"><option value="entry_refused">My ticket was refused at the entrance</option><option value="event_cancelled">The event was cancelled</option><option value="other">Another admission problem</option></select></div><button class="btn full">Submit claim for review</button></form><p class="footer-note">Claims require support review before a refund is approved.</p>`,
      );
    }
    if (b.dataset.resolve) {
      return modal(
        `<p class="eyebrow">Support decision</p><h2>${b.dataset.approved === "true" ? "Approve this refund?" : "Decline this claim?"}</h2><p>${b.dataset.approved === "true" ? "Approval invalidates the ticket and refunds every buyer in its resale history. Seller payouts are cancelled." : "The claim is declined. Payment stays held until entry or the claim deadline. If the event has ended, the ticket cannot be admitted. This claim cannot be submitted again for the same ownership period."}</p><p>Confirm only after reviewing the admission issue. No external evidence is checked automatically.</p><button class="btn full" data-confirm-resolve="${b.dataset.resolve}" data-approved="${b.dataset.approved}">Confirm support decision</button>`,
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
        `<p class="eyebrow">Contract event</p><h2>${esc(a.type)}</h2><p>Block ${a.block}</p><p class="technical">${a.hash}</p>${Object.entries(
          a.args,
        )
          .map(
            ([k, v]) =>
              `<div class="field"><strong>${esc(k)}</strong><code>${esc(v)}</code></div>`,
          )
          .join(
            "",
          )}<p class="footer-note">Raw monetary values are wei. 10¹⁵ wei represents €1 in the test environment.</p>`,
      );
    }
    if (b.id === "reset-test-data")
      return modal(
        '<p class="eyebrow">Admin control</p><h2>Reset test data?</h2><p>This replaces events, tickets, purchases and claims. Previous passes stop working. Registered accounts remain.</p><button class="btn" id="confirm-reset">Reset test data</button>',
      );
    if (b.id === "confirm-reset") {
      await action("reset", {}, "organizer");
      savedProof = "";
      gateResult = "";
      fan = sessionUser?.role || "guest";
      close();
      navigate("market");
      return toast("Test data reset.");
    }
  } catch (error) {
    showError(error);
  }
});
document.addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const f = ev.target,
    d = Object.fromEntries(new FormData(f));
  try {
    if (f.id === "login-form" || f.id === "register-form") {
      const submit = f.querySelector("button");
      submit.disabled = true;
      submit.textContent = "Please wait…";
      try {
        await authAction(
          f.id === "register-form" ? "register" : "login",
          d,
          (result) => {
            setSession(result.user);
            applyState(result.state);
            sessionReady = true;
            const destination = afterLogin || { view: "wallet" };
            afterLogin = null;
            navigate(destination.view, destination.id);
          },
        );
        toast(f.id === "register-form" ? "Account created." : "Signed in.");
      } finally {
        if (submit.isConnected) {
          submit.disabled = false;
          submit.textContent =
            f.id === "register-form" ? "Create account" : "Sign in";
        }
      }
      return;
    }
    if (f.id === "add-ticket-form") {
      const before = new Set(state.tickets.map((t) => t.id));
      await action("addTicket", {
        eventId: Number(d.eventId),
        reference: d.reference,
      });
      selectedSell =
        state.tickets.find((t) => own(t) && !before.has(t.id))?.id || 0;
      close();
      navigate("sell");
      return toast("Ticket added. Set a price to list it.");
    }
    if (f.id === "search-form") {
      search = d.search;
      render();
      $("#events").scrollIntoView({ behavior: "instant" });
      focusHeading($("#events"));
      return;
    }
    if (f.id === "checkout") {
      const r = await action("buy", {
        ticketId: Number(d.ticketId),
        deploymentId: d.deploymentId,
        price: d.price,
        revision: Number(d.revision),
      });
      if (!r) return;
      render();
      modal(
        '<h2>Purchase confirmed</h2><p>It’s waiting in My tickets. Your payment is held until entry or the claim deadline, so the seller hasn’t been paid yet.</p><div class="notice"><strong>Purchased with buyer protection</strong><p>Need help at the entrance? Open a claim from your ticket.</p></div><button class="btn full" data-view="wallet">View my ticket</button>',
      );
      return;
    }
    if (f.id === "sell-form") {
      const t = ticketById(d.ticketId);
      if (!t) return ticketUnavailable();
      const e = eventFor(t),
        price = Number(d.price),
        fee = (price * e.feePercent) / 100;
      modal(
        `<h2>Review listing</h2><p>${esc(e.name)} · Ticket #${t.id}</p><div class="receipt-row"><span>Asking price</span><strong>${money(price)}</strong></div><div class="receipt-row"><span>Organizer share</span><strong>${money(fee)}</strong></div><div class="receipt-row total"><span>Your payout after release</span><strong>${money(price - fee)}</strong></div><form id="publish-listing"><input type="hidden" name="ticketId" value="${t.id}"><input type="hidden" name="price" value="${price}"><button class="btn full">Publish listing</button></form>`,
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
          '<div class="notice success"><strong>Entry accepted</strong><p>Ticket used. Held seller payouts have been released.</p></div>';
      } catch (error) {
        gateResult = `<div class="notice error" role="alert"><strong>${error.uncertain ? "Admission awaiting confirmation" : "Entry refused"}</strong><p>${esc(error.message)}</p>${error.uncertain ? '<button class="btn secondary" data-retry-request>Check request result</button>' : ""}</div>`;
      }
      render();
      const result =
        $("#content .notice[role=alert]") || $("#content .notice.success");
      if (result) {
        result.tabIndex = -1;
        result.focus();
      }
      return;
    }
    if (f.id === "create-event") {
      await action(
        "createEvent",
        {
          ...d,
          feeBps: Math.round(Number(d.fee) * 100),
          startsAt: Math.floor(new Date(d.startsAt).getTime() / 1000),
          endsAt: Math.floor(new Date(d.endsAt).getTime() / 1000),
          capacity: Number(d.capacity),
        },
        "organizer",
      );
      render();
      return toast("Event created.");
    }
    if (f.id === "issue-ticket") {
      await action("issue", { ...d, eventId: Number(d.eventId) }, "organizer");
      render();
      return toast("Ticket issued to the customer account.");
    }
  } catch (error) {
    showError(error, f);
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
  if (ev.target !== $("#modal")) return;
  const rect = $("#modal").getBoundingClientRect();
  if (
    ev.clientX < rect.left ||
    ev.clientX > rect.right ||
    ev.clientY < rect.top ||
    ev.clientY > rect.bottom
  )
    close();
});
window.addEventListener("hashchange", route);
route();
async function start() {
  const session = await api.session();
  setSession(session.user);
  sessionReady = true;
  await api.refresh();
  route();
}
start().catch((error) => {
  $("#content").innerHTML =
    '<div class="empty"><h1>TicketSafe could not connect.</h1><p>Check that the local app is running, then try again.</p><button class="btn" id="retry-start">Try again</button></div>';
  showError(error);
});
