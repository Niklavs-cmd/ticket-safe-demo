const $ = (s) => document.querySelector(s);
const esc = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const money = (x) =>
  Number(x).toLocaleString("en", { maximumFractionDigits: 2 });
const short = (x) => x.slice(0, 7) + "…" + x.slice(-5);
const names = {
  alice: "Alice",
  bob: "Bob",
  charlie: "Charlie",
  organizer: "Organizer",
  gate: "Gate",
};
let state,
  view = "market",
  role = "bob",
  busy = false,
  search = "",
  eventFilter = "",
  savedProof = "",
  gateResult = "";
let toastTimer;
function toast(message, error = false) {
  clearTimeout(toastTimer);
  const t = $("#toast");
  t.textContent = message;
  t.className = error ? "error" : "";
  t.hidden = false;
  toastTimer = setTimeout(() => (t.hidden = true), error ? 10000 : 6000);
}
function eventFor(t) {
  return state.events.find((e) => e.id === t.eventId);
}
function account() {
  return state.accounts.find((a) => a.role === role);
}
function isOwner(t) {
  return t.ownerRole === role;
}
function head(title, sub, extra = "") {
  return `<div class="page-head"><div><h1>${title}</h1><p>${sub}</p></div>${extra}</div>`;
}
function showModal(html) {
  $("#modal-content").innerHTML = html;
  if (!$("#modal").open) $("#modal").showModal();
}
function closeModal() {
  $("#modal").close();
}
function setBusy(value) {
  busy = value;
  document.querySelectorAll("button").forEach((b) => {
    if (value) {
      b.dataset.wasDisabled = String(b.disabled);
      b.disabled = true;
    } else {
      b.disabled = b.dataset.wasDisabled === "true";
      delete b.dataset.wasDisabled;
    }
  });
  $("#persona").disabled = value;
}
async function refresh() {
  const res = await fetch("/api/state");
  const data = await res.json();
  if (!res.ok) throw Error(data.error || "Unable to read local chain");
  state = data;
  render();
}
async function action(actionName, data = {}) {
  if (busy) return null;
  setBusy(true);
  try {
    const res = await fetch("/api/action", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Ticket-Demo": "1" },
      body: JSON.stringify({ action: actionName, role, ...data }),
    });
    const result = await res.json();
    if (!res.ok) throw Error(result.error);
    if (result.state) state = result.state;
    return result;
  } finally {
    setBusy(false);
  }
}
function transactionMessage(result) {
  if (result)
    toast(
      `Confirmed in block ${result.receipt.block} · ${short(result.receipt.hash)}`,
    );
}
function switchView(next) {
  view = next;
  render();
}
function roleNotice(required, label) {
  return `<div class="notice">This workspace needs the ${label} demo account. <button class="btn small secondary" data-role="${required}">Switch to ${label}</button></div>`;
}
function art(e) {
  return `<div class="event-art art-${((e.id - 1) % 3) + 1}" aria-hidden="true"><span class="event-label">FICTIONAL DEMO EVENT</span><strong>${esc(e.name)}</strong><span class="art-symbol">${["◉", "≋", "◇"][(e.id - 1) % 3]}</span></div>`;
}
function marketCard(t) {
  const e = eventFor(t);
  return `<article class="ticket-card">${art(e)}<div class="card-body"><div class="card-meta"><span>Ticket #${String(t.id).padStart(3, "0")}</span><span class="badge">ISSUER VERIFIED</span></div><h3>${esc(e.name)}</h3><p>General admission · Seller: ${esc(names[t.ownerRole] || t.ownerRole)}</p><div class="price-line"><strong>${money(t.price)}<span>DEMO</span></strong><small>Face value ${money(e.faceValue)}</small></div><button class="btn full" data-buy="${t.id}">${isOwner(t) ? "View your listing" : "Review ticket"}</button></div><div class="card-footer">◇ ${money(e.feePercent)}% organizer share · Price cap enforced</div></article>`;
}
function market() {
  const listed = state.tickets.filter((t) => Number(t.price) > 0 && !t.used);
  const filtered = listed.filter(
    (t) =>
      (!eventFilter || t.eventId === Number(eventFilter)) &&
      eventFor(t).name.toLowerCase().includes(search.toLowerCase()),
  );
  return `<section class="hero"><div><p class="eyebrow">A FAIRER SECOND CHANCE</p><h1>The ticket changes hands.<br>The rules stay with it.</h1><p>Explore verified resale with one shared record of ownership. Every purchase runs on your local blockchain.</p></div><div class="hero-art" aria-hidden="true"><div class="decor-ticket second"></div><div class="decor-ticket front"><strong>Riga Afterglow</strong><p>ONE TICKET. ONE OWNER.</p></div><div class="verified-seal">✓</div></div></section><div class="journey"><div><span class="step-num">1</span><span><strong>Organizer issues</strong><small>Recognized ticket origin</small></span></div><div><span class="step-num">2</span><span><strong>Fan lists</strong><small>At or below face value</small></span></div><div><span class="step-num">3</span><span><strong>Buyer receives</strong><small>Atomic payment and transfer</small></span></div><div><span class="step-num">4</span><span><strong>Gate checks</strong><small>One successful admission</small></span></div></div><div class="section-head"><h2>Find your next experience</h2><span>${listed.length} verified listings</span></div><form id="filters" class="filters"><input id="search" aria-label="Search events" placeholder="Search events…" value="${esc(search)}"><select id="event-filter" aria-label="Filter by event"><option value="">All events</option>${state.events.map((e) => `<option value="${e.id}" ${String(e.id) === eventFilter ? "selected" : ""}>${esc(e.name)}</option>`).join("")}</select><button class="btn secondary" type="submit">Find tickets</button></form><div class="card-grid">${filtered.map(marketCard).join("") || '<div class="empty"><h3>No matching listings</h3><p>Try another search, or list a ticket from Alice’s account.</p></div>'}</div><div class="trust-note"><span class="icon">◇</span><div><strong>What does “issuer verified” mean here?</strong><p>The demo organizer created this ticket in the recognized contract. The prototype cannot authenticate uploaded PDFs or tickets from external venues.</p></div></div>`;
}
function walletCard(t) {
  const e = eventFor(t);
  const listed = Number(t.price) > 0;
  return `<article class="ticket-card">${art(e)}<div class="card-body"><div class="card-meta"><span>Ticket #${String(t.id).padStart(3, "0")}</span><span class="badge ${t.used ? "used" : listed ? "listed" : ""}">${t.used ? "REDEEMED" : listed ? "LISTED" : "READY FOR ENTRY"}</span></div><h3>${esc(e.name)}</h3><p>Face value ${money(e.faceValue)} DEMO · ${e.feePercent}% share</p><div class="wallet-actions">${t.used ? "<p>This ticket has already admitted one attendee.</p>" : listed ? `<p>Listed for <strong>${money(t.price)} DEMO</strong></p><button class="btn secondary full" data-cancel="${t.id}">Cancel listing</button>` : `<button class="btn full" data-proof="${t.id}">Create entry pass</button><form data-list="${t.id}" class="list-row"><input name="price" type="number" min="0.01" max="${e.faceValue}" step="0.01" value="${e.faceValue}" aria-label="Resale price for ticket ${t.id}" required><button class="btn secondary" type="submit">List ticket</button></form>`}</div></div><div class="card-footer">Owner ${short(t.owner)} · Proof nonce ${t.nonce}</div></article>`;
}
function wallet() {
  const tickets = state.tickets.filter(isOwner);
  const a = account();
  return (
    head(
      `${names[role]}’s tickets`,
      "Manage your admission rights, resell within the cap, or create a short-lived entry pass.",
    ) +
    `<div class="stat-row"><div class="stat"><strong>${tickets.filter((t) => !t.used).length}</strong><span>Unused tickets</span></div><div class="stat"><strong>${money(a.credits)}</strong><span>DEMO proceeds ready to withdraw</span></div><div class="stat"><strong>${tickets.filter((t) => t.used).length}</strong><span>Redeemed tickets</span></div></div>${Number(a.credits) > 0 ? `<div class="notice row wrap">Sale proceeds are credited by the contract. <button class="btn small" data-withdraw>Withdraw ${money(a.credits)} DEMO</button></div>` : ""}<div class="card-grid">${tickets.map(walletCard).join("") || '<div class="empty"><h3>No tickets in this account</h3><p>Choose Alice or Bob, or buy a listing in the marketplace.</p><button class="btn secondary" data-view="market">Browse tickets</button></div>'}</div><p class="footer-note">1 DEMO = 0.001 local test ETH. Test funds have no monetary value. The local chain also charges simulated gas.</p>`
  );
}
function organizer() {
  const locked = role !== "organizer";
  return (
    head(
      "Organizer studio",
      "Set the admission policy and issue tickets into the recognized contract.",
      `<button class="btn danger" id="reset-demo">Reset demo</button>`,
    ) +
    (locked ? roleNotice("organizer", "Organizer") : "") +
    `<div class="two-col"><section class="panel"><h2>Create a fictional event</h2><p>The face-value cap and organizer share stay fixed for each event.</p><form id="create-event"><div class="field"><label for="event-name">Event name</label><input id="event-name" name="name" maxlength="60" placeholder="e.g. Winter Sessions" required></div><div class="two-col"><div class="field"><label for="face-value">Face value (DEMO)</label><input id="face-value" name="faceValue" type="number" min="0.01" max="10000" step="0.01" value="100" required></div><div class="field"><label for="event-fee">Organizer share (%)</label><input id="event-fee" name="fee" type="number" min="0" max="10" step="0.01" value="5" required></div></div><div class="field"><label for="capacity">Ticket capacity</label><input id="capacity" name="capacity" type="number" min="1" max="1000" value="50" required></div><button class="btn" ${locked ? "disabled" : ""}>Create event</button></form></section><section class="panel"><h2>Issue a validated ticket</h2><p>In a real integration, the organizer would verify entitlement before issuing. This demo assigns fictional tickets to a fan.</p><form id="issue-ticket"><div class="field"><label for="issue-event">Event</label><select name="eventId" id="issue-event">${state.events.map((e) => `<option value="${e.id}">${esc(e.name)} (${e.issued}/${e.capacity})</option>`).join("")}</select></div><div class="field"><label for="recipient">Issue to</label><select name="recipient" id="recipient"><option value="alice">Alice</option><option value="bob">Bob</option><option value="charlie">Charlie</option></select></div><button class="btn" ${locked ? "disabled" : ""}>Issue ticket</button></form><div class="trust-note"><div><strong>Issuer authority is explicit</strong><p>Only the organizer account can create events or issue tickets. A buyer cannot mint their own admission right.</p></div></div>${Number(state.accounts[0].credits) > 0 ? `<p>Organizer proceeds: ${money(state.accounts[0].credits)} DEMO</p><button class="btn secondary" data-withdraw ${locked ? "disabled" : ""}>Withdraw organizer share</button>` : ""}</section></div><section class="panel" style=""><div class="section-head"><h2>Event policies</h2><span>Immutable after creation</span></div><div class="table-wrap"><table><thead><tr><th>Event</th><th>Face value</th><th>Organizer share</th><th>Issued / capacity</th></tr></thead><tbody>${state.events.map((e) => `<tr><td>${esc(e.name)}</td><td>${money(e.faceValue)} DEMO</td><td>${e.feePercent}%</td><td>${e.issued} / ${e.capacity}</td></tr>`).join("")}</tbody></table></div></section>`
  );
}
function gate() {
  return (
    head(
      "Gate simulator",
      "Validate a signed pass and record admission on the local chain. No camera or venue needed.",
    ) +
    (role !== "gate" ? roleNotice("gate", "Gate") : "") +
    `<div class="two-col"><section class="panel"><h2>Check an entry pass</h2><p>Paste a pass from My tickets, or use the latest pass created during this demo.</p><form id="redeem"><div class="field"><label for="gate-proof">Signed pass</label><textarea id="gate-proof" name="proof" placeholder="Paste the entry pass JSON here" required>${esc(savedProof)}</textarea></div><div class="row wrap"><button class="btn" ${role !== "gate" ? "disabled" : ""}>Validate and admit</button><button type="button" class="btn secondary" id="load-pass">Load latest pass</button></div></form><div id="gate-result">${gateResult}</div></section><section class="panel"><h2>What the contract checks</h2><ol class="step-list"><li>The sender is the authorized gate.</li><li>The ticket is unused and has no active listing.</li><li>The current owner signed for this gate, contract, chain and demo instance.</li><li>The proof is within its expiry and uses the current nonce.</li></ol><div class="notice">After a confirmed admission, try the same pass again. The contract rejects the second redemption.</div><p class="footnote">A copied pass can still race its owner for the first admission. Real venues need secure gate challenges and staff procedures. This demo does not verify physical identity.</p></section></div>`
  );
}
function ledger() {
  return (
    head(
      "Transaction ledger",
      "Inspect actual local EVM events, transaction hashes and block numbers.",
    ) +
    `<div class="technical"><strong>Network</strong> Local Hardhat EVM · Chain ${state.chainId}<br><strong>Contract</strong> <code>${state.contract}</code><br><strong>Current block</strong> ${state.block}<br><strong>Persistence</strong> Memory only. Reset deploys a new contract. Restart creates a new local chain.</div><div class="panel"><div class="table-wrap"><table><thead><tr><th>Block</th><th>Contract event</th><th>Ticket / event</th><th>Transaction</th><th></th></tr></thead><tbody>${state.activity.map((a, i) => `<tr><td>${a.block}</td><td class="ledger-type">${esc(a.type)}</td><td>${a.args.ticketId ? "Ticket #" + a.args.ticketId : a.args.eventId ? "Event #" + a.args.eventId : "Account"}</td><td><button class="hash-link" data-log="${i}">${short(a.hash)}</button></td><td><span class="badge">CONFIRMED</span></td></tr>`).join("")}</tbody></table></div></div><p class="footer-note">This is a single local development node. Its blocks demonstrate contract execution, not decentralized consensus, public-network finality or production throughput.</p>`
  );
}
function design() {
  return (
    head(
      "A shared record, with explicit trust",
      "The prototype puts ownership and sale rules in Solidity. The browser makes the flow visible.",
    ) +
    `<div class="flow-grid"><div><strong>Browser interface</strong><p>Marketplace, ticket wallet, issuer tools and simulated gate.</p></div><div><strong>Local demo adapter</strong><p>Node.js switches between pre-funded test signers. No production authentication.</p></div><div><strong>TicketSafe contract</strong><p>Origin, owner, price cap, proceeds and one-time redemption.</p></div><div><strong>Hardhat EVM</strong><p>Executes real bytecode locally with simulated funds and gas.</p></div></div><div class="two-col"><section class="panel"><h2>Payment and ownership settle together</h2><p>At a price of 100 DEMO and a 5% share, the buyer receives the ticket, the seller receives a credit of 95, and the organizer receives a credit of 5.</p><p>If a rule fails, the whole transaction reverts. Recipients withdraw their own credited funds in a separate transaction.</p><ul class="clean-list"><li>A listing revision rejects stale checkout attempts.</li><li>There is no unrestricted transfer function to bypass the cap.</li><li>Owner and nonce checks invalidate older entry proofs.</li></ul></section><section class="panel"><h2>Where trust remains</h2><ul class="clean-list"><li>The organizer must issue legitimate admission rights and honor them.</li><li>Staff control who physically enters.</li><li>Side payments and wallet sales can evade the policy’s purpose.</li><li>Refunds, lost-key recovery and external ticket imports need further design.</li></ul><p>A central database can enforce the same rules for one trusted operator. A shared chain becomes useful when independent services need to verify the same record.</p></section></div><section class="panel"><h2>Try the complete journey</h2><ol class="step-list"><li>As Bob, buy Alice’s Riga Afterglow listing for 80 DEMO.</li><li>Open My tickets and create an entry pass for that ticket.</li><li>Choose Open gate demo, then Validate and admit.</li><li>Submit the same pass again to see replay rejection.</li><li>Switch to Alice and withdraw 76 DEMO of sale proceeds. The organizer receives a credit of 4 DEMO.</li></ol><button class="btn" data-role="bob" data-go="market">Start as Bob</button></section>`
  );
}
function render() {
  if (!state) return;
  document.querySelectorAll("nav [data-view]").forEach((b) => {
    b.classList.toggle("active", b.dataset.view === view);
    b.setAttribute("aria-current", b.dataset.view === view ? "page" : "false");
  });
  $("#persona").value = role;
  $("#chain-status").textContent = `Local EVM · Block ${state.block}`;
  $("#account-summary").innerHTML =
    `<span class="account-amount">${money(account().balance)}</span><span class="account-unit">DEMO balance · test funds</span>`;
  $("#content").innerHTML = { market, wallet, organizer, gate, ledger, design }[
    view
  ]();
}

