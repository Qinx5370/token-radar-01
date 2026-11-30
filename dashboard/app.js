// Token Launch Radar — dashboard.
//
// Reads window.RADAR_DATA (written by main.ts as data.js), renders the
// ranked board, the Top-10 spotlight, filters, a per-protocol detail
// drawer with a model recompute check, and a model sandbox that re-ranks
// the table live. No network: every value comes from the local data file.

(function () {
  "use strict";
  var DATA = window.RADAR_DATA || { rows: [], as_of: "", count: 0 };
  var rows = DATA.rows || [];

  var state = {
    search: "",
    category: "",
    chain: "",
    watchlistOnly: false,
    sortKey: "rank",
    sortDir: 1,
    sandbox: null, // { base, growth, breadth } or null for the board's model
  };

  function money(n) {
    if (n === null || n === undefined) return "—";
    return "$" + Math.round(n).toLocaleString("en-US");
  }
  function pct(g) {
    if (g === null || g === undefined) return "—";
    return (g > 0 ? "+" : "") + g.toFixed(2) + "%";
  }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  // The same model as lib/model.ts, re-implemented here so the drawer can
  // recompute a row's implied value from its own figures and check it.
  function recompute(row, params) {
    var base = params.base === undefined ? 0.25 : params.base;
    var gw = params.growth === undefined ? 0.45 : params.growth;
    var bw = params.breadth === undefined ? 0.03 : params.breadth;
    var g = row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d;
    var sign = g > 0 ? 1 : g < 0 ? -1 : 0;
    var gm = 1 + gw * sign * Math.log(1 + Math.abs(g) / 50);
    gm = Math.max(0.2, Math.min(6.0, gm));
    var mm = 0.6 + (Math.min(row.age_days || 0, 1095) / 1095) * 0.4;
    var chains = row.chains ? row.chains.length : 1;
    var bm = 1 + bw * Math.min(Math.max(0, chains - 1), 10);
    return {
      implied: Math.round(row.tvl_usd * base * gm * mm * bm),
      base: Math.round(row.tvl_usd * base),
      growthMult: gm,
      maturityMult: mm,
      breadthMult: bm,
    };
  }

  function sandboxParams() {
    if (!state.sandbox) return { base: 0.25, growth: 0.45, breadth: 0.03 };
    return state.sandbox;
  }

  function displayedRows() {
    var list = rows.map(function (row) {
      var calc = recompute(row, sandboxParams());
      return { row: row, implied: calc.implied };
    });
    if (state.sandbox) {
      list.sort(function (a, b) {
        return b.implied - a.implied || a.row.slug.localeCompare(b.row.slug);
      });
      list.forEach(function (item, i) { item.displayRank = i + 1; });
    } else {
      list.forEach(function (item) { item.displayRank = item.row.rank; });
    }
    return list.filter(function (item) {
      var row = item.row;
      if (state.watchlistOnly && !row.watchlist) return false;
      if (state.category && row.category !== state.category) return false;
      if (state.chain && !(row.chains || []).includes(state.chain)) return false;
      if (state.search) {
        var q = state.search.toLowerCase();
        if (row.name.toLowerCase().indexOf(q) < 0 && row.slug.toLowerCase().indexOf(q) < 0) return false;
      }
      return true;
    });
  }

  function sortList(list) {
    var key = state.sortKey;
    var dir = state.sortDir;
    list.sort(function (a, b) {
      var av = key === "implied_value_usd" ? a.implied : a.row[key];
      var bv = key === "implied_value_usd" ? b.implied : b.row[key];
      if (key === "rank") { av = a.displayRank; bv = b.displayRank; }
      if (av === null || av === undefined) return 1;
      if (bv === null || bv === undefined) return -1;
      if (Array.isArray(av)) av = av.join(", ");
      if (Array.isArray(bv)) bv = bv.join(", ");
      if (typeof av === "string") return dir * av.localeCompare(bv);
      return dir * (av - bv);
    });
    return list;
  }

  function renderMeta() {
    var el = document.getElementById("meta");
    var watch = rows.filter(function (r) { return r.watchlist; }).length;
    el.textContent = "Snapshot " + (DATA.as_of || "") + " · " + rows.length +
      " pre-token protocols · " + watch + " on the watchlist";
    document.getElementById("count").textContent = "";
    var live = document.getElementById("liveTokenNote");
    live.textContent = "Protocols whose snapshot record already carries a token are not on this board — " +
      rows.length + " pre-token protocols are ranked here, and the rest of the snapshot's 758 protocols " +
      "either record a token or are a wrapped, staked or bridged product of one that trades. They are set aside, not judged.";
  }

  function renderSpotlight() {
    var box = document.getElementById("spotlightCards");
    var top = rows.slice(0, 10);
    box.innerHTML = top.map(function (row) {
      return '<div class="card" data-slug="' + esc(row.slug) + '">' +
        '<div class="rank">#' + row.rank + (row.watchlist ? ' · watchlist' : '') + '</div>' +
        '<div class="name">' + esc(row.name) + '</div>' +
        '<div class="value">' + money(row.implied_value_usd) + '</div>' +
        '<div class="tvl">TVL ' + money(row.tvl_usd) + ' · ' + pct(row.change_7d) + ' in 7d</div>' +
        '</div>';
    }).join("");
    box.querySelectorAll(".card").forEach(function (card) {
      card.addEventListener("click", function () { openDetail(card.getAttribute("data-slug")); });
    });
  }

  function renderTable() {
    var list = sortList(displayedRows());
    var body = document.getElementById("rows");
    document.getElementById("count").textContent = list.length + " of " + rows.length + " shown";
    body.innerHTML = list.map(function (item) {
      var row = item.row;
      return '<tr data-slug="' + esc(row.slug) + '">' +
        '<td>' + item.displayRank + '</td>' +
        '<td>' + esc(row.name) + (row.watchlist ? '<span class="badge">watchlist</span>' : '') + '</td>' +
        '<td>' + esc(row.category || "—") + '</td>' +
        '<td>' + esc((row.chains || []).join(", ")) + '</td>' +
        '<td class="num">' + money(row.tvl_usd) + '</td>' +
        '<td class="num">' + pct(row.change_7d) + '</td>' +
        '<td class="num">' + (row.age_days || 0) + '</td>' +
        '<td class="num">' + money(item.implied) + '</td>' +
        '</tr>';
    }).join("");
    body.querySelectorAll("tr").forEach(function (tr) {
      tr.addEventListener("click", function () { openDetail(tr.getAttribute("data-slug")); });
    });
  }

  function openDetail(slug) {
    var row = rows.find(function (r) { return r.slug === slug; });
    if (!row) return;
    var calc = recompute(row, sandboxParams());
    var match = calc.implied === row.implied_value_usd;
    var m = row.model || {};
    var detail = document.getElementById("detail");
    detail.innerHTML =
      '<h2>' + esc(row.name) + '</h2>' +
      '<p>Rank #' + row.rank + ' · ' + esc(row.category || "No category") + ' · ' +
      esc((row.chains || []).join(", ")) + (row.watchlist ? ' · on the watchlist' : '') + '</p>' +
      '<dl class="kv">' +
      '<dt>Implied value</dt><dd>' + money(row.implied_value_usd) + '</dd>' +
      '<dt>TVL</dt><dd>' + money(row.tvl_usd) + '</dd>' +
      '<dt>7-day change</dt><dd>' + pct(row.change_7d) + '</dd>' +
      '<dt>Age</dt><dd>' + (row.age_days || 0) + ' days</dd>' +
      '<dt>Chains</dt><dd>' + (row.chains ? row.chains.length : 0) + '</dd>' +
      '</dl>' +
      '<h3>Model breakdown</h3>' +
      '<dl class="kv">' +
      '<dt>Base (TVL × 0.25)</dt><dd>' + money(m.base_value_usd) + '</dd>' +
      '<dt>Growth multiplier</dt><dd>' + (m.growth_mult === undefined ? "—" : m.growth_mult.toFixed(3)) + '</dd>' +
      '<dt>Maturity multiplier</dt><dd>' + (m.maturity_mult === undefined ? "—" : m.maturity_mult.toFixed(3)) + '</dd>' +
      '<dt>Breadth multiplier</dt><dd>' + (m.breadth_mult === undefined ? "—" : m.breadth_mult.toFixed(3)) + '</dd>' +
      '</dl>' +
      '<p>Recompute check: the dashboard re-runs the model from this row&rsquo;s own figures and gets ' +
      money(calc.implied) + ' — <span class="' + (match ? "match" : "mismatch") + '">' +
      (match ? "matches the board" : "does not match the board") + '</span>.</p>' +
      '<p class="risk">' + esc(row.risk || "") + '</p>' +
      '<h3>How to farm it</h3><ol>' +
      (row.farm_steps || []).map(function (s) { return "<li>" + esc(s) + "</li>"; }).join("") +
      '</ol>' +
      '<p class="note">This protocol records no token. That is what its snapshot record says — it is not proof it has none, and the implied value is this radar&rsquo;s own claim.</p>';
    document.getElementById("drawer").hidden = false;
  }

  function fillFilters() {
    var cats = [];
    var chains = [];
    rows.forEach(function (row) {
      if (row.category && cats.indexOf(row.category) < 0) cats.push(row.category);
      (row.chains || []).forEach(function (c) { if (chains.indexOf(c) < 0) chains.push(c); });
    });
    cats.sort();
    chains.sort();
    var catSel = document.getElementById("categoryFilter");
    cats.forEach(function (c) {
      var opt = document.createElement("option");
      opt.value = c; opt.textContent = c; catSel.appendChild(opt);
    });
    var chainSel = document.getElementById("chainFilter");
    chains.forEach(function (c) {
      var opt = document.createElement("option");
      opt.value = c; opt.textContent = c; chainSel.appendChild(opt);
    });
  }

  function bind() {
    document.getElementById("search").addEventListener("input", function (e) {
      state.search = e.target.value; renderTable();
    });
    document.getElementById("categoryFilter").addEventListener("change", function (e) {
      state.category = e.target.value; renderTable();
    });
    document.getElementById("chainFilter").addEventListener("change", function (e) {
      state.chain = e.target.value; renderTable();
    });
    document.getElementById("watchlistOnly").addEventListener("change", function (e) {
      state.watchlistOnly = e.target.checked; renderTable();
    });
    document.getElementById("closeDrawer").addEventListener("click", function () {
      document.getElementById("drawer").hidden = true;
    });
    document.querySelectorAll("#board th[data-sort]").forEach(function (th) {
      th.addEventListener("click", function () {
        var key = th.getAttribute("data-sort");
        if (state.sortKey === key) state.sortDir = -state.sortDir;
        else { state.sortKey = key; state.sortDir = 1; }
        renderTable();
      });
    });
    var base = document.getElementById("baseSlider");
    var growth = document.getElementById("growthSlider");
    var breadth = document.getElementById("breadthSlider");
    function sandboxChanged() {
      state.sandbox = {
        base: parseFloat(base.value),
        growth: parseFloat(growth.value),
        breadth: parseFloat(breadth.value),
      };
      document.getElementById("baseVal").textContent = base.value;
      document.getElementById("growthVal").textContent = growth.value;
      document.getElementById("breadthVal").textContent = breadth.value;
      document.getElementById("sandboxNote").textContent =
        "Sandbox on — re-ranked with base " + base.value + ", growth weight " + growth.value +
        ", breadth weight " + breadth.value + ". The board's own model is unchanged.";
      renderTable();
    }
    [base, growth, breadth].forEach(function (el) {
      el.addEventListener("input", sandboxChanged);
    });
    document.getElementById("resetModel").addEventListener("click", function () {
      state.sandbox = null;
      base.value = "0.25"; growth.value = "0.45"; breadth.value = "0.03";
      document.getElementById("baseVal").textContent = "0.25";
      document.getElementById("growthVal").textContent = "0.45";
      document.getElementById("breadthVal").textContent = "0.03";
      document.getElementById("sandboxNote").textContent = "Sandbox off — showing the board as scored.";
      renderTable();
    });
  }

  fillFilters();
  renderMeta();
  renderSpotlight();
  renderTable();
  bind();
  // Deep links, used by the screenshot captures: ?detail=<slug>,
  // ?category=<name>, ?chain=<name>, ?watchlist=1, ?search=<text>.
  var params = new URLSearchParams(window.location.search);
  if (params.get("category")) {
    state.category = params.get("category");
    document.getElementById("categoryFilter").value = state.category;
  }
  if (params.get("chain")) {
    state.chain = params.get("chain");
    document.getElementById("chainFilter").value = state.chain;
  }
  if (params.get("watchlist")) {
    state.watchlistOnly = true;
    document.getElementById("watchlistOnly").checked = true;
  }
  if (params.get("search")) {
    state.search = params.get("search");
    document.getElementById("search").value = state.search;
  }
  if (params.get("category") || params.get("chain") || params.get("watchlist") || params.get("search")) {
    renderTable();
  }
  if (params.get("detail")) openDetail(params.get("detail"));
})();
