/* Baki — COD Reconciliation Dashboard (vanilla JS, no dependencies) */
(function () {
  "use strict";

  var DATA = window.BAKI_DATA;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  if (!DATA) {
    document.body.innerHTML = '<div style="padding:40px;font-family:sans-serif"><h1>Demo data missing</h1><p>Run <code>python engine/build_demo.py</code> to generate public/demo/data.js.</p></div>';
    return;
  }

  // ---------------------------------------------------------------- helpers
  var ESC_MAP = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return ESC_MAP[c]; }); }
  function rs(n) { return "Rs " + Math.round(Number(n) || 0).toLocaleString("en-IN"); }
  function num(n) { return Math.round(Number(n) || 0).toLocaleString("en-IN"); }
  function signed(n) {
    n = Math.round(Number(n) || 0);
    if (n === 0) return "—";
    return (n > 0 ? "+ " : "\u2212 ") + "Rs " + Math.abs(n).toLocaleString("en-IN");
  }
  function pct(x, d) { return ((Number(x) || 0) * 100).toFixed(d == null ? 1 : d) + "%"; }
  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function fmtDate(iso) {
    if (!iso) return "—";
    var p = String(iso).split("-");
    if (p.length !== 3) return iso;
    return Number(p[2]) + " " + MONTHS[Number(p[1]) - 1] + " " + p[0];
  }
  function monthRange(startIso, endIso) {
    var a = String(startIso).split("-"), b = String(endIso).split("-");
    var sa = MONTHS[Number(a[1]) - 1] + " " + a[0];
    var sb = MONTHS[Number(b[1]) - 1] + " " + b[0];
    if (a[0] === b[0]) return MONTHS[Number(a[1]) - 1] + "\u2013" + MONTHS[Number(b[1]) - 1] + " " + a[0];
    return sa + "\u2013" + sb;
  }
  function rateTxt(r) { return (r * 100).toFixed(1).replace(/\.0$/, "") + "%"; }

  // On the static HL Enterprises mirror, API calls go cross-origin to the Baki subdomain.
  var host = location.hostname;
  var API_BASE = (/(^|\.)hlenterprises\.com\.np$/.test(host) && host !== "baki.hlenterprises.com.np")
    ? "https://baki.hlenterprises.com.np"
    : "";

  // ------------------------------------------------------------- vocabulary
  var REASON_META = {
    matched: { tone: "ok" },
    short_collection: { tone: "warn" },
    fee_overcharge: { tone: "warn" },
    duplicate_charge: { tone: "bad" },
    return_fee_overcharge: { tone: "bad" },
    not_remitted: { tone: "bad" },
    missing_from_statement: { tone: "bad" },
    fee_undercharge: { tone: "info" },
    return_fee_undercharge: { tone: "info" },
    no_return_fee_billed: { tone: "info" },
    unexplained: { tone: "bad" }
  };
  var REASON_LABEL = {
    matched: "Matched",
    short_collection: "Short collection",
    fee_overcharge: "Fee overcharge",
    duplicate_charge: "Duplicate charge",
    return_fee_overcharge: "Return fee overcharge",
    not_remitted: "Held — not remitted",
    missing_from_statement: "Missing from statement",
    fee_undercharge: "Undercharged",
    return_fee_undercharge: "Return fee undercharged",
    no_return_fee_billed: "Return fee not billed",
    unexplained: "Unexplained"
  };
  var REASON_BLURB = {
    short_collection: "Collected less than the COD value.",
    fee_overcharge: "Deduction above the rate card: COD %, delivery fee, or an unlisted fee.",
    duplicate_charge: "Delivery fee charged twice on a re-attempt line.",
    return_fee_overcharge: "Return handling above the contracted fee.",
    not_remitted: "Line on hold; cash not remitted.",
    missing_from_statement: "Delivered consignment absent from all statements.",
    fee_undercharge: "Deducted less than the rate card (informational).",
    return_fee_undercharge: "Return handling below the contracted fee.",
    no_return_fee_billed: "Returned consignment with no return-fee deduction.",
    unexplained: "Difference not mapped to a rule."
  };
  var BATCH_STATUS = {
    matched: { tone: "ok", label: "Matched" },
    shortfall: { tone: "bad", label: "Shortfall" },
    overpaid: { tone: "warn", label: "Overpaid" },
    awaiting_credit: { tone: "warn", label: "Awaiting credit" }
  };
  var KIND_LABEL = {
    systematic_rate_drift: "Rate drift",
    unapproved_fee: "Unapproved fee",
    batch_shortfall: "Bank shortfall",
    credit_awaiting: "Credit overdue",
    aging: "Aging cash",
    short_collection: "Collection gap"
  };
  var REASON_ORDER = [
    "short_collection", "fee_overcharge", "duplicate_charge", "return_fee_overcharge",
    "not_remitted", "missing_from_statement", "fee_undercharge",
    "return_fee_undercharge", "no_return_fee_billed", "unexplained"
  ];

  function toneOf(code) { return (REASON_META[code] || { tone: "info" }).tone; }

  // Courier wordmarks (placeholder marks, not official logos)
  var COURIER_UI = { Pathao: { g: "P", c: "pth" }, NCM: { g: "N", c: "ncm" }, BlueBird: { g: "B", c: "bb" } };
  function courierMark(name, xs) {
    var u = COURIER_UI[name] || { g: String(name || "?").slice(0, 1), c: "x" };
    return '<span class="cm cm-' + u.c + (xs ? " cm-xs" : "") + '"><i aria-hidden="true">' + esc(u.g) + '</i><b>' + esc(name) + '</b></span>';
  }

  // ------------------------------------------------------------------ icons
  function icon(name) {
    var paths = {
      search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.2-3.2"/>',
      close: '<path d="M6 6l12 12M18 6 6 18"/>',
      copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>',
      sparkle: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Z"/><path d="M19 16l.6 1.8 1.8.6-1.8.6L19 21l-.6-1.8-1.8-.6 1.8-.6L19 16Z"/>',
      check: '<path d="M4 12.5l5 5L20 6.5"/>',
      clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
      "arrow-right": '<path d="M4 12h15"/><path d="m13 6 6 6-6 6"/>'
    };
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (paths[name] || "") + "</svg>";
  }

  // --------------------------------------------------------------- derived
  var kpis = DATA.kpis;
  var meta = DATA.meta;
  var batchById = {};
  DATA.batches.forEach(function (b) { batchById[b.batch_id] = b; });
  var counts = {};
  DATA.consignments.forEach(function (r) { counts[r.primary] = (counts[r.primary] || 0) + 1; });
  var flaggedCount = DATA.consignments.filter(function (r) {
    return r.variance < -1 || r.primary === "missing_from_statement" || r.primary === "not_remitted";
  }).length;

  var state = {
    tab: "overview",
    flaggedOnly: true,
    reason: "all",
    courier: "all",
    search: "",
    sort: "variance",
    page: 1,
    pageSize: 20,
    showAllMatched: false,
    briefBullets: null,
    briefLoading: false,
    drafts: {},
    batchDrafts: {},
    currentDrawer: null,
    lastFocus: null
  };

  var toastTimer = null;
  function toast(msg) {
    var el = $("#toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("is-on");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove("is-on"); }, 3000);
  }

  // ================================================================ OVERVIEW
  function insightAction(ins) {
    if (ins.kind === "systematic_rate_drift" || ins.kind === "unapproved_fee") {
      return { tab: "variances", reason: "fee_overcharge", label: "Review " + num(ins.count) + " consignments" };
    }
    if (ins.kind === "short_collection") {
      return { tab: "variances", reason: "short_collection", label: "Review " + num(ins.count) + " consignments" };
    }
    if (ins.kind === "batch_shortfall" || ins.kind === "credit_awaiting") {
      return { tab: "batches", batch: ins.detail && ins.detail.batch_id, label: "Open batch" };
    }
    if (ins.kind === "aging") return { tab: "insights", scroll: "agingBlock", label: "Open aging list" };
    return { tab: "variances", label: "Review" };
  }

  function gotoAttrs(a) {
    var s = ' data-goto="' + esc(a.tab) + '"';
    if (a.reason) s += ' data-reason="' + esc(a.reason) + '"';
    if (a.batch) s += ' data-batch-target="' + esc(a.batch) + '"';
    if (a.scroll) s += ' data-scroll="' + esc(a.scroll) + '"';
    return s;
  }

  function heroCardHtml() {
    var splitTotal = DATA.breakdown.reduce(function (s, b) { return s + b.amount; }, 0) || 1;
    var segs = DATA.breakdown.map(function (b) {
      return '<span class="hseg seg-' + esc(b.key) + '" style="width:' + ((b.amount / splitTotal) * 100).toFixed(2) + '%"></span>';
    }).join("");
    var legend = DATA.breakdown.map(function (b) {
      var isAwaiting = b.key === "awaiting";
      var sub = isAwaiting
        ? num(b.count) + (b.count === 1 ? " statement" : " statements")
        : num(b.count) + " items · " + pct(b.amount / (kpis.variance_flagged || 1)) + " of flagged";
      return '<li><i class="hdot seg-' + esc(b.key) + '" aria-hidden="true"></i>' +
        '<span class="hleg-label">' + esc(b.label) + '</span>' +
        '<b class="mono">' + rs(b.amount) + '</b>' +
        '<span class="hleg-sub">' + sub + '</span></li>';
    }).join("");

    var R = 26, C = 2 * Math.PI * R;
    var dash = (kpis.match_rate * C).toFixed(1);

    return '<section class="card hero-card" aria-label="Flagged total">' +
      '<div class="hero-main">' +
        '<div class="hero-label">Flagged</div>' +
        '<div class="hero-num">' + rs(kpis.variance_flagged) + '</div>' +
        '<div class="hero-meta">' + num(kpis.flagged_items) + ' items · ' + pct(kpis.variance_flagged / (kpis.expected_net || 1)) + ' of expected net cash</div>' +
        '<div class="hero-caption">Variance by category</div>' +
        '<div class="hero-split" aria-hidden="true">' + segs + '</div>' +
        '<ul class="hero-legend">' + legend + '</ul>' +
      '</div>' +
      '<div class="hero-side">' +
        '<div class="ring-box">' +
          '<div class="ring" role="img" aria-label="Matched automatically ' + pct(kpis.match_rate) + '">' +
            '<svg viewBox="0 0 64 64" width="62" height="62" aria-hidden="true">' +
              '<circle cx="32" cy="32" r="' + R + '" class="ring-track"/>' +
              '<circle cx="32" cy="32" r="' + R + '" class="ring-fill" stroke-dasharray="' + dash + ' ' + C.toFixed(1) + '"/>' +
            '</svg>' +
            '<span class="ring-val">' + pct(kpis.match_rate) + '</span>' +
          '</div>' +
          '<div class="ring-meta"><span class="rl">Matched automatically</span><span class="rv mono">' + num(kpis.matched) + ' / ' + num(kpis.consignments) + '</span></div>' +
        '</div>' +
        '<dl class="side-stats">' +
          '<div><dt>Credited to bank</dt><dd class="mono">' + rs(kpis.credited_to_bank) + '</dd></div>' +
          '<div><dt>Awaiting credit</dt><dd class="mono">' + rs(kpis.awaiting_credit) + '</dd></div>' +
          '<div><dt>Avg days to bank</dt><dd class="mono">' + esc(kpis.avg_days_to_bank) + '</dd></div>' +
        '</dl>' +
      '</div>' +
    '</section>';
  }

  function pickWalkthrough() {
    var cands = DATA.consignments.filter(function (r) {
      return r.primary === "short_collection" && r.batch_id && batchById[r.batch_id] && batchById[r.batch_id].status === "matched";
    });
    var only = cands.filter(function (r) { return r.reasons.length === 1; });
    var pool = only.length ? only : cands;
    var bb = pool.filter(function (r) { return r.courier === "BlueBird"; });
    return bb[0] || pool[0] || DATA.consignments.filter(function (r) { return r.primary === "short_collection"; })[0];
  }

  function walkthroughHtml() {
    var r = pickWalkthrough();
    if (!r) return "";
    var b = batchById[r.batch_id] || null;
    var cr = b && b.credits && b.credits[0];
    var gap = Math.max(0, r.expected.collected - r.observed.collected);
    var feeLine = "Collected " + rs(r.observed.collected) + " \u2212 delivery fee " + rs(r.observed.delivery_fee) +
      " \u2212 COD fee " + rs(r.observed.cod_fee) +
      (r.observed.other_fee ? " \u2212 other fee " + rs(r.observed.other_fee) : "") +
      " = " + rs(r.observed.payable);

    var rows = [
      { k: "Order", label: "Order " + r.order_id, detail: fmtDate(r.order_date) + " · " + r.items, amt: rs(r.expected.collected), chip: "", state: "ok" },
      { k: "Doorstep", label: "Collected at doorstep", detail: fmtDate(r.delivered_date) + " · " + r.attempts + " attempt" + (r.attempts > 1 ? "s" : "") + " · " + r.city, amt: rs(r.observed.collected), chip: gap > 0 ? "Collection gap \u2212 " + rs(gap) : "", state: gap > 0 ? "warn" : "ok" },
      { k: "Statement", label: "Courier statement line", detail: feeLine, amt: rs(r.observed.payable), chip: "", state: "ok" },
      { k: "Batch", label: "Settlement batch", detail: b ? b.batch_id + " · " + b.consignment_count + " consignments · statement dated " + fmtDate(b.statement_date) : "—", amt: b ? rs(b.statement_total) : "—", chip: "", state: "ok" },
      { k: "Bank", label: "Bank credit", detail: b && cr ? cr.credit_id + " · " + fmtDate(cr.credit_date) + " · " + cr.bank : "—", amt: b && b.credits.length ? rs(b.credited_total) : "—", chip: (b && b.variance < -1) ? "Short \u2212 " + rs(Math.abs(b.variance)) : "", state: (b && b.status === "shortfall") ? "bad" : "ok" }
    ];
    var rowsHtml = rows.map(function (row) {
      return '<li class="walk-row walk-' + row.state + '">' +
        '<span class="walk-node" aria-hidden="true"></span>' +
        '<div class="walk-body">' +
          '<div class="walk-top"><span class="walk-k">' + esc(row.k) + '</span><span class="walk-amt">' + esc(row.amt) + '</span></div>' +
          '<div class="walk-label">' + esc(row.label) + (row.chip ? '<span class="walk-chip">' + esc(row.chip) + '</span>' : "") + '</div>' +
          '<div class="walk-detail">' + esc(row.detail) + '</div>' +
        '</div></li>';
    }).join("");

    return '<section class="card walk-card" aria-label="One consignment, end to end">' +
      '<div class="card-head">' +
        '<div><p class="eyebrow">One consignment, end to end</p>' +
        '<h3 class="card-title">' + esc(r.waybill) + ' · ' + esc(r.customer) + ' · ' + esc(r.city) + '</h3></div>' +
        '<div class="walk-head-side">' + courierMark(r.courier) +
          '<button type="button" class="btn btn-line btn-sm" data-waybill="' + esc(r.waybill) + '">Open consignment ' + icon("arrow-right") + '</button></div>' +
      '</div>' +
      '<ol class="walk-list">' + rowsHtml + '</ol>' +
      '<div class="walk-foot">' +
        '<div class="walk-foot-item"><span>Net variance</span><b class="neg">' + signed(r.variance) + '</b></div>' +
        '<div class="walk-foot-item"><span>Collection gap</span><b class="neg">\u2212 ' + rs(gap) + '</b></div>' +
        '<div class="walk-foot-item"><span>Recoverable</span><b>' + rs(gap) + '</b></div>' +
      '</div>' +
    '</section>';
  }

  function varianceBreakdownHtml() {
    var rows = DATA.breakdown.filter(function (b) { return b.key !== "awaiting"; }).map(function (b) {
      var share = (b.amount / (kpis.variance_flagged || 1)) * 100;
      var color = b.key === "billing_errors" ? "#d99a2b" : b.key === "collection_gaps" ? "#d86a48" : "#c9404f";
      return '<li>' +
        '<div class="vb-top"><i class="hdot seg-' + esc(b.key) + '" aria-hidden="true"></i>' +
        '<span class="vb-label">' + esc(b.label) + '</span>' +
        '<span class="vb-count">' + num(b.count) + (b.count === 1 ? " item" : " items") + '</span>' +
        '<b>' + rs(b.amount) + '</b></div>' +
        '<div class="vb-bar" aria-hidden="true"><span style="width:' + share.toFixed(1) + '%;background:' + color + '"></span></div>' +
        '</li>';
    }).join("");
    var awaiting = DATA.breakdown.filter(function (b) { return b.key === "awaiting"; })[0];
    return '<section class="card col-5">' +
      '<div class="card-head"><h3 class="card-title">Variance breakdown</h3><span class="card-note">Flagged items</span></div>' +
      '<ul class="vb-list">' + rows + '</ul>' +
      '<div class="vb-foot"><span>Total flagged</span><span>' + num(kpis.flagged_items) + ' items</span><b>' + rs(kpis.variance_flagged) + '</b></div>' +
      (awaiting ? '<div class="vb-foot vb-muted"><span>Awaiting bank credit</span><span>' + num(awaiting.count) + (awaiting.count === 1 ? " statement" : " statements") + '</span><b>' + rs(awaiting.amount) + '</b></div>' : "") +
    '</section>';
  }

  function cashFlowHtml() {
    var steps = [
      { label: "COD value dispatched", value: kpis.cod_dispatched },
      { label: "Expected net from couriers", value: kpis.expected_net, delta: kpis.cod_dispatched - kpis.expected_net, deltaLabel: "fees & returns" },
      { label: "Settled in statements", value: kpis.settled_in_statements, delta: kpis.expected_net - kpis.settled_in_statements, deltaLabel: "flagged variances" },
      { label: "Credited to bank", value: kpis.credited_to_bank, delta: kpis.settled_in_statements - kpis.credited_to_bank, deltaLabel: "awaiting credit + batch shortfall" }
    ];
    var max = Math.max(kpis.cod_dispatched, 1);
    var rows = steps.map(function (f) {
      return '<li class="flow-item">' +
        '<div class="flow-top"><span class="flow-label">' + esc(f.label) + '</span><span class="flow-val mono">' + rs(f.value) + '</span></div>' +
        '<div class="flow-bar" aria-hidden="true"><span style="width:' + Math.max(4, (f.value / max) * 100).toFixed(1) + '%"></span></div>' +
        (f.delta ? '<p class="flow-delta">\u2212 ' + rs(f.delta) + ' <span>' + esc(f.deltaLabel) + '</span></p>' : "") +
      '</li>';
    }).join("");
    return '<section class="card col-7">' +
      '<div class="card-head"><h3 class="card-title">Cash flow</h3><span class="card-note">Order value to bank</span></div>' +
      '<ol class="flow-list">' + rows + '</ol>' +
    '</section>';
  }

  function priorityQueueHtml() {
    var items = DATA.insights.map(function (ins, i) {
      var a = insightAction(ins);
      return '<li><button type="button" class="action-item"' + gotoAttrs(a) + '>' +
        '<span class="sev sev-' + esc(ins.tone) + '">' + (i + 1) + '</span>' +
        '<span class="action-body"><strong>' + esc(ins.title) + '</strong>' +
        '<span class="action-meta">' + num(ins.count) + (ins.count === 1 ? " item" : " items") + ' · ' + rs(ins.amount) + '</span></span>' +
        '<span class="action-arrow">' + icon("arrow-right") + '</span>' +
      '</button></li>';
    }).join("");
    return '<section class="card col-5">' +
      '<div class="card-head"><h3 class="card-title">Priority queue</h3></div>' +
      '<ol class="action-list">' + items + '</ol>' +
    '</section>';
  }

  function courierScorecardHtml() {
    var rows = DATA.courier_scorecard.map(function (c) {
      return '<tr>' +
        '<td>' + courierMark(c.courier) + '<span class="cell-sub">' + num(c.consignments) + ' consignments · COD ' + rateTxt(c.contracted_cod_rate) + '</span></td>' +
        '<td class="num mono">' + rs(c.settled) + '</td>' +
        '<td class="num mono ' + (c.variance < -1 ? "neg" : c.variance > 1 ? "pos" : "") + '">' + signed(c.variance) + '</td>' +
        '<td class="num mono">' + num(c.flagged) + '</td>' +
        '<td class="num mono">' + rs(c.recoverable) + '</td>' +
        '<td class="num mono">' + esc(c.avg_days_to_bank) + ' d</td>' +
        '<td><span class="pill pill-' + (c.batches_flagged ? "warn" : "ok") + '">' + num(c.batches_matched) + '/' + num(c.batches) + ' matched</span></td>' +
      '</tr>';
    }).join("");
    return '<section class="card col-7">' +
      '<div class="card-head"><h3 class="card-title">Courier scorecard</h3><span class="card-note">Settled cash</span></div>' +
      '<div class="table-wrap"><table class="data-table score-table">' +
        '<thead><tr><th>Courier</th><th class="num">Settled</th><th class="num">Variance</th><th class="num">Flagged</th><th class="num">Recoverable</th><th class="num">Days to bank</th><th>Batches</th></tr></thead>' +
        '<tbody>' + rows + '</tbody>' +
      '</table></div>' +
    '</section>';
  }

  function rateCardsHtml() {
    var cards = Object.keys(meta.rate_cards).map(function (name) {
      var rc = meta.rate_cards[name];
      return '<div class="card method">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:9px">' + courierMark(name) +
        '<span class="card-note" style="font-size:9px">' + esc(rc.settlement_note || "") + '</span></div>' +
        '<div style="display:flex;flex-direction:column;gap:5px;font-size:11.2px">' +
          '<div style="display:flex;justify-content:space-between;gap:10px"><span class="muted">Delivery, valley</span><span class="mono">' + rs(rc.delivery_fee.valley) + '</span></div>' +
          '<div style="display:flex;justify-content:space-between;gap:10px"><span class="muted">Delivery, outside</span><span class="mono">' + rs(rc.delivery_fee.outside) + '</span></div>' +
          '<div style="display:flex;justify-content:space-between;gap:10px"><span class="muted">COD fee</span><span class="mono">' + rateTxt(rc.cod_rate) + ' · min ' + rs(rc.cod_min) + '</span></div>' +
          '<div style="display:flex;justify-content:space-between;gap:10px"><span class="muted">Return handling</span><span class="mono">' + rs(rc.return_fee) + '</span></div>' +
        '</div>' +
      '</div>';
    }).join("");
    return '<section class="card">' +
      '<div class="card-head"><h3 class="card-title">Rate cards</h3><span class="card-note">Sample contract terms</span></div>' +
      '<p class="method-formula" style="margin-bottom:12px">Expected net = COD \u2212 delivery fee (zone) \u2212 COD fee (rate \u00d7 COD, floor) \u2212 return fee (if RTO)</p>' +
      '<div class="method-grid" style="grid-template-columns:repeat(3,1fr)">' + cards + '</div>' +
    '</section>';
  }

  function renderOverview() {
    var el = $("#view-overview");
    if (!el) return;
    el.innerHTML = [
      '<div class="view-head">',
      '  <div><h2 class="view-title">Summary</h2>',
      '  <p class="view-sub">' + fmtDate(meta.period.start) + ' – ' + fmtDate(meta.period.end) + ' · ' + num(kpis.consignments) + ' consignments · ' + meta.couriers.length + ' couriers</p></div>',
      '  <button type="button" class="btn btn-line" data-goto="variances" data-flagged="1">Open variances ' + icon("arrow-right") + '</button>',
      '</div>',
      heroCardHtml(),
      walkthroughHtml(),
      '<div class="grid">' + varianceBreakdownHtml() + cashFlowHtml() + '</div>',
      '<div class="grid">' + priorityQueueHtml() + courierScorecardHtml() + '</div>',
      rateCardsHtml()
    ].join("\n");
  }

  // =============================================================== VARIANCES
  function renderVariancesShell() {
    var el = $("#view-variances");
    if (!el) return;
    var opts = REASON_ORDER.filter(function (code) { return counts[code]; }).map(function (code) {
      return '<option value="' + esc(code) + '">' + esc(REASON_LABEL[code] || code) + ' (' + counts[code] + ')</option>';
    }).join("");
    el.innerHTML = [
      '<div class="view-head">',
      '  <div><h2 class="view-title">Consignment detail</h2>',
      '  <p class="view-sub">Expected cash from the rate card vs the courier statement, per consignment.</p></div>',
      '</div>',
      '<div class="toolbar card">',
      '  <div class="seg" role="group" aria-label="Filter by state">',
      '    <button type="button" class="seg-btn" data-flag-filter="flagged">Flagged <span class="seg-count">' + num(flaggedCount) + '</span></button>',
      '    <button type="button" class="seg-btn" data-flag-filter="all">All <span class="seg-count">' + num(kpis.consignments) + '</span></button>',
      '  </div>',
      '  <div class="search"><span class="search-ico">' + icon("search") + '</span><input id="vSearch" type="search" placeholder="Search waybill, order, customer, city" autocomplete="off" aria-label="Search consignments" /></div>',
      '  <select id="vCourier" aria-label="Filter by courier"><option value="all">All couriers</option>' + meta.couriers.map(function (c) { return '<option value="' + esc(c) + '">' + esc(c) + '</option>'; }).join("") + '</select>',
      '  <select id="vReason" aria-label="Filter by reason"><option value="all">All reasons</option>' + opts + '</select>',
      '  <select id="vSort" aria-label="Sort consignments"><option value="variance">Largest variance</option><option value="newest">Newest</option><option value="waybill">Waybill A–Z</option></select>',
      '</div>',
      '<div id="varianceResults"></div>'
    ].join("\n");
  }

  function syncVarianceControls() {
    var el = $("#view-variances");
    if (!el) return;
    var search = $("#vSearch", el), courier = $("#vCourier", el), reason = $("#vReason", el), sort = $("#vSort", el);
    if (search && search.value !== state.search) search.value = state.search;
    if (courier) courier.value = state.courier;
    if (reason) reason.value = state.reason;
    if (sort) sort.value = state.sort;
    $$("[data-flag-filter]", el).forEach(function (b) {
      var on = (b.dataset.flagFilter === "flagged") === state.flaggedOnly;
      b.classList.toggle("is-active", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
  }

  function filteredConsignments() {
    var rows = DATA.consignments.slice();
    if (state.flaggedOnly) {
      rows = rows.filter(function (r) {
        return r.variance < -1 || r.primary === "missing_from_statement" || r.primary === "not_remitted";
      });
    }
    if (state.courier !== "all") rows = rows.filter(function (r) { return r.courier === state.courier; });
    if (state.reason !== "all") {
      rows = rows.filter(function (r) {
        return r.primary === state.reason || (r.reasons || []).some(function (x) { return x.code === state.reason; });
      });
    }
    var q = state.search.trim().toLowerCase();
    if (q) {
      rows = rows.filter(function (r) {
        return [r.waybill, r.order_id, r.customer, r.city, r.items].some(function (v) {
          return String(v || "").toLowerCase().indexOf(q) !== -1;
        });
      });
    }
    function eventDate(r) { return r.delivered_date || r.returned_date || r.dispatch_date || ""; }
    if (state.sort === "variance") {
      rows.sort(function (a, b) { return (a.variance - b.variance) || eventDate(b).localeCompare(eventDate(a)); });
    } else if (state.sort === "newest") {
      rows.sort(function (a, b) { return eventDate(b).localeCompare(eventDate(a)); });
    } else {
      rows.sort(function (a, b) { return a.waybill.localeCompare(b.waybill); });
    }
    return rows;
  }

  function varianceRowHtml(r) {
    var tone = toneOf(r.primary);
    var evDate = r.delivered_date || r.returned_date;
    var obsPayable = r.observed.lines === 0 ? "—" : rs(r.observed.payable);
    var varCls = r.variance < 0 ? "neg" : r.variance > 0 ? "pos" : "";
    return '<tr class="clickable" data-waybill="' + esc(r.waybill) + '" tabindex="0" role="button" aria-label="Open consignment ' + esc(r.waybill) + '">' +
      '<td><span class="wb mono">' + esc(r.waybill) + '</span><span class="cell-sub">' + (r.status === "returned" ? "Returned" : "Delivered") + ' · ' + r.attempts + ' attempt' + (r.attempts > 1 ? "s" : "") + '</span></td>' +
      '<td><strong>' + esc(r.customer) + '</strong><span class="cell-sub">' + esc(r.order_id) + ' · ' + esc(r.city) + '</span></td>' +
      '<td>' + courierMark(r.courier) + '</td>' +
      '<td class="mono" style="font-size:10.8px;white-space:nowrap">' + fmtDate(evDate) + '</td>' +
      '<td class="num mono">' + rs(r.expected.payable) + '</td>' +
      '<td class="num mono" style="color:var(--muted)">' + obsPayable + '</td>' +
      '<td class="num mono ' + varCls + '" style="font-weight:600">' + (r.variance === 0 ? "—" : signed(r.variance)) + '</td>' +
      '<td><span class="pill pill-' + tone + '">' + esc(r.reason.label) + '</span></td>' +
    '</tr>';
  }

  function renderVarianceResults() {
    var host = $("#varianceResults");
    if (!host) return;
    var rows = filteredConsignments();
    var total = rows.length;
    var pages = Math.max(1, Math.ceil(total / state.pageSize));
    if (state.page > pages) state.page = pages;
    if (state.page < 1) state.page = 1;
    var start = (state.page - 1) * state.pageSize;
    var pageRows = rows.slice(start, start + state.pageSize);

    if (!total) {
      host.innerHTML = '<div class="card empty"><p><strong>No consignments match these filters.</strong></p><p style="margin-top:6px">Clear the search or switch to “All”.</p></div>';
      return;
    }

    host.innerHTML = [
      '<div class="card" style="padding-top:12px">',
      '  <div class="table-wrap">',
      '    <table class="data-table variance-table">',
      '      <thead><tr><th>Waybill</th><th>Customer &amp; order</th><th>Courier</th><th>Event date</th><th class="num">Expected</th><th class="num">Statement</th><th class="num">Variance</th><th>Reason</th></tr></thead>',
      '      <tbody>' + pageRows.map(varianceRowHtml).join("") + '</tbody>',
      '    </table>',
      '  </div>',
      '  <div class="pager">',
      '    <span class="pager-info">Showing <strong>' + (start + 1) + '–' + Math.min(start + state.pageSize, total) + '</strong> of <strong>' + num(total) + '</strong></span>',
      '    <div class="pager-btns">',
      '      <button type="button" class="btn btn-line btn-sm" data-page="prev"' + (state.page <= 1 ? " disabled" : "") + '>← Prev</button>',
      '      <span class="pager-num mono">' + state.page + ' / ' + pages + '</span>',
      '      <button type="button" class="btn btn-line btn-sm" data-page="next"' + (state.page >= pages ? " disabled" : "") + '>Next →</button>',
      '    </div>',
      '  </div>',
      '</div>'
    ].join("\n");
  }

  // ================================================================= DRAWER
  function closeX() {
    return '<button type="button" class="drawer-x" data-drawer-close aria-label="Close details">' + icon("close") + '</button>';
  }

  function chainHtml(r) {
    var b = r.batch_id ? batchById[r.batch_id] : null;
    var cr = b && b.credits && b.credits[0];
    var hasPaid = r.observed.lines > 0;
    var delivered = r.status === "delivered";
    var steps = [];

    if (delivered) {
      var stmtState = !hasPaid ? "bad"
        : (r.primary === "fee_overcharge" || r.primary === "duplicate_charge" || r.primary === "not_remitted") ? "warn" : "ok";
      var doorState = (r.primary === "short_collection" || r.primary === "not_remitted" || r.primary === "missing_from_statement") ? "warn" : "ok";
      steps.push({ label: "Doorstep", date: r.delivered_date, amt: rs(hasPaid ? r.observed.collected : r.expected.collected), sub: hasPaid ? "Collected" : "COD value", state: doorState });
      steps.push({ label: "Statement", date: b ? b.statement_date : "", amt: hasPaid ? rs(r.observed.payable) : "—", sub: hasPaid ? "Net after fees" : (r.observed.hold_lines ? "On hold" : "No line"), state: stmtState });
      steps.push({ label: "Batch", date: b ? b.statement_date : "", amt: b ? rs(b.statement_total) : "—", sub: b ? b.batch_id : "No batch", state: b ? "ok" : "bad" });
      steps.push({
        label: "Bank", date: cr ? cr.credit_date : "",
        amt: b && b.credits.length ? rs(b.credited_total) : "—",
        sub: cr ? cr.credit_id : (b && b.status === "awaiting_credit" ? "Awaiting credit" : "—"),
        state: !b ? "bad" : b.status === "shortfall" ? "bad" : b.status === "awaiting_credit" ? (b.days_since_statement > 3 ? "bad" : "warn") : "ok"
      });
    } else {
      steps.push({ label: "Doorstep", date: r.returned_date, amt: "—", sub: "Returned to origin", state: "ok" });
      steps.push({ label: "Statement", date: b ? b.statement_date : "", amt: hasPaid ? "\u2212 " + rs(r.observed.other_fee) : "—", sub: hasPaid ? "Return fee" : "No line", state: hasPaid ? "ok" : "warn" });
      steps.push({ label: "Batch", date: b ? b.statement_date : "", amt: b ? rs(b.statement_total) : "—", sub: b ? b.batch_id : "No batch", state: b ? "ok" : "warn" });
      steps.push({
        label: "Bank", date: cr ? cr.credit_date : "",
        amt: b && b.credits.length ? rs(b.credited_total) : "—",
        sub: cr ? cr.credit_id : (b && b.status === "awaiting_credit" ? "Awaiting credit" : "—"),
        state: !b ? "warn" : b.status === "shortfall" ? "bad" : b.status === "awaiting_credit" ? "warn" : "ok"
      });
    }
    return '<ol class="chain">' + steps.map(function (s) {
      return '<li class="chain-step chain-' + s.state + '">' +
        '<span class="chain-dot" aria-hidden="true"></span>' +
        '<span class="chain-label">' + esc(s.label) + '</span>' +
        '<b class="chain-amt">' + esc(s.amt) + '</b>' +
        '<span class="chain-date">' + (s.date ? esc(fmtDate(s.date)) : "Pending") + '</span>' +
        '<span class="chain-sub">' + esc(s.sub) + '</span></li>';
    }).join("") + '</ol>';
  }

  function consignmentDrawerHTML(r, override) {
    var tone = toneOf(r.primary);
    var hasLines = r.observed.lines > 0;
    var draft = (override && override.draft) ? override.draft : r.dispute;

    function mathRow(label, e, o, mode) {
      var diffTxt = "—", diffCls = "";
      if (hasLines) {
        var d = o - e;
        if (d !== 0) {
          diffTxt = signed(d);
          if (mode === "collected") diffCls = d < 0 ? "neg" : "pos";
        }
      }
      return '<tr><th scope="row">' + label + '</th><td class="num mono">' + rs(e) + '</td><td class="num mono">' + (hasLines ? rs(o) : "—") + '</td><td class="num mono ' + diffCls + '">' + diffTxt + '</td></tr>';
    }
    function netRow() {
      var d = r.variance;
      var cls = d < 0 ? "neg" : d > 0 ? "pos" : "";
      return '<tr class="row-strong"><th scope="row">Net payable</th><td class="num mono">' + rs(r.expected.payable) + '</td><td class="num mono">' + (hasLines ? rs(r.observed.payable) : "—") + '</td><td class="num mono ' + cls + '">' + (d === 0 ? "—" : signed(d)) + '</td></tr>';
    }

    var flags = (r.custody && r.custody.flags || []).map(function (f) {
      return '<li>' + icon("clock") + '<span>' + esc(f) + '</span></li>';
    }).join("");
    var extraReasons = (r.reasons || []).length > 1
      ? '<ul class="why-list">' + r.reasons.map(function (x) { return '<li><strong>' + esc(x.label) + ':</strong> ' + esc(x.note) + ' (' + rs(x.amount) + ')</li>'; }).join("") + '</ul>'
      : "";

    var disputeBlock;
    if (draft) {
      disputeBlock = [
        '<div class="drawer-section">',
        '  <div class="dispute-head"><h3 class="drawer-h">Dispute letter</h3></div>',
        '  <pre class="dispute-box" id="drawerLetter">' + esc(draft) + '</pre>',
        '  <div class="drawer-actions">',
        '    <button type="button" class="btn btn-dark btn-sm" data-action="copy-letter">' + icon("copy") + ' Copy letter</button>',
        '    <button type="button" class="btn btn-line btn-sm" data-action="regen-draft" data-waybill="' + esc(r.waybill) + '">Regenerate</button>',
        '  </div>',
        '</div>'
      ].join("\n");
    } else {
      disputeBlock = '<div class="drawer-section"><div class="nothing"><span class="pill pill-ok">Matched</span><span>Statement agrees with the rate card. No dispute needed.</span></div></div>';
    }

    return [
      closeX(),
      '<div class="drawer-inner">',
      '  <p class="drawer-eyebrow">' + courierMark(r.courier, true) + ' <span>' + esc(r.waybill) + ' · ' + (r.status === "returned" ? "Returned" : "Delivered") + '</span></p>',
      '  <h2 class="drawer-title">' + esc(r.customer) + '</h2>',
      '  <p class="drawer-sub">' + esc(r.order_id) + ' · ' + esc(r.city) + ', ' + esc(r.district) + ' · ' + esc(r.items) + '</p>',
      '  <div class="drawer-badges">',
      '    <span class="pill pill-' + tone + '">' + esc(r.reason.label) + '</span>',
      (r.variance !== 0 ? '<span class="pill pill-neutral mono">' + signed(r.variance) + '</span>' : ""),
      '  </div>',
      '  <div class="drawer-section">',
      '    <h3 class="drawer-h">Custody chain</h3>',
      chainHtml(r),
      (flags ? '<ul class="flag-list">' + flags + '</ul>' : ""),
      '  </div>',
      '  <div class="drawer-section">',
      '    <h3 class="drawer-h">Expected vs statement</h3>',
      '    <table class="mini-table">',
      '      <thead><tr><th scope="col">Line</th><th scope="col" class="num">Expected</th><th scope="col" class="num">Statement</th><th scope="col" class="num">Δ</th></tr></thead>',
      '      <tbody>',
      mathRow("COD collected", r.expected.collected, r.observed.collected, "collected"),
      mathRow("Delivery fee", r.expected.delivery_fee, r.observed.delivery_fee, "neutral"),
      mathRow("COD fee", r.expected.cod_fee, r.observed.cod_fee, "neutral"),
      mathRow("Other fee", r.expected.other_fee, r.observed.other_fee, "neutral"),
      netRow(),
      '      </tbody>',
      '    </table>',
      '    <p class="mini-note">Δ = statement \u2212 expected. Rate card: ' + esc(r.courier) + (r.batch_id ? ' · batch ' + esc(r.batch_id) : '') + '.</p>',
      '  </div>',
      '  <div class="drawer-section">',
      '    <h3 class="drawer-h">Reason</h3>',
      '    <div class="why why-' + tone + '"><span class="why-label">' + esc(r.reason.label) + '</span>' +
      '<p>' + esc(r.reason.note || "Statement matches the rate card.") + '</p>' + extraReasons + '</div>',
      '  </div>',
      disputeBlock,
      '</div>'
    ].join("\n");
  }

  function batchDraftText(b) {
    if (!b || b.status !== "shortfall") return "";
    var cr = b.credits && b.credits[0];
    return [
      "Subject: Settlement discrepancy - " + b.courier + " batch " + b.batch_id,
      "",
      "Dear " + b.courier + " settlements team,",
      "",
      "Statement " + b.batch_id + " dated " + fmtDate(b.statement_date) + " declares " + rs(b.statement_total) + " across " + b.consignment_count + " consignments.",
      "Bank credit" + (cr ? " " + cr.credit_id + " dated " + fmtDate(cr.credit_date) + " (" + cr.bank + ")" : "") + " shows " + rs(b.credited_total) + ".",
      "Difference: " + rs(Math.abs(b.variance)) + ".",
      "",
      "No line item explains the gap. Please credit the difference in the next settlement cycle and confirm in writing.",
      "",
      "Regards,",
      "Hiralaxmi Enterprises"
    ].join("\n");
  }

  function batchDrawerHTML(b) {
    var st = BATCH_STATUS[b.status] || { tone: "info", label: b.status };
    var hasCredit = b.credits && b.credits.length > 0;
    var cr = hasCredit ? b.credits[0] : null;
    var cons = DATA.consignments.filter(function (r) { return r.batch_id === b.batch_id; })
      .sort(function (a, c) { return a.variance - c.variance; });

    var creditLines = hasCredit ? b.credits.map(function (c) {
      return '<div class="credit-line"><span class="mono">' + esc(c.credit_id) + '</span><span>' + fmtDate(c.credit_date) + '</span><span>' + esc(c.bank) + '</span><span class="mono" style="margin-left:auto">' + rs(c.amount) + '</span>' +
        (c.mode === "lump_sum" ? '<span class="pill pill-info">lump-sum allocation</span>' : "") + '</div>' +
        '<p class="mini-note" style="margin-top:0">Narration: ' + esc(c.narration) + '</p>';
    }).join("") : '<p class="small muted">No bank credit received.</p>';

    var flags = b.flags.length
      ? '<ul class="flag-list">' + b.flags.map(function (f) { return '<li>' + icon("clock") + '<span>' + esc(f) + '</span></li>'; }).join("") + '</ul>'
      : "";

    var consRows = cons.map(function (r) {
      var tone = toneOf(r.primary);
      var varCls = r.variance < 0 ? "neg" : r.variance > 0 ? "pos" : "";
      return '<tr class="clickable" data-waybill="' + esc(r.waybill) + '" tabindex="0" role="button" aria-label="Open consignment ' + esc(r.waybill) + '">' +
        '<td><span class="wb mono">' + esc(r.waybill) + '</span><span class="cell-sub">' + esc(r.customer) + ' · ' + esc(r.city) + '</span></td>' +
        '<td class="num mono">' + rs(r.expected.payable) + '</td>' +
        '<td class="num mono" style="color:var(--muted)">' + (r.observed.lines === 0 ? "—" : rs(r.observed.payable)) + '</td>' +
        '<td class="num mono ' + varCls + '" style="font-weight:600">' + (r.variance === 0 ? "—" : signed(r.variance)) + '</td>' +
        '<td><span class="pill pill-' + tone + '">' + esc(r.reason.label) + '</span></td>' +
      '</tr>';
    }).join("");

    var letterBlock = "";
    if (b.status === "shortfall") {
      if (state.batchDrafts[b.batch_id]) {
        letterBlock = '<div class="drawer-section">' +
          '<div class="dispute-head"><h3 class="drawer-h">Dispute letter</h3></div>' +
          '<pre class="dispute-box" id="drawerLetter">' + esc(batchDraftText(b)) + '</pre>' +
          '<div class="drawer-actions">' +
            '<button type="button" class="btn btn-dark btn-sm" data-action="copy-letter">' + icon("copy") + ' Copy letter</button>' +
            '<button type="button" class="btn btn-line btn-sm" data-action="batch-draft" data-batch="' + esc(b.batch_id) + '">Regenerate</button>' +
          '</div></div>';
      } else {
        letterBlock = '<div class="drawer-section">' +
          '<div class="dispute-head"><h3 class="drawer-h">Dispute</h3>' +
          '<button type="button" class="btn btn-dark btn-sm" data-action="batch-draft" data-batch="' + esc(b.batch_id) + '">Draft dispute letter</button></div>' +
          '<p class="mini-note">Generates a letter for the Rs ' + num(Math.abs(b.variance)) + ' gap between the statement and the bank credit.</p></div>';
      }
    } else if (b.status === "awaiting_credit") {
      letterBlock = '<div class="drawer-section"><h3 class="drawer-h">Status</h3>' +
        '<div class="why why-warn"><span class="why-label">Awaiting bank credit</span>' +
        '<p>Statement dated ' + fmtDate(b.statement_date) + '. Days since statement: ' + num(b.days_since_statement) + '. No bank credit received.</p></div></div>';
    }

    return [
      closeX(),
      '<div class="drawer-inner">',
      '  <p class="drawer-eyebrow">' + courierMark(b.courier, true) + ' <span>Batch · ' + (b.period_start ? fmtDate(b.period_start) + ' – ' + fmtDate(b.period_end) : "") + '</span></p>',
      '  <h2 class="drawer-title mono" style="font-size:1.15rem;letter-spacing:-.02em">' + esc(b.batch_id) + '</h2>',
      '  <div class="drawer-badges">',
      '    <span class="pill pill-' + st.tone + '">' + esc(st.label) + '</span>',
      '    <span class="pill pill-neutral">Statement ' + fmtDate(b.statement_date) + '</span>',
      '    <span class="pill pill-neutral">' + num(b.lines_count) + ' lines · ' + num(b.consignment_count) + ' consignments</span>',
      '  </div>',
      '  <div class="drawer-section">',
      '    <div class="batch-stats">',
      '      <div class="bstat"><span>Statement total</span><b>' + rs(b.statement_total) + '</b></div>',
      '      <div class="bstat ' + (b.variance < -1 ? "bstat-bad" : "") + '"><span>Bank credited</span><b>' + (hasCredit ? rs(b.credited_total) : "—") + '</b></div>',
      '      <div class="bstat ' + (b.variance < -1 ? "bstat-bad" : "") + '"><span>Gap</span><b class="' + (b.variance < -1 ? "neg" : "") + '">' + (hasCredit && Math.abs(b.variance) > 1 ? signed(b.variance) : "—") + '</b></div>',
      '    </div>',
      flags,
      '  </div>',
      '  <div class="drawer-section">',
      '    <h3 class="drawer-h">Bank credit</h3>',
      creditLines,
      '  </div>',
      letterBlock,
      '  <div class="drawer-section">',
      '    <h3 class="drawer-h">Consignments in this batch (' + num(cons.length) + ')</h3>',
      '    <div class="table-wrap"><table class="data-table batch-cons-table">',
      '      <thead><tr><th>Waybill</th><th class="num">Expected</th><th class="num">Statement</th><th class="num">Variance</th><th>Reason</th></tr></thead>',
      '      <tbody>' + consRows + '</tbody>',
      '    </table></div>',
      '  </div>',
      '</div>'
    ].join("\n");
  }

  function showDrawer(html) {
    var panel = $("#drawer"), overlay = $("#drawerOverlay");
    panel.innerHTML = html;
    if (!panel.classList.contains("is-open")) {
      state.lastFocus = document.activeElement;
      overlay.hidden = false;
      document.body.classList.add("drawer-open");
      requestAnimationFrame(function () {
        overlay.classList.add("is-open");
        panel.classList.add("is-open");
        panel.setAttribute("aria-hidden", "false");
        var x = $(".drawer-x", panel);
        if (x) x.focus();
      });
    } else {
      var y = $(".drawer-x", panel);
      if (y) y.focus();
    }
    panel.scrollTop = 0;
  }

  function openDrawer(waybill) {
    var r = DATA.consignments.filter(function (x) { return x.waybill === waybill; })[0];
    if (!r) return;
    state.currentDrawer = { type: "consignment", id: waybill };
    showDrawer(consignmentDrawerHTML(r, state.drafts[waybill]));
  }

  function openBatchDrawer(batchId) {
    var b = batchById[batchId];
    if (!b) return;
    state.currentDrawer = { type: "batch", id: batchId };
    showDrawer(batchDrawerHTML(b));
  }

  function closeDrawer() {
    var panel = $("#drawer"), overlay = $("#drawerOverlay");
    if (!panel || !panel.classList.contains("is-open")) return;
    panel.classList.remove("is-open");
    panel.setAttribute("aria-hidden", "true");
    overlay.classList.remove("is-open");
    document.body.classList.remove("drawer-open");
    setTimeout(function () { overlay.hidden = true; }, 240);
    if (state.lastFocus && typeof state.lastFocus.focus === "function") {
      try { state.lastFocus.focus(); } catch (e) { /* noop */ }
    }
    state.currentDrawer = null;
  }

  function copyLetter() {
    var box = document.getElementById("drawerLetter");
    var text = box ? box.textContent : "";
    if (!text) return;
    function fallback() {
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      var ok = false;
      try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
      ta.remove();
      toast(ok ? "Letter copied to clipboard" : "Select the letter text to copy");
    }
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(function () { toast("Letter copied to clipboard"); }, fallback);
    } else {
      fallback();
    }
  }

  function regenDraft(waybill) {
    var btn = $('[data-action="regen-draft"]');
    if (btn) { btn.disabled = true; btn.textContent = "Generating…"; }
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, 30000);
    function restore() {
      var r = DATA.consignments.filter(function (x) { return x.waybill === waybill; })[0];
      if (state.currentDrawer && state.currentDrawer.type === "consignment" && state.currentDrawer.id === waybill && r) {
        showDrawer(consignmentDrawerHTML(r, state.drafts[waybill]));
      }
    }
    fetch(API_BASE + "/api/ai/dispute", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ waybill: waybill }),
      signal: ctrl.signal
    }).then(function (res) {
      if (!res.ok) throw new Error("HTTP " + res.status);
      return res.json();
    }).then(function (j) {
      clearTimeout(timer);
      if (!j || !j.draft) throw new Error("empty");
      state.drafts[waybill] = j;
      restore();
      toast("Dispute letter updated");
    }).catch(function () {
      clearTimeout(timer);
      restore();
      toast("Drafting service unavailable. Current letter kept.");
    });
  }

  // ================================================================ BATCHES
  function renderBatches() {
    var el = $("#view-batches");
    if (!el) return;
    var bs = DATA.batches;
    var matched = bs.filter(function (b) { return b.status === "matched"; })
      .sort(function (a, b) { return b.statement_date.localeCompare(a.statement_date); });
    var flagged = bs.filter(function (b) { return b.status !== "matched"; }).sort(function (a, b) {
      var order = { shortfall: 0, awaiting_credit: 1, overpaid: 2 };
      return (order[a.status] != null ? order[a.status] : 9) - (order[b.status] != null ? order[b.status] : 9) || a.variance - b.variance;
    });
    var awaiting = bs.filter(function (b) { return b.status === "awaiting_credit"; });
    var shortfall = bs.filter(function (b) { return b.status === "shortfall"; });
    var pendingAmt = awaiting.reduce(function (s, b) { return s + b.statement_total; }, 0);
    var shortAmt = shortfall.reduce(function (s, b) { return s + Math.abs(b.variance); }, 0);

    var visibleMatched = state.showAllMatched ? matched : matched.slice(0, 4);
    var visible = flagged.concat(visibleMatched);

    function batchRowHtml(b) {
      var st = BATCH_STATUS[b.status] || { tone: "info", label: b.status };
      var hasCredit = b.credits && b.credits.length > 0;
      var gapCls = b.variance < -1 ? "neg" : b.variance > 1 ? "pos" : "";
      return '<tr class="clickable" data-batch-open="' + esc(b.batch_id) + '" tabindex="0" role="button" aria-label="Open batch ' + esc(b.batch_id) + '">' +
        '<td><span class="wb mono">' + esc(b.batch_id) + '</span><span class="cell-sub">' + num(b.lines_count) + ' lines · ' + num(b.consignment_count) + ' consignments</span></td>' +
        '<td>' + courierMark(b.courier) + '</td>' +
        '<td class="mono" style="font-size:10.8px;white-space:nowrap">' + fmtDate(b.statement_date) + '</td>' +
        '<td class="num mono">' + rs(b.statement_total) + '</td>' +
        '<td class="num mono">' + (hasCredit ? rs(b.credited_total) : "—") + '</td>' +
        '<td class="num mono ' + gapCls + '" style="font-weight:600">' + (hasCredit && Math.abs(b.variance) > 1 ? signed(b.variance) : "—") + '</td>' +
        '<td><span class="pill pill-' + st.tone + '">' + esc(st.label) + '</span></td>' +
      '</tr>';
    }

    var rows = visible.map(batchRowHtml).join("");
    var hiddenMatched = matched.length - visibleMatched.length;
    var moreRow = "";
    if (matched.length > 4) {
      moreRow = '<tr class="more-row"><td colspan="7"><button type="button" class="more-btn" data-action="toggle-matched">' +
        (state.showAllMatched ? 'Show fewer matched batches' : 'Show all ' + num(matched.length) + ' matched batches (' + num(hiddenMatched) + ' hidden)') +
        '</button></td></tr>';
    }

    var lumpHtml = (DATA.lump_matches || []).map(function (lm) {
      return '<div class="card lump-card">' +
        '<div class="lump-icon" aria-hidden="true">' + icon("sparkle") + '</div>' +
        '<div><p class="eyebrow">Lump-sum credit matched</p>' +
        '<h3>' + esc(lm.narration) + ' \u2192 ' + lm.batches.length + ' batches</h3>' +
        '<p><strong class="mono">' + esc(lm.credit_id) + '</strong> · <strong class="mono">' + rs(lm.amount) + '</strong> · ' + fmtDate(lm.credit_date) + ' · ' + esc(lm.bank) +
        '. No batch reference in the narration. Matched by exact sum: ' +
        lm.batches.map(function (b) { return '<button type="button" class="chip-btn mono" data-batch-open="' + esc(b) + '">' + esc(b) + '</button>'; }).join(" + ") +
        ' = <span class="mono">' + rs(lm.amount) + '</span>.</p></div></div>';
    }).join("");

    el.innerHTML = [
      '<div class="view-head">',
      '  <div><h2 class="view-title">Batch ↔ bank matching</h2>',
      '  <p class="view-sub">Each statement batch is matched to its bank credit. Gaps are flagged.</p></div>',
      '</div>',
      '<div class="stat-strip">',
      '  <div><span>Batches</span><b>' + num(bs.length) + '</b></div>',
      '  <div><span>Matched</span><b>' + num(matched.length) + '</b></div>',
      '  <div><span>Shortfall</span><b class="' + (shortfall.length ? "neg" : "") + '">' + (shortfall.length ? rs(shortAmt) : "—") + '</b><em>' + shortfall.length + ' batch' + (shortfall.length === 1 ? "" : "es") + '</em></div>',
      '  <div><span>Awaiting credit</span><b>' + (awaiting.length ? rs(pendingAmt) : "—") + '</b><em>' + awaiting.length + ' statement' + (awaiting.length === 1 ? "" : "s") + '</em></div>',
      '</div>',
      lumpHtml,
      '<div class="card" style="padding-top:12px">',
      '  <div class="table-wrap"><table class="data-table batch-table">',
      '    <thead><tr><th>Batch</th><th>Courier</th><th>Statement date</th><th class="num">Statement total</th><th class="num">Bank credited</th><th class="num">Gap</th><th>Status</th></tr></thead>',
      '    <tbody>' + rows + moreRow + '</tbody>',
      '  </table></div>',
      '  <p class="table-note">Showing ' + visible.length + ' of ' + bs.length + ' batches: ' + flagged.length + ' flagged, ' + visibleMatched.length + ' most recent matched. Click a row to open the batch.</p>',
      '</div>'
    ].join("\n");
  }

  // =============================================================== INSIGHTS
  function templateBriefingBullets() {
    var k = kpis;
    var agingAll = (DATA.aging.no_statement || []).concat(DATA.aging.on_hold || []);
    var agingAmt = agingAll.reduce(function (s, x) { return s + x.amount; }, 0);
    var oldest = Math.max.apply(null, agingAll.map(function (x) { return x.days_outstanding; }).concat([0]));
    var drift = DATA.insights.filter(function (x) { return x.kind === "systematic_rate_drift"; })[0];
    var shortB = DATA.batches.filter(function (b) { return b.status === "shortfall"; });
    var shortAmt = shortB.reduce(function (s, b) { return s + Math.abs(b.variance); }, 0);
    var bullets = [];
    bullets.push(num(k.consignments) + " consignments (" + num(k.delivered) + " delivered, " + num(k.returned) + " returned): expected net " + rs(k.expected_net) + "; settled in statements " + rs(k.settled_in_statements) + ".");
    bullets.push("Flagged " + rs(k.variance_flagged) + " across " + num(k.flagged_items) + " items: billing errors " + rs(k.recoverable) + ", collection gaps " + rs(k.collection_gaps) + ", missing remittances " + rs(k.missing_cash) + ".");
    bullets.push("Matched automatically: " + num(k.matched) + " of " + num(k.consignments) + " (" + pct(k.match_rate) + "). Average doorstep to bank: " + k.avg_days_to_bank + " days.");
    if (drift) bullets.push("Largest recurring pattern: " + drift.title + " (" + rs(drift.amount) + " across " + num(drift.count) + " consignments).");
    bullets.push("Unremitted: " + num(agingAll.length) + " consignments (" + rs(agingAmt) + "); oldest " + oldest + " days. Awaiting bank credit: " + rs(k.awaiting_credit) + ".");
    bullets.push("Actions: dispute " + rs(k.recoverable) + " in billing errors; escalate " + num(k.aging_no_statement) + " consignments missing from statements; recover " + rs(shortAmt) + " batch shortfall" + (k.awaiting_credit ? "; chase " + rs(k.awaiting_credit) + " awaiting credit" : "") + ".");
    return bullets;
  }

  function getBriefBullets() { return state.briefBullets || templateBriefingBullets(); }

  function splitBriefing(text) {
    var chunks = String(text || "").split(/\n+/).map(function (s) {
      return s.replace(/^[-*•]\s*/, "").replace(/^\d+[.)]\s*/, "").trim();
    }).filter(Boolean);
    if (chunks.length >= 4) return chunks;
    var joined = chunks.join(" ");
    var out = [], m, re = /[^.!?]+[.!?]+/g;
    while ((m = re.exec(joined))) {
      var s = m[0].trim();
      if (s) out.push(s);
    }
    return out.length ? out : [joined];
  }

  function refreshBriefing() {
    if (state.briefLoading) return;
    state.briefLoading = true;
    renderInsights();
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, 40000);
    fetch(API_BASE + "/api/ai/briefing", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: "{}", signal: ctrl.signal
    }).then(function (res) {
      if (!res.ok) throw new Error("HTTP " + res.status);
      return res.json();
    }).then(function (j) {
      clearTimeout(timer);
      if (!j || !j.text) throw new Error("empty");
      state.briefBullets = splitBriefing(j.text);
      state.briefLoading = false;
      renderInsights();
      toast("Briefing updated");
    }).catch(function () {
      clearTimeout(timer);
      state.briefLoading = false;
      renderInsights();
      toast("Briefing service unavailable. Current figures kept.");
    });
  }

  function insightCardHtml(ins) {
    var a = insightAction(ins);
    return '<article class="insight tone-' + esc(ins.tone) + '">' +
      '<div class="insight-kicker"><span class="insight-kind">' + esc(KIND_LABEL[ins.kind] || "Finding") + ' · ' + num(ins.count) + (ins.count === 1 ? " item" : " items") + '</span>' +
      '<span class="insight-amount">' + rs(ins.amount) + '</span></div>' +
      '<h3 class="insight-title">' + esc(ins.title) + '</h3>' +
      '<p class="insight-text">' + esc(ins.text) + '</p>' +
      '<div class="insight-foot"><button type="button" class="link-btn"' + gotoAttrs(a) + '>' + esc(a.label) + ' →</button></div>' +
    '</article>';
  }

  function featuredDriftHtml(ins) {
    var d = ins.detail || {};
    var eff = d.effective_rate || 0, con = d.contracted_rate || 0;
    var maxR = Math.max(eff, con, 0.001);
    return '<article class="card insight-featured">' +
      '<div class="if-main">' +
        '<div class="insight-kicker"><span class="insight-kind">Rate drift · ' + num(ins.count) + ' consignments</span>' +
        '<span class="badge-recover">' + rs(ins.amount) + ' recoverable</span></div>' +
        '<h3 class="if-title">' + esc(ins.title) + '</h3>' +
        '<p class="if-text">' + esc(ins.text) + '</p>' +
        '<div class="if-foot">' +
          '<span class="if-date mono">' + fmtDate(d.date_from) + ' – ' + fmtDate(d.date_to) + '</span>' +
          '<div class="sample-chips"><span>Sample:</span>' + (d.sample_waybills || []).map(function (w) {
            return '<button type="button" class="sample-chip" data-waybill="' + esc(w) + '">' + esc(w) + '</button>';
          }).join("") + '</div>' +
        '</div>' +
      '</div>' +
      '<div class="if-visual">' +
        '<div class="if-bar-row"><span class="if-bar-label">Contracted</span><div class="if-bar"><span class="if-bar-ok" style="width:' + ((con / maxR) * 100).toFixed(1) + '%"></span></div><b>' + pct(con, 2) + '</b></div>' +
        '<div class="if-bar-row"><span class="if-bar-label">Billed</span><div class="if-bar"><span class="if-bar-bad" style="width:' + ((eff / maxR) * 100).toFixed(1) + '%"></span></div><b class="neg">' + pct(eff, 2) + '</b></div>' +
        '<div class="if-bracket"><span>+' + ((eff - con) * 100).toFixed(2) + ' pp on every consignment</span><b>+ ' + rs(ins.amount) + '</b></div>' +
      '</div>' +
    '</article>';
  }

  function agingHtml() {
    var a = DATA.aging || { no_statement: [], on_hold: [] };
    if (!a.no_statement.length && !a.on_hold.length) return "";
    var all = a.no_statement.concat(a.on_hold);
    var maxDays = Math.max.apply(null, all.map(function (x) { return x.days_outstanding; }).concat([1]));
    function list(items) {
      if (!items.length) return '<p class="muted small" style="padding:8px 4px">None.</p>';
      return items.map(function (x) {
        return '<li><button type="button" class="aging-row" data-waybill="' + esc(x.waybill) + '">' +
          '<span class="aging-main"><strong class="mono">' + esc(x.waybill) + '</strong>' +
          '<span class="cell-sub">' + esc(x.customer) + ' · ' + esc(x.city) + ' · delivered ' + fmtDate(x.delivered_date) + '</span></span>' +
          '<span class="aging-bar" aria-hidden="true"><span style="width:' + Math.max(8, (x.days_outstanding / maxDays) * 100).toFixed(1) + '%"></span></span>' +
          '<span class="aging-days">' + x.days_outstanding + ' d</span>' +
          '<span class="aging-amt">' + rs(x.amount) + '</span>' +
        '</button></li>';
      }).join("");
    }
    return '<div class="aging-grid" id="agingBlock">' +
      '<div class="card"><div class="card-head"><h3 class="card-title">No statement entry</h3><span class="card-note">Aging</span></div><ul class="aging-list">' + list(a.no_statement) + '</ul></div>' +
      '<div class="card"><div class="card-head"><h3 class="card-title">On hold</h3><span class="card-note">Aging</span></div><ul class="aging-list">' + list(a.on_hold) + '</ul></div>' +
    '</div>';
  }

  function methodHtml() {
    var rules = REASON_ORDER.filter(function (c) { return REASON_BLURB[c]; }).map(function (code) {
      return '<li><strong>' + esc(REASON_LABEL[code]) + '</strong> — ' + esc(REASON_BLURB[code]) + '</li>';
    }).join("");
    return '<div class="method-grid">' +
      '<div class="card method"><h3>Expected cash</h3><div class="method-formula">net = COD \u2212 delivery fee \u2212 max(rate \u00d7 COD, floor) \u2212 return fee</div>' +
      '<p>Delivered: COD less delivery fee and COD fee. Returned: return handling fee only.</p></div>' +
      '<div class="card method"><h3>Variance rules</h3><ul>' + rules + '</ul></div>' +
      '<div class="card method"><h3>Batch ↔ bank matching</h3><p>Credits whose narration names a batch are linked directly. Lump-sum credits are matched by exact sum over open batches (up to three).</p>' +
      '<p style="margin-top:6px">Thresholds: cash held &gt; 7 days before a statement; bank credit &gt; 3 days after a statement; statement uncredited after 3 days.</p></div>' +
      '<div class="card method"><h3>AI drafting</h3><p>Dispute letters and the weekly briefing can be drafted by a configured model — local (Ollama) or hosted (Gemini) — with deterministic template fallback. Every figure is computed by the reconciliation engine.</p>' +
      '<p style="margin-top:6px">Sample data: synthetic, illustrative. Not real merchant accounts.</p></div>' +
    '</div>';
  }

  function renderInsights() {
    var el = $("#view-insights");
    if (!el) return;
    var drift = DATA.insights.filter(function (i) { return i.kind === "systematic_rate_drift"; })[0];
    var others = DATA.insights.filter(function (i) { return !drift || i.id !== drift.id; });
    var bullets = getBriefBullets();
    el.innerHTML = [
      '<div class="view-head">',
      '  <div><h2 class="view-title">Recurring patterns</h2>',
      '  <p class="view-sub">Findings that hold across multiple consignments.</p></div>',
      '</div>',
      '<section class="card briefing">',
      '  <div class="briefing-head"><h3 class="card-title">Weekly briefing</h3>',
      '  <button type="button" class="btn btn-sm" id="briefBtn"' + (state.briefLoading ? " disabled" : "") + '>' + (state.briefLoading ? "Refreshing…" : "Refresh") + '</button></div>',
      '  <ul class="brief-list">' + bullets.map(function (b) { return '<li>' + esc(b) + '</li>'; }).join("") + '</ul>',
      '</section>',
      drift ? featuredDriftHtml(drift) : "",
      others.length ? '<div class="insight-grid">' + others.map(insightCardHtml).join("") + '</div>' : "",
      agingHtml(),
      '<div class="view-head" style="margin-top:20px"><div><h2 class="view-title" style="font-size:1.15rem">Methodology</h2></div></div>',
      methodHtml()
    ].join("\n");
  }

  // ==================================================================== TABS
  var TAB_META = {
    overview: { title: "Summary" },
    variances: { title: "Variances" },
    batches: { title: "Batches & bank" },
    insights: { title: "Insights" }
  };

  function setTab(tab) {
    if (!TAB_META[tab]) tab = "overview";
    state.tab = tab;
    $$(".view").forEach(function (v) { v.classList.toggle("is-active", v.dataset.view === tab); });
    $$("[data-nav]").forEach(function (b) {
      var on = b.dataset.nav === tab;
      b.classList.toggle("is-active", on);
      if (on) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
    });
    var title = $("#pageTitle");
    if (title) title.textContent = TAB_META[tab].title;
    try { history.replaceState(null, "", "#" + tab); } catch (e) { /* file:// */ }
    if (tab === "variances") { syncVarianceControls(); renderVarianceResults(); }
    if (window.scrollTo) window.scrollTo({ top: 0, behavior: "auto" });
  }

  function handleGoto(el) {
    var tab = el.dataset.goto;
    if (tab === "variances") {
      state.flaggedOnly = true;
      state.reason = el.dataset.reason || "all";
      state.courier = "all";
      state.search = "";
      state.sort = "variance";
      state.page = 1;
      setTab("variances");
    } else if (tab === "batches") {
      setTab("batches");
      renderBatches();
      if (el.dataset.batchTarget) {
        var target = el.dataset.batchTarget;
        setTimeout(function () { openBatchDrawer(target); }, 40);
      }
    } else {
      setTab(tab);
      if (el.dataset.scroll) {
        var id = el.dataset.scroll;
        setTimeout(function () {
          var node = document.getElementById(id);
          if (node && node.scrollIntoView) node.scrollIntoView({ behavior: "smooth", block: "start" });
        }, 70);
      }
    }
  }

  // ================================================================== EVENTS
  document.addEventListener("click", function (e) {
    var t = e.target;
    if (!(t instanceof Element)) return;

    var nav = t.closest("[data-nav]");
    if (nav) { setTab(nav.dataset.nav); return; }

    var goto = t.closest("[data-goto]");
    if (goto) { handleGoto(goto); return; }

    var closeBtn = t.closest("[data-drawer-close]");
    if (closeBtn || t.id === "drawerOverlay") { closeDrawer(); return; }

    var briefBtn = t.closest("#briefBtn");
    if (briefBtn) { refreshBriefing(); return; }

    var copyBtn = t.closest('[data-action="copy-letter"]');
    if (copyBtn) { copyLetter(); return; }

    var regenBtn = t.closest('[data-action="regen-draft"]');
    if (regenBtn) { regenDraft(regenBtn.dataset.waybill); return; }

    var batchDraftBtn = t.closest('[data-action="batch-draft"]');
    if (batchDraftBtn) {
      var bid = batchDraftBtn.dataset.batch;
      state.batchDrafts[bid] = true;
      if (state.currentDrawer && state.currentDrawer.type === "batch" && state.currentDrawer.id === bid) {
        showDrawer(batchDrawerHTML(batchById[bid]));
      }
      return;
    }

    var toggleMatched = t.closest('[data-action="toggle-matched"]');
    if (toggleMatched) {
      state.showAllMatched = !state.showAllMatched;
      renderBatches();
      return;
    }

    var batchOpen = t.closest("[data-batch-open]");
    if (batchOpen) { openBatchDrawer(batchOpen.dataset.batchOpen); return; }

    var pageBtn = t.closest("[data-page]");
    if (pageBtn) {
      if (pageBtn.disabled) return;
      state.page += pageBtn.dataset.page === "next" ? 1 : -1;
      renderVarianceResults();
      var res = $("#varianceResults");
      if (res && res.scrollIntoView) res.scrollIntoView({ block: "nearest" });
      return;
    }

    var flagBtn = t.closest("[data-flag-filter]");
    if (flagBtn) {
      state.flaggedOnly = flagBtn.dataset.flagFilter === "flagged";
      state.page = 1;
      syncVarianceControls();
      renderVarianceResults();
      return;
    }

    var wb = t.closest("[data-waybill]");
    if (wb) { openDrawer(wb.dataset.waybill); return; }
  });

  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") { closeDrawer(); return; }
    if (e.key === "Enter" || e.key === " ") {
      var t = e.target;
      if (t instanceof Element && t.matches && t.matches("tr[data-waybill], tr[data-batch-open]")) {
        e.preventDefault();
        t.click();
      }
    }
  });

  function initVarianceControls() {
    var el = $("#view-variances");
    if (!el) return;
    el.addEventListener("input", function (e) {
      if (e.target && e.target.id === "vSearch") {
        state.search = e.target.value;
        state.page = 1;
        renderVarianceResults();
      }
    });
    el.addEventListener("change", function (e) {
      var t = e.target;
      if (!t || !t.id) return;
      if (t.id === "vCourier") state.courier = t.value;
      else if (t.id === "vReason") state.reason = t.value;
      else if (t.id === "vSort") state.sort = t.value;
      else return;
      state.page = 1;
      renderVarianceResults();
    });
  }

  // ==================================================================== INIT
  function init() {
    var bv = $("#badgeVariances"), bvm = $("#badgeVariancesM");
    if (bv) bv.textContent = String(flaggedCount);
    if (bvm) bvm.textContent = String(flaggedCount);
    var bi = $("#badgeInsights"), bim = $("#badgeInsightsM");
    if (bi) bi.textContent = String(DATA.insights.length);
    if (bim) bim.textContent = String(DATA.insights.length);
    var sample = $("#sampleLine");
    if (sample) {
      sample.textContent = "Sample data: " + num(kpis.consignments) + " consignments, " + meta.couriers.length + " couriers, " + monthRange(meta.period.start, meta.period.end) + ". Not real merchant data.";
    }

    renderOverview();
    renderVariancesShell();
    initVarianceControls();
    renderBatches();
    renderInsights();

    var hash = (location.hash || "").replace("#", "");
    setTab(TAB_META[hash] ? hash : "overview");

    var topBrief = $("#briefingBtn");
    if (topBrief) {
      topBrief.addEventListener("click", function () {
        setTab("insights");
        refreshBriefing();
      });
    }
    window.addEventListener("hashchange", function () {
      var h = (location.hash || "").replace("#", "");
      if (TAB_META[h] && h !== state.tab) setTab(h);
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
