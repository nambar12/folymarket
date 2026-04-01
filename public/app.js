// ─── State ────────────────────────────────────────────────────────────────────
const state = {
  user: null,
  token: localStorage.getItem("fmtoken"),
  view: "home",       // home | market | create | mybets | leaderboard
  marketId: null,
  filter: "open",
};

// ─── API ─────────────────────────────────────────────────────────────────────
const api = {
  headers() {
    const h = { "Content-Type": "application/json" };
    if (state.token) h["Authorization"] = `Bearer ${state.token}`;
    return h;
  },
  async get(path) {
    const r = await fetch(path, { headers: this.headers() });
    return r.json();
  },
  async post(path, body) {
    const r = await fetch(path, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify(body),
    });
    return r.json();
  },
};

// ─── Toast ────────────────────────────────────────────────────────────────────
function toast(msg, type = "success") {
  let container = document.querySelector(".toast-container");
  if (!container) {
    container = el("div", { class: "toast-container" });
    document.body.appendChild(container);
  }
  const t = el("div", { class: `toast ${type}` }, msg);
  container.appendChild(t);
  setTimeout(() => t.remove(), 3200);
}

// ─── DOM Helpers ──────────────────────────────────────────────────────────────
function el(tag, attrs = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") e.className = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v);
  }
  for (const c of children) {
    if (c == null) continue;
    e.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
  }
  return e;
}

function html(str) {
  const d = document.createElement("div");
  d.innerHTML = str;
  return d.firstElementChild;
}

function setHTML(node, str) {
  node.innerHTML = str;
}

// ─── Formatters ───────────────────────────────────────────────────────────────
function fmt$(n) {
  return "$" + Number(n ?? 0).toFixed(2);
}

function fmtProb(yes, no) {
  const total = yes + no;
  if (total === 0) return 50;
  return Math.round((yes / total) * 100);
}

function fmtDate(d) {
  if (!d) return "—";
  return new Date(d + (d.includes("T") ? "" : "Z")).toLocaleString(undefined, {
    month: "short", day: "numeric", year: "numeric",
    hour: "2-digit", minute: "2-digit",
  });
}

function fmtRelative(d) {
  if (!d) return "";
  const diff = new Date(d + (d.includes("T") ? "" : "Z")) - Date.now();
  const abs = Math.abs(diff);
  if (abs < 60000) return "just now";
  if (abs < 3600000) return `${Math.round(abs / 60000)}m ${diff > 0 ? "left" : "ago"}`;
  if (abs < 86400000) return `${Math.round(abs / 3600000)}h ${diff > 0 ? "left" : "ago"}`;
  return `${Math.round(abs / 86400000)}d ${diff > 0 ? "left" : "ago"}`;
}

function marketStatus(m) {
  if (m.resolution) return m.resolution === "YES" ? "yes" : "no";
  if (new Date(m.close_time + (m.close_time.includes("T") ? "" : "Z")) < Date.now()) return "closed";
  return "open";
}

function statusLabel(m) {
  const s = marketStatus(m);
  const labels = { open: "🟢 Open", closed: "⏳ Pending", yes: "✅ YES", no: "❌ NO" };
  const classes = { open: "status-open", closed: "status-closed", yes: "status-yes", no: "status-no" };
  return `<span class="market-status ${classes[s]}">${labels[s]}</span>`;
}

function calcPayout(amount, position, yesPool, noPool) {
  const bet = parseFloat(amount) || 0;
  if (bet <= 0) return { payout: 0, profit: 0 };
  const myPool = position === "YES" ? yesPool + bet : noPool + bet;
  const total = yesPool + noPool + bet;
  const payout = (bet / myPool) * total;
  return { payout, profit: payout - bet };
}

// ─── Render ───────────────────────────────────────────────────────────────────
function render() {
  const app = document.getElementById("app");
  if (!state.user) {
    app.innerHTML = "";
    app.appendChild(renderAuth());
    return;
  }
  app.innerHTML = "";
  app.appendChild(renderNav());
  const page = el("div", { class: "page" });
  app.appendChild(page);

  switch (state.view) {
    case "home":        renderHome(page); break;
    case "market":      renderMarket(page); break;
    case "create":      renderCreate(page); break;
    case "mybets":      renderMyBets(page); break;
    case "leaderboard": renderLeaderboard(page); break;
  }
}