document.addEventListener("click", async (event) => {
  const b = event.target.closest("button");
  if (!b || b.disabled) return;
  try {
    if (b.dataset.view) return switchView(b.dataset.view);
    if (b.dataset.role) {
      role = b.dataset.role;
      if (b.dataset.go) view = b.dataset.go;
      return render();
    }
    if (b.id === "close-modal") return closeModal();
    if (b.id === "refresh") {
      await refresh();
      return toast("Local chain state refreshed");
    }
    if (b.dataset.buy) {
      const t = state.tickets.find((t) => t.id === Number(b.dataset.buy));
      const e = eventFor(t);
      if (isOwner(t)) return switchView("wallet");
      const fee = (Number(t.price) * e.feePercent) / 100;
      showModal(
        `<div class="modal-eyebrow">VERIFIED RESALE</div><h2>${esc(e.name)}</h2><p class="muted">Ticket #${t.id} · General admission</p><div class="receipt-row"><span>Seller</span><strong>${names[t.ownerRole]}</strong></div><div class="receipt-row"><span>Seller receives</span><strong>${money(Number(t.price) - fee)} DEMO</strong></div><div class="receipt-row"><span>Organizer share (${e.feePercent}%)</span><strong>${money(fee)} DEMO</strong></div><div class="receipt-row total"><span>Total ticket price</span><strong>${money(t.price)} DEMO</strong></div><p class="footnote">Plus simulated gas. Payment credits and ownership update in one transaction. Funds and events are fictional.</p><div class="modal-actions"><button class="btn full" id="confirm-buy" data-id="${t.id}" data-price="${t.price}" data-revision="${t.revision}">Buy as ${names[role]}</button></div>`,
      );
      return;
    }
    if (b.id === "confirm-buy") {
      const result = await action("buy", {
        ticketId: Number(b.dataset.id),
        price: b.dataset.price,
        revision: Number(b.dataset.revision),
      });
      if (!result) return;
      closeModal();
      render();
      transactionMessage(result);
      showModal(
        `<div class="modal-eyebrow">OWNERSHIP CONFIRMED</div><h2>The ticket is now yours</h2><p>The sale credited the seller and organizer in the same transaction that assigned your ticket.</p><div class="technical">Block ${result.receipt.block}<br><code>${result.receipt.hash}</code></div><div class="modal-actions"><button class="btn full" id="show-wallet">View my tickets</button></div>`,
      );
      return;
    }
    if (b.id === "show-wallet") {
      closeModal();
      return switchView("wallet");
    }
    if (b.dataset.cancel) {
      const r = await action("cancel", { ticketId: Number(b.dataset.cancel) });
      render();
      return transactionMessage(r);
    }
    if (b.hasAttribute("data-withdraw")) {
      const r = await action("withdraw");
      render();
      return transactionMessage(r);
    }
    if (b.dataset.proof) {
      const r = await action("proof", { ticketId: Number(b.dataset.proof) });
      if (!r) return;
      savedProof = r.code;
      showModal(
        `<div class="proof-view"><div class="modal-eyebrow">SHORT-LIVED ENTRY PASS</div><h2>Ticket #${r.proof.ticketId}</h2><img src="${r.qr}" alt="QR code containing the signed entry pass"><p>Expires ${new Date(r.proof.deadline * 1000).toLocaleTimeString()}<br>Bound to this owner, gate and demo instance.</p><textarea id="pass-code" aria-label="Signed entry pass" readonly>${esc(r.code)}</textarea><div class="row"><button class="btn secondary" id="copy-pass">Copy pass</button><button class="btn" id="open-gate">Open gate demo</button></div><p class="footnote">The QR and text contain the same proof. The simulator accepts the text directly.</p></div>`,
      );
      return;
    }
    if (b.id === "copy-pass") {
      try {
        await navigator.clipboard.writeText(savedProof);
        toast("Entry pass copied");
      } catch {
        $("#pass-code").select();
        toast("Select and copy the pass text");
      }
      return;
    }
    if (b.id === "open-gate") {
      closeModal();
      role = "gate";
      gateResult = "";
      return switchView("gate");
    }
    if (b.id === "load-pass") {
      if (!savedProof)
        return toast("Create an entry pass in My tickets first", true);
      $("#gate-proof").value = savedProof;
      return;
    }
    if (b.dataset.log) {
      const l = state.activity[Number(b.dataset.log)];
      showModal(
        `<div class="modal-eyebrow">CONTRACT EVENT</div><h2>${esc(l.type)}</h2><p>Confirmed in block ${l.block}</p><div class="technical"><code>${l.hash}</code></div>${Object.entries(
          l.args,
        )
          .map(
            ([k, v]) =>
              `<div class="field"><label>${esc(k)}</label><code>${esc(v)}</code></div>`,
          )
          .join(
            "",
          )}<p class="footnote">Prices and fees in raw contract events use wei. Divide by 10¹⁵ for DEMO units.</p>`,
      );
      return;
    }
    if (b.id === "reset-demo") {
      if (role !== "organizer")
        return toast("Switch to Organizer to reset the demo", true);
      showModal(
        '<div class="modal-eyebrow">RESET LOCAL DEMO</div><h2>Start a fresh demonstration?</h2><p>This deploys a new contract with the original fictional events and tickets. Existing passes will no longer work. Local test balances remain on the same chain until restart.</p><button class="btn danger" id="confirm-reset">Reset tickets and events</button>',
      );
      return;
    }
    if (b.id === "confirm-reset") {
      await action("reset");
      savedProof = "";
      gateResult = "";
      closeModal();
      render();
      toast("Fresh demo contract deployed");
    }
  } catch (error) {
    toast(error.message, true);
  }
});
document.addEventListener("submit", async (event) => {
  event.preventDefault();
  const f = event.target;
  const data = Object.fromEntries(new FormData(f));
  try {
    if (f.id === "filters") {
      search = $("#search").value;
      eventFilter = $("#event-filter").value;
      return render();
    }
    if (f.dataset.list) {
      const r = await action("list", {
        ticketId: Number(f.dataset.list),
        price: data.price,
      });
      render();
      return transactionMessage(r);
    }
    if (f.id === "create-event") {
      const r = await action("createEvent", {
        ...data,
        feeBps: Math.round(Number(data.fee) * 100),
        capacity: Number(data.capacity),
      });
      render();
      return transactionMessage(r);
    }
    if (f.id === "issue-ticket") {
      const r = await action("issue", {
        ...data,
        eventId: Number(data.eventId),
      });
      render();
      return transactionMessage(r);
    }
    if (f.id === "redeem") {
      savedProof = data.proof;
      try {
        const r = await action("redeem", { proof: data.proof });
        if (!r) return;
        gateResult = `<p class="success-box"><strong>Admission confirmed</strong><br>Ticket redeemed in block ${r.receipt.block}. Submit the pass again to test rejection.<br><code>${short(r.receipt.hash)}</code></p>`;
        render();
      } catch (error) {
        gateResult = `<p class="error-box"><strong>Admission rejected</strong><br>${esc(error.message)}</p>`;
        render();
      }
    }
  } catch (error) {
    toast(error.message, true);
  }
});
$("#persona").addEventListener("change", (e) => {
  role = e.target.value;
  render();
});
$("#modal").addEventListener("click", (e) => {
  if (e.target === $("#modal")) closeModal();
});
refresh().catch((error) => {
  $("#content").innerHTML =
    '<div class="empty"><h2>Could not reach the local demo</h2><p>Start the application with <code>npm run demo</code>, then refresh this page.</p></div>';
  toast(error.message, true);
});