// ─── Nav ──────────────────────────────────────────────────────────────────────
function renderNav() {
  const nav = el("nav", { class: "nav" });
  const logo = el("a", { class: "nav-logo", href: "#", onclick(e) { e.preventDefault(); navigate("home"); } });
  logo.innerHTML = `📈 Folymarket`;
  nav.appendChild(logo);

  const links = el("div", { class: "nav-links" });
  const navItems = [
    { id: "home", label: "Markets" },
    { id: "create", label: "+ New Market" },
    { id: "mybets", label: "My Bets" },
    { id: "leaderboard", label: "Leaderboard" },
  ];
  for (const item of navItems) {
    const btn = el("button", {
      class: `nav-btn${state.view === item.id ? " active" : ""}`,
      onclick() { navigate(item.id); },
    }, item.label);
    links.appendChild(btn);
  }
  nav.appendChild(links);

  const right = el("div", { class: "nav-right" });
  right.innerHTML = `
    <span class="nav-user">Hello, <strong>${state.user.username}</strong></span>
    <span class="balance-badge">${fmt$(state.user.balance)}</span>
  `;
  const logoutBtn = el("button", {
    class: "btn btn-ghost",
    style: "padding:7px 12px;font-size:13px;",
    async onclick() {
      await api.post("/api/logout", {});
      state.token = null;
      state.user = null;
      localStorage.removeItem("fmtoken");
      navigate("home");
    },
  }, "Logout");
  right.appendChild(logoutBtn);
  nav.appendChild(right);
  return nav;
}

// ─── Auth ─────────────────────────────────────────────────────────────────────
function renderAuth() {
  const wrap = el("div", { class: "auth-wrap" });
  const card = el("div", { class: "auth-card" });
  wrap.appendChild(card);

  card.innerHTML = `
    <div class="auth-logo">
      <span class="emoji">📈</span>
      <h1>Folymarket</h1>
      <p>Family prediction markets with fake money</p>
    </div>
    <div class="auth-tabs">
      <button class="auth-tab active" id="tab-login">Login</button>
      <button class="auth-tab" id="tab-register">Register</button>
    </div>
    <div id="auth-error"></div>
    <form id="auth-form">
      <div class="form-group">
        <label>Username</label>
        <input type="text" id="auth-username" placeholder="Enter username" required autocomplete="username" />
      </div>
      <div class="form-group">
        <label>Password</label>
        <input type="password" id="auth-password" placeholder="Enter password" required autocomplete="current-password" />
      </div>
      <button type="submit" class="btn btn-primary btn-full" id="auth-submit">Login</button>
    </form>
    <p class="text-muted mt-16" style="font-size:13px;text-align:center;">
      Every player starts with <strong style="color:#00c087">$100</strong> of play money 🎉
    </p>
  `;

  let mode = "login";
  card.querySelector("#tab-login").addEventListener("click", () => {
    mode = "login";
    card.querySelector("#tab-login").classList.add("active");
    card.querySelector("#tab-register").classList.remove("active");
    card.querySelector("#auth-submit").textContent = "Login";
    card.querySelector("#auth-error").innerHTML = "";
  });
  card.querySelector("#tab-register").addEventListener("click", () => {
    mode = "register";
    card.querySelector("#tab-register").classList.add("active");
    card.querySelector("#tab-login").classList.remove("active");
    card.querySelector("#auth-submit").textContent = "Create Account";
    card.querySelector("#auth-error").innerHTML = "";
  });

  card.querySelector("#auth-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const username = card.querySelector("#auth-username").value.trim();
    const password = card.querySelector("#auth-password").value;
    const errEl = card.querySelector("#auth-error");
    const btn = card.querySelector("#auth-submit");

    btn.disabled = true;
    btn.textContent = "…";
    errEl.innerHTML = "";

    const path = mode === "login" ? "/api/login" : "/api/register";
    const data = await api.post(path, { username, password });

    if (data.error) {
      errEl.innerHTML = `<div class="alert alert-error">${data.error}</div>`;
      btn.disabled = false;
      btn.textContent = mode === "login" ? "Login" : "Create Account";
      return;
    }

    state.token = data.token;
    state.user = data.user;
    localStorage.setItem("fmtoken", data.token);
    navigate("home");
  });

  return wrap;
}

// ─── Home ─────────────────────────────────────────────────────────────────────
async function renderHome(page) {
  page.innerHTML = `
    <div class="page-header">
      <div>
        <div class="page-title">Markets</div>
        <div class="page-subtitle">Predict the future. Win play money.</div>
      </div>
      <button class="btn btn-primary" id="new-market-btn">+ New Market</button>
    </div>
    <div class="filters">
      <button class="filter-btn ${state.filter === "open" ? "active" : ""}" data-f="open">🟢 Open</button>
      <button class="filter-btn ${state.filter === "closed" ? "active" : ""}" data-f="closed">⏳ Pending</button>
      <button class="filter-btn ${state.filter === "resolved" ? "active" : ""}" data-f="resolved">✅ Resolved</button>
      <button class="filter-btn ${state.filter === "all" ? "active" : ""}" data-f="all">All</button>
    </div>
    <div id="markets-grid" class="markets-grid">
      <div style="grid-column:1/-1;text-align:center;padding:40px;color:var(--muted)">
        <div class="spinner"></div>
      </div>
    </div>
  `;

  page.querySelector("#new-market-btn").addEventListener("click", () => navigate("create"));

  page.querySelectorAll(".filter-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.filter = btn.dataset.f;
      page.querySelectorAll(".filter-btn").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      loadMarkets(page.querySelector("#markets-grid"));
    });
  });

  loadMarkets(page.querySelector("#markets-grid"));
}

async function loadMarkets(grid) {
  const markets = await api.get("/api/markets");
  if (markets.error) { grid.innerHTML = `<div class="alert alert-error">${markets.error}</div>`; return; }

  const filtered = markets.filter((m) => {
    const s = marketStatus(m);
    if (state.filter === "open") return s === "open";
    if (state.filter === "closed") return s === "closed";
    if (state.filter === "resolved") return s === "yes" || s === "no";
    return true;
  });

  if (!filtered.length) {
    grid.innerHTML = `
      <div style="grid-column:1/-1">
        <div class="empty">
          <div class="empty-icon">🔮</div>
          <h3>No markets here</h3>
          <p>Be the first to create a prediction!</p>
        </div>
      </div>`;
    return;
  }

  grid.innerHTML = "";
  for (const m of filtered) {
    grid.appendChild(marketCard(m));
  }
}

function marketCard(m) {
  const prob = fmtProb(m.yes_pool, m.no_pool);
  const volume = m.yes_pool + m.no_pool;
  const s = marketStatus(m);

  const card = el("div", { class: "market-card", onclick() { navigate("market", m.id); } });
  card.innerHTML = `
    ${statusLabel(m)}
    <div class="market-question">${escHtml(m.question)}</div>
    <div>
      <div class="prob-row">
        <span class="prob-yes">${prob}% YES</span>
        <span class="prob-no">${100 - prob}% NO</span>
      </div>
      <div class="prob-bar mt-8">
        <div class="prob-bar-fill" style="width:${prob}%"></div>
      </div>
    </div>
    <div class="market-meta">
      <span>💰 ${fmt$(volume)} volume</span>
      <span>⏱ ${s === "open" ? fmtRelative(m.close_time) : fmtDate(m.close_time)}</span>
    </div>
    <div class="market-meta">
      <span>👤 ${escHtml(m.creator_name)}</span>
    </div>
  `;
  return card;
}

// ─── Market Detail ────────────────────────────────────────────────────────────
async function renderMarket(page) {
  page.innerHTML = `
    <button class="back-btn" id="back-btn">← Back to Markets</button>
    <div style="text-align:center;padding:40px;color:var(--muted)"><div class="spinner"></div></div>
  `;
  page.querySelector("#back-btn").addEventListener("click", () => navigate("home"));

  const data = await api.get(`/api/markets/${state.marketId}`);
  if (data.error) {
    page.innerHTML += `<div class="alert alert-error">${data.error}</div>`;
    return;
  }

  const { market: m, bets } = data;
  const prob = fmtProb(m.yes_pool, m.no_pool);
  const volume = m.yes_pool + m.no_pool;
  const s = marketStatus(m);
  const isMine = m.creator_id === state.user.id;
  const canBet = s === "open";

  // My bet on this market
  const myBet = bets.find(b => b.user_id === state.user.id);

  page.innerHTML = `<button class="back-btn" id="back-btn">← Back to Markets</button>`;
  page.querySelector("#back-btn").addEventListener("click", () => navigate("home"));

  const layout = el("div", { class: "market-detail" });
  page.appendChild(layout);

  // ─ Left column
  const main = el("div", { class: "detail-main" });
  layout.appendChild(main);

  // Info card
  const infoCard = el("div", { class: "detail-card" });
  infoCard.innerHTML = `
    <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
      ${statusLabel(m)}
      <span class="text-muted" style="font-size:13px;">by ${escHtml(m.creator_name)}</span>
    </div>
    <div class="detail-question">${escHtml(m.question)}</div>
    ${m.description ? `<div class="detail-desc">${escHtml(m.description)}</div>` : ""}
    <div class="big-prob">
      <span class="big-prob-yes">${prob}%</span>
      <span class="prob-divider">·</span>
      <span class="big-prob-no">${100 - prob}%</span>
      <span class="text-muted" style="font-size:14px;">YES / NO</span>
    </div>
    <div class="prob-bar" style="height:10px;">
      <div class="prob-bar-fill" style="width:${prob}%"></div>
    </div>
    <div class="detail-stats">
      <div class="stat-box">
        <div class="stat-label">Volume</div>
        <div class="stat-val">${fmt$(volume)}</div>
      </div>
      <div class="stat-box">
        <div class="stat-label">YES Pool</div>
        <div class="stat-val text-yes">${fmt$(m.yes_pool)}</div>
      </div>
      <div class="stat-box">
        <div class="stat-label">NO Pool</div>
        <div class="stat-val text-no">${fmt$(m.no_pool)}</div>
      </div>
    </div>
    <div class="market-meta" style="margin-top:4px;">
      <span>⏱ Closes ${fmtDate(m.close_time)}</span>
      ${m.resolved_at ? `<span>✅ Resolved ${fmtDate(m.resolved_at)}</span>` : ""}
    </div>
  `;
  main.appendChild(infoCard);

  // Bet history card
  const histCard = el("div", { class: "detail-card" });
  const section = el("div", { class: "section-header" });
  section.innerHTML = `<span class="section-title">Bets (${bets.length})</span>`;
  histCard.appendChild(section);

  if (!bets.length) {
    histCard.innerHTML += `<div class="empty" style="padding:24px"><div class="empty-icon">🎲</div><p>No bets yet. Be the first!</p></div>`;
  } else {
    const tableWrap = el("div", { style: "overflow-x:auto" });
    const table = el("table", { class: "bets-table" });
    table.innerHTML = `
      <thead>
        <tr>
          <th>User</th>
          <th>Position</th>
          <th>Amount</th>
          <th>Payout</th>
          <th>Time</th>
        </tr>
      </thead>
    `;
    const tbody = el("tbody");
    for (const b of bets) {
      const payoutHtml = b.payout != null
        ? b.payout > 0
          ? `<span class="pill pill-win">+${fmt$(b.payout)}</span>`
          : `<span class="pill pill-loss">Lost</span>`
        : `<span class="pill pill-pending">Pending</span>`;
      const tr = el("tr");
      tr.innerHTML = `
        <td><strong>${escHtml(b.username)}</strong>${b.user_id === state.user.id ? " <span style='color:var(--accent);font-size:11px;'>(you)</span>" : ""}</td>
        <td><span class="pill pill-${b.position.toLowerCase()}">${b.position}</span></td>
        <td>${fmt$(b.amount)}</td>
        <td>${payoutHtml}</td>
        <td class="text-muted">${fmtRelative(b.created_at)}</td>
      `;
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);
    tableWrap.appendChild(table);
    histCard.appendChild(tableWrap);
  }
  main.appendChild(histCard);

  // ─ Right column (bet panel)
  const panel = el("div", { class: "bet-panel" });
  layout.appendChild(panel);

  if (m.resolution) {
    // Resolved
    const won = m.resolution === "YES" ? "YES" : "NO";
    panel.innerHTML = `
      <h3>Market Resolved</h3>
      <div class="alert ${m.resolution === "YES" ? "alert-success" : "alert-error"}">
        Resolved <strong>${m.resolution}</strong>
      </div>
      ${myBet ? `
        <div class="payout-preview" style="margin-top:8px;">
          <div class="payout-row">
            <span class="payout-label">Your bet</span>
            <span class="payout-val">${fmt$(myBet.amount)} on ${myBet.position}</span>
          </div>
          ${myBet.payout != null ? `
            <div class="payout-row">
              <span class="payout-label">Your payout</span>
              <span class="payout-val ${myBet.payout > 0 ? "text-yes" : "text-no"}">${myBet.payout > 0 ? fmt$(myBet.payout) : "Lost"}</span>
            </div>
            <div class="payout-row">
              <span class="payout-label">Net</span>
              <span class="payout-profit ${myBet.payout - myBet.amount >= 0 ? "text-yes" : "text-no"}">
                ${myBet.payout - myBet.amount >= 0 ? "+" : ""}${fmt$(myBet.payout - myBet.amount)}
              </span>
            </div>
          ` : ""}
        </div>
      ` : ""}
    `;
  } else if (!canBet) {
    // Closed, pending resolution
    panel.innerHTML = `
      <h3>Betting Closed</h3>
      <div class="alert alert-warn">
        This market is closed and waiting for the creator to resolve it.
      </div>
    `;
    if (isMine) {
      const resolveSection = el("div", { class: "resolve-section" });
      resolveSection.innerHTML = `<h4>Resolve as Creator</h4>`;
      const btns = el("div", { class: "resolve-btns" });
      const yesBtn = el("button", { class: "btn btn-yes", onclick: () => resolveMarket("YES") }, "✅ Resolve YES");
      const noBtn  = el("button", { class: "btn btn-no",  onclick: () => resolveMarket("NO")  }, "❌ Resolve NO");
      btns.appendChild(yesBtn);
      btns.appendChild(noBtn);
      resolveSection.appendChild(btns);
      panel.appendChild(resolveSection);
    }
  } else {
    // Open — betting form
    let position = "YES";
    let betAmt = "";

    panel.innerHTML = `<h3>Place a Bet</h3>`;

    const posRow = el("div", { class: "position-toggle" });
    const yesBtn = el("div", { class: "pos-btn yes active", onclick() { position = "YES"; yesBtn.classList.add("active"); noBtn.classList.remove("active"); updatePreview(); } }, "YES");
    const noBtn  = el("div", { class: "pos-btn no",        onclick() { position = "NO";  noBtn.classList.add("active");  yesBtn.classList.remove("active"); updatePreview(); } }, "NO");
    posRow.appendChild(yesBtn);
    posRow.appendChild(noBtn);
    panel.appendChild(posRow);

    const quickAmts = el("div", { class: "quick-amounts" });
    for (const amt of [1, 5, 10, 25, 50]) {
      const btn = el("button", { class: "quick-amt", onclick() {
        betAmt = String(amt);
        amtInput.value = amt;
        updatePreview();
      }}, `$${amt}`);
      quickAmts.appendChild(btn);
    }
    // MAX button
    const maxBtn = el("button", { class: "quick-amt", onclick() {
      betAmt = String(Math.floor(state.user.balance * 100) / 100);
      amtInput.value = betAmt;
      updatePreview();
    }}, "MAX");
    quickAmts.appendChild(maxBtn);
    panel.appendChild(quickAmts);

    const amtGroup = el("div", { class: "form-group" });
    amtGroup.innerHTML = `<label>Amount ($)</label>`;
    const amtInput = el("input", {
      type: "number", min: "0.01", step: "0.01",
      placeholder: `Balance: ${fmt$(state.user.balance)}`,
    });
    amtInput.addEventListener("input", () => { betAmt = amtInput.value; updatePreview(); });
    amtGroup.appendChild(amtInput);
    panel.appendChild(amtGroup);

    const preview = el("div", { class: "payout-preview" });
    preview.innerHTML = `<div class="text-muted" style="font-size:13px;text-align:center;">Enter an amount to see potential payout</div>`;
    panel.appendChild(preview);

    const errEl = el("div");
    panel.appendChild(errEl);

    const submitBtn = el("button", { class: "btn btn-yes btn-full", async onclick() {
      const amount = parseFloat(betAmt);
      if (!amount || amount < 0.01) { errEl.innerHTML = `<div class="alert alert-error">Enter a valid amount</div>`; return; }
      submitBtn.disabled = true;
      submitBtn.textContent = "Placing bet…";
      const res = await api.post(`/api/markets/${state.marketId}/bet`, { position, amount });
      if (res.error) {
        errEl.innerHTML = `<div class="alert alert-error">${res.error}</div>`;
        submitBtn.disabled = false;
        submitBtn.textContent = "Place Bet";
        return;
      }
      state.user.balance = res.newBalance;
      toast(`Bet placed! ${fmt$(amount)} on ${position}`, "success");
      navigate("market", state.marketId);
    }}, "Place Bet");
    panel.appendChild(submitBtn);

    function updatePreview() {
      submitBtn.className = `btn ${position === "YES" ? "btn-yes" : "btn-no"} btn-full`;
      submitBtn.textContent = `Bet ${position}${betAmt ? ` — ${fmt$(betAmt)}` : ""}`;

      const amount = parseFloat(betAmt);
      if (!amount || amount <= 0) {
        preview.innerHTML = `<div class="text-muted" style="font-size:13px;text-align:center;">Enter an amount to see potential payout</div>`;
        return;
      }
      const { payout, profit } = calcPayout(amount, position, m.yes_pool, m.no_pool);
      const newProb = position === "YES"
        ? fmtProb(m.yes_pool + amount, m.no_pool)
        : fmtProb(m.yes_pool, m.no_pool + amount);
      preview.innerHTML = `
        <div class="payout-row">
          <span class="payout-label">Your bet</span>
          <span class="payout-val">${fmt$(amount)} on ${position}</span>
        </div>
        <div class="payout-row">
          <span class="payout-label">If ${position} wins</span>
          <span class="payout-val">${fmt$(payout)}</span>
        </div>
        <div class="payout-row">
          <span class="payout-label">Profit</span>
          <span class="payout-profit">+${fmt$(profit)}</span>
        </div>
        <div class="payout-row" style="margin-top:6px;padding-top:6px;border-top:1px solid var(--border)">
          <span class="payout-label">New probability</span>
          <span class="payout-val">${newProb}% YES</span>
        </div>
      `;
    }

    // Resolve for creator even if market is still open
    if (isMine) {
      const resolveSection = el("div", { class: "resolve-section" });
      resolveSection.innerHTML = `<h4>Resolve as Creator</h4>`;
      const btns = el("div", { class: "resolve-btns" });
      const rYes = el("button", { class: "btn btn-yes", style:"font-size:13px;", onclick: () => resolveMarket("YES") }, "✅ Resolve YES");
      const rNo  = el("button", { class: "btn btn-no",  style:"font-size:13px;", onclick: () => resolveMarket("NO")  }, "❌ Resolve NO");
      btns.appendChild(rYes);
      btns.appendChild(rNo);
      resolveSection.appendChild(btns);
      panel.appendChild(resolveSection);
    }
  }

  async function resolveMarket(resolution) {
    if (!confirm(`Resolve "${m.question}" as ${resolution}? This cannot be undone.`)) return;
    const res = await api.post(`/api/markets/${state.marketId}/resolve`, { resolution });
    if (res.error) { toast(res.error, "error"); return; }
    toast(`Market resolved as ${resolution}!`, "success");
    // refresh user balance
    const me = await api.get("/api/me");
    state.user = me;
    navigate("market", state.marketId);
  }
}

// ─── Create Market ────────────────────────────────────────────────────────────
function renderCreate(page) {
  // Default close time: 7 days from now
  const def = new Date(Date.now() + 7 * 86400000);
  const defStr = new Date(def.getTime() - def.getTimezoneOffset() * 60000)
    .toISOString().slice(0, 16);

  page.innerHTML = `
    <div class="page-header">
      <div>
        <div class="page-title">Create a Market</div>
        <div class="page-subtitle">Ask a question. Let the family bet on it.</div>
      </div>
    </div>
    <div class="create-form">
      <div class="detail-card">
        <div id="create-error"></div>
        <div class="form-group">
          <label>Question</label>
          <input type="text" id="q-question" placeholder="Will X happen by Y date?" maxlength="200" />
        </div>
        <div class="form-group">
          <label>Description <span class="text-muted">(optional)</span></label>
          <textarea id="q-desc" placeholder="Add context, rules, or how you'll resolve this market…"></textarea>
        </div>
        <div class="form-group">
          <label>Betting closes at</label>
          <input type="datetime-local" id="q-close" value="${defStr}" />
        </div>
        <div style="display:flex;gap:10px;">
          <button class="btn btn-ghost" onclick="navigate('home')">Cancel</button>
          <button class="btn btn-primary" id="create-btn" style="flex:1;">Create Market</button>
        </div>
        <p class="text-muted" style="font-size:12px;">
          You can resolve this market anytime — even before the close date.
        </p>
      </div>
    </div>
  `;

  page.querySelector("#create-btn").addEventListener("click", async () => {
    const question = page.querySelector("#q-question").value.trim();
    const description = page.querySelector("#q-desc").value.trim();
    const closeTime = page.querySelector("#q-close").value;
    const errEl = page.querySelector("#create-error");
    const btn = page.querySelector("#create-btn");

    if (!question) { errEl.innerHTML = `<div class="alert alert-error">Question is required</div>`; return; }
    if (!closeTime) { errEl.innerHTML = `<div class="alert alert-error">Close time is required</div>`; return; }

    btn.disabled = true;
    btn.textContent = "Creating…";

    const data = await api.post("/api/markets", { question, description, closeTime: new Date(closeTime).toISOString() });
    if (data.error) {
      errEl.innerHTML = `<div class="alert alert-error">${data.error}</div>`;
      btn.disabled = false;
      btn.textContent = "Create Market";
      return;
    }
    toast("Market created!", "success");
    navigate("market", data.id);
  });
}

// ─── My Bets ──────────────────────────────────────────────────────────────────
async function renderMyBets(page) {
  page.innerHTML = `
    <div class="page-header">
      <div>
        <div class="page-title">My Bets</div>
        <div class="page-subtitle">All your predictions in one place</div>
      </div>
    </div>
    <div style="text-align:center;padding:40px;color:var(--muted)"><div class="spinner"></div></div>
  `;

  const bets = await api.get("/api/my-bets");
  if (bets.error) { page.innerHTML += `<div class="alert alert-error">${bets.error}</div>`; return; }

  const container = el("div", { style: "max-width:700px" });

  if (!bets.length) {
    container.innerHTML = `
      <div class="empty">
        <div class="empty-icon">🎲</div>
        <h3>No bets yet</h3>
        <p>Head to the markets and place your first prediction!</p>
      </div>
    `;
    page.innerHTML = page.innerHTML.replace(/<div style.*spinner.*<\/div>/, "");
    page.appendChild(container);
    return;
  }

  // Stats
  const settled = bets.filter(b => b.payout != null);
  const won = settled.filter(b => b.payout > 0);
  const totalWagered = bets.reduce((s, b) => s + b.amount, 0);
  const totalPayout  = settled.reduce((s, b) => s + (b.payout || 0), 0);

  const statsHtml = `
    <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin-bottom:24px;">
      <div class="stat-box"><div class="stat-label">Total Bets</div><div class="stat-val">${bets.length}</div></div>
      <div class="stat-box"><div class="stat-label">Won</div><div class="stat-val text-yes">${won.length}</div></div>
      <div class="stat-box"><div class="stat-label">Wagered</div><div class="stat-val">${fmt$(totalWagered)}</div></div>
      <div class="stat-box"><div class="stat-label">Net</div>
        <div class="stat-val ${totalPayout - totalWagered >= 0 ? "text-yes" : "text-no"}">
          ${totalPayout - totalWagered >= 0 ? "+" : ""}${fmt$(totalPayout - totalWagered)}
        </div>
      </div>
    </div>
  `;

  const listEl = el("div", { class: "bets-list" });
  for (const b of bets) {
    const payoutEl = b.payout != null
      ? b.payout > 0
        ? `<div class="bet-payout text-yes">+${fmt$(b.payout)} payout</div>`
        : `<div class="bet-payout text-no">Lost</div>`
      : `<div class="bet-payout text-muted">Pending</div>`;

    const item = el("div", {
      class: "bet-item",
      onclick() { navigate("market", b.market_id); },
    });
    item.innerHTML = `
      <span class="pill pill-${b.position.toLowerCase()}">${b.position}</span>
      <div style="flex:1;">
        <div class="bet-item-question">${escHtml(b.question)}</div>
        <div class="bet-item-meta">${fmtRelative(b.created_at)}</div>
      </div>
      <div class="bet-item-right">
        <div class="bet-amount">${fmt$(b.amount)}</div>
        ${payoutEl}
      </div>
      ${b.resolution
        ? `<span class="market-status ${b.resolution === "YES" ? "status-yes" : "status-no"}">${b.resolution}</span>`
        : ""}
    `;
    listEl.appendChild(item);
  }

  const full = document.createElement("div");
  full.innerHTML = statsHtml;
  full.appendChild(listEl);
  page.innerHTML = `
    <div class="page-header">
      <div>
        <div class="page-title">My Bets</div>
        <div class="page-subtitle">All your predictions in one place</div>
      </div>
    </div>
  `;
  page.appendChild(full);
}

// ─── Leaderboard ──────────────────────────────────────────────────────────────
async function renderLeaderboard(page) {
  page.innerHTML = `
    <div class="page-header">
      <div>
        <div class="page-title">Leaderboard</div>
        <div class="page-subtitle">Who's the best predictor in the family?</div>
      </div>
    </div>
    <div style="text-align:center;padding:40px;color:var(--muted)"><div class="spinner"></div></div>
  `;

  const users = await api.get("/api/leaderboard");
  if (!Array.isArray(users)) return;

  const rankEmoji = ["🥇", "🥈", "🥉"];
  const rankClass = ["gold", "silver", "bronze"];

  const list = el("div", { class: "leaderboard" });
  users.forEach((u, i) => {
    const profit = u.balance - 100;
    const row = el("div", {
      class: `lb-row${u.id === state.user.id ? " me" : ""}`,
    });
    row.innerHTML = `
      <div class="lb-rank ${rankClass[i] || ""}">${rankEmoji[i] || (i + 1)}</div>
      <div class="lb-avatar">${u.username[0].toUpperCase()}</div>
      <div style="flex:1;">
        <div class="lb-name">${escHtml(u.username)} ${u.id === state.user.id ? "<span style='color:var(--accent);font-size:12px;'>(you)</span>" : ""}</div>
        <div class="lb-stats">${u.total_bets} bets · ${u.won_bets || 0} wins · ${u.lost_bets || 0} losses</div>
      </div>
      <div class="lb-profit ${profit >= 0 ? "profit-up" : "profit-down"}">
        ${profit >= 0 ? "+" : ""}${fmt$(profit)}
      </div>
      <div class="lb-balance ${u.balance >= 100 ? "up" : "down"}">${fmt$(u.balance)}</div>
    `;
    list.appendChild(row);
  });

  page.innerHTML = `
    <div class="page-header">
      <div>
        <div class="page-title">Leaderboard</div>
        <div class="page-subtitle">Who's the best predictor in the family?</div>
      </div>
    </div>
  `;
  page.appendChild(list);
}

// ─── Navigation ───────────────────────────────────────────────────────────────
function navigate(view, id) {
  state.view = view;
  if (id != null) state.marketId = id;
  window.scrollTo(0, 0);
  render();
}

// ─── Utils ────────────────────────────────────────────────────────────────────
function escHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// ─── Boot ─────────────────────────────────────────────────────────────────────
(async function boot() {
  if (state.token) {
    const me = await api.get("/api/me");
    if (!me.error) {
      state.user = me;
    } else {
      state.token = null;
      localStorage.removeItem("fmtoken");
    }
  }
  render();
})();
