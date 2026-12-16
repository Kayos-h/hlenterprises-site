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
  function rateTxt(r) { return (r * 100).toFixed(1).replace(/\.0$/, "") + "%"; }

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
  var REASON_BLURB = {
    short_collection: "Customer or rider collected less at the door than the COD value.",
    fee_overcharge: "A deduction exceeds the contracted rate card — COD %, delivery fee, or an unapproved fee.",
    duplicate_charge: "The delivery fee was charged a second time on a re-attempt adjustment line.",
    return_fee_overcharge: "Return handling was billed above the contracted return fee.",
    not_remitted: "Courier collected the cash, then marked the statement line on hold.",
    missing_from_statement: "Delivered consignment never appeared in any settlement statement.",
    fee_undercharge: "Courier deducted less than the rate card (informational, not a leak).",
    return_fee_undercharge: "Return handling was billed below the contracted fee.",
    no_return_fee_billed: "Returned consignment with no return-handling deduction on any statement.",
    unexplained: "Difference does not map to a known rule — needs manual review."
  };
  var BATCH_STATUS = {
    matched: { tone: "ok", label: "Matched" },
    shortfall: { tone: "bad", label: "Shortfall" },
    overpaid: { tone: "warn", label: "Overpaid" },
    awaiting_credit: { tone: "warn", label: "Awaiting credit" }
  };
  var KIND_LABEL = {
    systematic_rate_drift: "Systematic rate drift",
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
  function courierClass(name) { return "courier-" + String(name || "").toLowerCase(); }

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
    expandedBatch: null,
    aiBriefing: null,
    aiBriefingSource: null,
    briefLoading: false,
    aiDispute: {},
    currentWaybill: null,
    lastFocus: null
  };

  // On the static HL Enterprises mirror, AI calls go cross-origin to the Vercel API.
  var API_BASE = /(^|\.)hlenterprises\.com\.np$/.test(location.hostname)
    ? "https://baki-pied.vercel.app"
    : "";

  var toastTimer = null;
  function toast(msg) {
    var el = $("#toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("is-on");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove("is-on"); }, 3200);
  }

  // ================================================================ OVERVIEW
  function insightAction(ins) {
    if (ins.kind === "systematic_rate_drift" || ins.kind === "unapproved_fee") return { tab: "variances", reason: "fee_overcharge", label: "Review these consignments" };
    if (ins.kind === "short_collection") return { tab: "variances", reason: "short_collection", label: "Review short collections" };
    if (ins.kind === "batch_shortfall" || ins.kind === "credit_awaiting") return { tab: "batches", batch: ins.detail && ins.detail.batch_id, label: "Open batch" };
    if (ins.kind === "aging") return { tab: "insights", label: "See aging list" };
    return { tab: "variances", label: "Review" };
  }

  function gotoAttrs(a) {
    var s = ' data-goto="' + esc(a.tab) + '"';
    if (a.reason) s += ' data-reason="' + esc(a.reason) + '"';
    if (a.batch) s += ' data-batch-target="' + esc(a.batch) + '"';
    return s;
  }

  function renderOverview() {
    var el = $("#view-overview");
    if (!el) return;
    var flagged = kpis.variance_flagged || 1;
    var stack = DATA.breakdown.filter(function (b) { return b.key !== "awaiting"; }).map(function (b) {
      var w = Math.max(2, (b.amount / flagged) * 100);
      return '<span class="seg seg-' + esc(b.key) + '" style="width:' + w.toFixed(1) + '%" title="' + esc(b.label) + ': ' + rs(b.amount) + '"></span>';
    }).join("");

    var kpiHtml = [
      '<div class="kpi is-featured">',
      '  <div class="kpi-label">Flagged this period</div>',
      '  <div class="kpi-value">' + rs(kpis.variance_flagged) + "</div>",
      '  <div class="kpi-sub">' + num(kpis.flagged_items) + " items need action · " + pct(kpis.variance_flagged / (kpis.expected_net || 1)) + " of expected cash</div>",
      '  <div class="bar-stack" aria-hidden="true">' + stack + "</div>",
      "</div>",
      '<div class="kpi">',
      '  <div class="kpi-label">Matched automatically</div>',
      '  <div class="kpi-value">' + pct(kpis.match_rate) + "</div>",
      '  <div class="kpi-sub">' + num(kpis.matched) + " of " + num(kpis.consignments) + " consignments agree with the rate card line for line</div>",
      "</div>",
      '<div class="kpi">',
      '  <div class="kpi-label">Expected net cash</div>',
      '  <div class="kpi-value">' + rs(kpis.expected_net) + "</div>",
      '  <div class="kpi-sub">After delivery fees, COD fees and return handling — what couriers owe you</div>',
      "</div>",
      '<div class="kpi">',
      '  <div class="kpi-label">Credited to bank</div>',
      '  <div class="kpi-value">' + rs(kpis.credited_to_bank) + "</div>",
      '  <div class="kpi-sub">' + rs(kpis.awaiting_credit) + " of statement totals have not reached the bank yet</div>",
      "</div>",
      '<div class="kpi is-accent">',
      '  <div class="kpi-label">Recoverable from billing errors</div>',
      '  <div class="kpi-value">' + rs(kpis.recoverable) + "</div>",
      '  <div class="kpi-sub">Rate-card evidence exists for every rupee — attach it and demand an adjustment</div>',
      "</div>",
      '<div class="kpi">',
      '  <div class="kpi-label">Avg days, doorstep → bank</div>',
      '  <div class="kpi-value">' + esc(kpis.avg_days_to_bank) + " days</div>",
      '  <div class="kpi-sub">Across ' + num(kpis.delivered) + ' delivered consignments, from collection to bank credit</div>',
      "</div>"
    ].join("\n");

    var maxCat = Math.max.apply(null, DATA.breakdown.map(function (b) { return b.amount; }).concat([1]));
    var breakdownHtml = DATA.breakdown.map(function (b) {
      var w = b.amount > 0 ? Math.max(1.5, (b.amount / maxCat) * 100) : 0;
      return '<li>' +
        '<div class="bd-row"><span class="bd-dot dot-' + esc(b.key) + '"></span><strong>' + esc(b.label) + '</strong>' +
        '<span class="bd-count">' + num(b.count) + (b.count === 1 ? " item" : " items") + '</span>' +
        '<span class="bd-amt mono">' + rs(b.amount) + '</span></div>' +
        '<div class="bd-bar" aria-hidden="true"><span style="width:' + w.toFixed(1) + '%"></span></div>' +
        '<p class="bd-note">' + esc(b.note) + '</p>' +
        '</li>';
    }).join("\n");

    var flowSteps = [
      { label: "COD value dispatched", value: kpis.cod_dispatched },
      { label: "Expected net from couriers", value: kpis.expected_net, delta: kpis.cod_dispatched - kpis.expected_net, deltaLabel: "delivery + COD fees & return handling" },
      { label: "Settled in statements", value: kpis.settled_in_statements, delta: kpis.expected_net - kpis.settled_in_statements, deltaLabel: "flagged variances" },
      { label: "Credited to bank", value: kpis.credited_to_bank, delta: kpis.settled_in_statements - kpis.credited_to_bank, deltaLabel: "awaiting credit + batch shortfall" }
    ];
    var maxFlow = Math.max(kpis.cod_dispatched, 1);
    var flowHtml = flowSteps.map(function (f) {
      var w = Math.max(4, (f.value / maxFlow) * 100);
      return '<li class="flow-item">' +
        '<div class="flow-top"><span class="flow-label">' + esc(f.label) + '</span><span class="flow-val mono">' + rs(f.value) + '</span></div>' +
        '<div class="flow-bar" aria-hidden="true"><span style="width:' + w.toFixed(1) + '%"></span></div>' +
        (f.delta ? '<p class="flow-delta">\u2212 ' + rs(f.delta) + ' <span>' + esc(f.deltaLabel) + '</span></p>' : "") +
        '</li>';
    }).join("\n");

    var actionsHtml = DATA.insights.map(function (ins, i) {
      var a = insightAction(ins);
      return '<li><button type="button" class="action-item"' + gotoAttrs(a) + '>' +
        '<span class="sev sev-' + esc(ins.tone) + '">' + (i + 1) + '</span>' +
        '<span class="action-body"><strong>' + esc(ins.title) + '</strong>' +
        '<span class="action-meta">' + num(ins.count) + (ins.count === 1 ? " item" : " items") + ' · ' + rs(ins.amount) + '</span></span>' +
        '<span class="action-arrow">' + icon("arrow-right") + '</span>' +
        '</button></li>';
    }).join("\n");

    var scoreHtml = DATA.courier_scorecard.map(function (c) {
      return '<tr>' +
        '<td><span class="courier-chip"><span class="courier-dot ' + courierClass(c.courier) + '"></span>' + esc(c.courier) + '</span>' +
        '<span class="cell-sub">' + num(c.consignments) + ' consignments · COD fee ' + rateTxt(c.contracted_cod_rate) + '</span></td>' +
        '<td class="num mono">' + rs(c.settled) + '</td>' +
        '<td class="num mono ' + (c.variance < -1 ? "neg" : c.variance > 1 ? "pos" : "") + '">' + signed(c.variance) + '</td>' +
        '<td class="num mono">' + num(c.flagged) + '</td>' +
        '<td class="num mono">' + rs(c.recoverable) + '</td>' +
        '<td class="num mono">' + esc(c.avg_days_to_bank) + ' d</td>' +
        '<td><span class="pill pill-' + (c.batches_flagged ? "warn" : "ok") + '">' + num(c.batches_matched) + '/' + num(c.batches) + ' matched</span></td>' +
        '</tr>';
    }).join("\n");

    var rateHtml = Object.keys(meta.rate_cards).map(function (name) {
      var rc = meta.rate_cards[name];
      return '<div class="method">' +
        '<div class="rate-top" style="display:flex;align-items:center;gap:8px;margin-bottom:10px">' +
        '<span class="courier-dot ' + courierClass(name) + '"></span><strong style="font-size:13px">' + esc(name) + '</strong>' +
        '<span class="muted small" style="margin-left:auto;font-size:10.5px">' + esc(rc.settlement_note || "") + '</span></div>' +
        '<dl class="rate-list" style="display:grid;gap:7px;font-size:11.8px">' +
        '<div style="display:flex;justify-content:space-between;gap:10px"><dt class="muted">Delivery fee, valley</dt><dd class="mono">' + rs(rc.delivery_fee.valley) + '</dd></div>' +
        '<div style="display:flex;justify-content:space-between;gap:10px"><dt class="muted">Delivery fee, outside</dt><dd class="mono">' + rs(rc.delivery_fee.outside) + '</dd></div>' +
        '<div style="display:flex;justify-content:space-between;gap:10px"><dt class="muted">COD fee</dt><dd class="mono">' + rateTxt(rc.cod_rate) + ' <span class="muted" style="font-family:var(--sans)">min ' + rs(rc.cod_min) + '</span></dd></div>' +
        '<div style="display:flex;justify-content:space-between;gap:10px"><dt class="muted">Return handling</dt><dd class="mono">' + rs(rc.return_fee) + '</dd></div>' +
        '</dl></div>';
    }).join("\n");

    el.innerHTML = [
      '<div class="view-head">',
      '  <div><h2 class="view-title">Every COD rupee, accounted for.</h2>',
      '  <p class="view-sub">Reconciliation for ' + num(kpis.consignments) + ' consignments across ' + meta.couriers.length + ' couriers. Expected cash comes from the rate card; the statement and the bank decide what actually arrived.</p></div>',
      '  <button type="button" class="btn btn-line" data-goto="variances" data-flagged="1">Open the variance list ' + icon("arrow-right") + '</button>',
      '</div>',
      '<div class="kpi-grid">' + kpiHtml + '</div>',
      '<div class="grid">',
      '  <div class="card col-5">',
      '    <div class="card-head"><div><p class="eyebrow">The leak, split</p><h2 class="card-title">Where the ' + rs(kpis.variance_flagged) + ' is stuck</h2></div></div>',
      '    <ul class="breakdown">' + breakdownHtml + '</ul>',
      '    <div class="bd-foot">' + rs(kpis.undercharged_info) + ' undercharged (informational, not netted) · awaiting credit shown separately</div>',
      '  </div>',
      '  <div class="card col-7">',
      '    <div class="card-head"><div><p class="eyebrow">Cash flow</p><h2 class="card-title">From order value to bank balance</h2></div>' +
      '    <span class="muted small mono" style="font-size:10.5px">' + fmtDate(meta.period.start) + ' – ' + fmtDate(meta.period.end) + '</span></div>',
      '    <ol class="flow-list">' + flowHtml + '</ol>',
      '  </div>',
      '</div>',
      '<div class="grid">',
      '  <div class="card col-5">',
      '    <div class="card-head"><div><p class="eyebrow">Priority queue</p><h2 class="card-title">What to chase first</h2></div></div>',
      '    <ol class="action-list">' + actionsHtml + '</ol>',
      '  </div>',
      '  <div class="card col-7">',
      '    <div class="card-head"><div><p class="eyebrow">Courier scorecard</p><h2 class="card-title">Who is holding your money</h2></div></div>',
      '    <div class="table-wrap"><table class="data-table score-table">',
      '      <thead><tr><th>Courier</th><th class="num">Settled</th><th class="num">Variance</th><th class="num">Flagged</th><th class="num">Recoverable</th><th class="num">Days to bank</th><th>Batches</th></tr></thead>',
      '      <tbody>' + scoreHtml + '</tbody>',
      '    </table></div>',
      '    <p class="table-note">Settled = cash remitted in statements. Variance = settled − expected net (after contracted fees). Batches: matched to the bank / total.</p>',
      '  </div>',
      '</div>',
      '<div class="card">',
      '  <div class="card-head"><div><p class="eyebrow">The rulebook</p><h2 class="card-title">Expected cash, per courier</h2></div><span class="src-chip">Illustrative rate cards</span></div>',
      '  <p class="method-formula" style="margin-bottom:14px">Expected net = COD collected − delivery fee (by zone) − COD fee (max of rate × COD and floor) − return fee (if RTO)</p>',
      '  <div class="method-grid">' + rateHtml + '</div>',
      '</div>'
    ].join("\n");
  }

  // =============================================================== VARIANCES
  function renderVariancesShell() {
    var el = $("#view-variances");
    if (!el) return;
    var opts = REASON_ORDER.filter(function (code) { return counts[code]; }).map(function (code) {
      return '<option value="' + esc(code) + '">' + esc(REASON_META_LABEL(code)) + ' (' + counts[code] + ')</option>';
    }).join("");
    el.innerHTML = [
      '<div class="view-head">',
      '  <div><h2 class="view-title">Every rupee, explained.</h2>',
      '  <p class="view-sub">Pick a row to see the expected-vs-statement maths, the cash custody chain and a ready-to-send dispute letter.</p></div>',
      '</div>',
      '<div class="toolbar card">',
      '  <div class="seg" role="group" aria-label="Filter by state">',
      '    <button type="button" class="seg-btn" data-flag-filter="flagged">Flagged <span class="seg-count">' + num(flaggedCount) + '</span></button>',
      '    <button type="button" class="seg-btn" data-flag-filter="all">All consignments <span class="seg-count">' + num(kpis.consignments) + '</span></button>',
      '  </div>',
      '  <div class="search"><span class="search-ico">' + icon("search") + '</span><input id="vSearch" type="search" placeholder="Search waybill, order, customer, city…" autocomplete="off" aria-label="Search consignments" /></div>',
      '  <select id="vCourier" aria-label="Filter by courier"><option value="all">All couriers</option>' + meta.couriers.map(function (c) { return '<option value="' + esc(c) + '">' + esc(c) + '</option>'; }).join("") + '</select>',
      '  <select id="vReason" aria-label="Filter by reason"><option value="all">All reasons</option>' + opts + '</select>',
      '  <select id="vSort" aria-label="Sort consignments"><option value="variance">Largest gaps first</option><option value="newest">Newest first</option><option value="waybill">Waybill A–Z</option></select>',
      '</div>',
      '<div id="varianceResults"></div>'
    ].join("\n");
  }

  function REASON_META_LABEL(code) {
    var labels = {
      short_collection: "Short collection", fee_overcharge: "Fee overcharge", duplicate_charge: "Duplicate charge",
      return_fee_overcharge: "Return fee overcharge", not_remitted: "Held — not remitted",
      missing_from_statement: "Missing from statement", fee_undercharge: "Undercharged",
      return_fee_undercharge: "Return fee undercharged", no_return_fee_billed: "Return fee not billed",
      unexplained: "Unexplained"
    };
    return labels[code] || code;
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
      '<td><span class="courier-chip"><span class="courier-dot ' + courierClass(r.courier) + '"></span>' + esc(r.courier) + '</span></td>' +
      '<td class="mono" style="font-size:11.5px;white-space:nowrap">' + fmtDate(evDate) + '</td>' +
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
      host.innerHTML = '<div class="card empty"><p><strong>No consignments match these filters.</strong></p><p style="margin-top:6px">Try clearing the search or switching to “All consignments”.</p></div>';
      return;
    }

    var tableRows = pageRows.map(varianceRowHtml).join("\n");
    host.innerHTML = [
      '<div class="card" style="padding-top:14px">',
      '  <div class="table-wrap">',
      '    <table class="data-table variance-table">',
      '      <thead><tr><th>Waybill</th><th>Customer &amp; order</th><th>Courier</th><th>Event date</th><th class="num">Expected</th><th class="num">Statement</th><th class="num">Variance</th><th>Reason</th></tr></thead>',
      '      <tbody>' + tableRows + '</tbody>',
      '    </table>',
      '  </div>',
      '  <div class="pager">',
      '    <span class="pager-info">Showing <strong>' + (start + 1) + '–' + Math.min(start + state.pageSize, total) + '</strong> of <strong>' + num(total) + '</strong> consignments</span>',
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

  function drawerHTML(r, aiOverride) {
    var tone = toneOf(r.primary);
    var hasLines = r.observed.lines > 0;
    var draft = (aiOverride && aiOverride.draft) ? aiOverride.draft : r.dispute;
    var sourceLabel = "template draft";
    if (aiOverride && aiOverride.source) {
      sourceLabel = String(aiOverride.source).indexOf("template") === 0
        ? "template fallback"
        : "local model · " + (aiOverride.model || aiOverride.source);
    }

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

    var timeline = (r.custody && r.custody.timeline || []).map(function (step) {
      return '<li class="tl-step tl-' + esc(step.state || "pending") + '">' +
        '<span class="tl-dot" aria-hidden="true"></span>' +
        '<div class="tl-body"><div class="tl-head"><strong>' + esc(step.label) + '</strong>' +
        '<span class="tl-date">' + (step.date ? esc(fmtDate(step.date)) : "pending") + '</span></div>' +
        '<p>' + esc(step.detail) + '</p></div></li>';
    }).join("");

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
        '  <div class="dispute-head"><h3 class="drawer-h">Dispute letter</h3><span class="src-chip" id="draftSource">' + esc(sourceLabel) + '</span></div>',
        '  <pre class="dispute-box" id="disputeText">' + esc(draft) + '</pre>',
        '  <div class="drawer-actions">',
        '    <button type="button" class="btn btn-dark btn-sm" data-action="copy-draft">' + icon("copy") + ' Copy letter</button>',
        '    <button type="button" class="btn btn-line btn-sm" data-action="ai-draft" data-waybill="' + esc(r.waybill) + '">' + icon("sparkle") + ' Draft with local AI</button>',
        '  </div>',
        '  <p class="mini-note">Drafted from the rate card and statement line. AI drafting runs on a local model (Ollama) and falls back to this template when none is available.</p>',
        '</div>'
      ].join("\n");
    } else {
      disputeBlock = '<div class="drawer-section"><div class="nothing"><span class="pill pill-ok">Matched</span><span>Nothing to dispute — this statement agrees with the contracted rate card.</span></div></div>';
    }

    return [
      closeX(),
      '<div class="drawer-inner">',
      '  <p class="drawer-eyebrow">' + esc(r.courier) + ' · ' + esc(r.waybill) + ' · ' + (r.status === "returned" ? "Returned" : "Delivered") + '</p>',
      '  <h2 class="drawer-title">' + esc(r.customer) + '</h2>',
      '  <p class="drawer-sub">' + esc(r.order_id) + ' · ' + esc(r.city) + ', ' + esc(r.district) + ' · ' + esc(r.items) + '</p>',
      '  <div class="drawer-badges">',
      '    <span class="pill pill-' + tone + '">' + esc(r.reason.label) + '</span>',
      (r.variance !== 0 ? '<span class="pill pill-neutral mono">' + signed(r.variance) + '</span>' : ""),
      '    <span class="pill pill-neutral">' + esc(r.source) + '</span>',
      '  </div>',
      '  <div class="drawer-section">',
      '    <h3 class="drawer-h">The maths</h3>',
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
      '    <p class="mini-note">Δ = statement − expected. A negative net Δ means money is owed to you. Expected values come from the ' + esc(r.courier) + ' rate card' + (r.batch_id ? ' · batch ' + esc(r.batch_id) : '') + '.</p>',
      '  </div>',
      '  <div class="drawer-section">',
      '    <h3 class="drawer-h">Why this is flagged</h3>',
      '    <div class="why why-' + tone + '"><span class="why-label">' + esc(r.reason.label) + '</span>' +
      '<p>' + esc(r.reason.note || "Statement matches the contracted rate card line for line.") + '</p>' + extraReasons + '</div>',
      '  </div>',
      '  <div class="drawer-section">',
      '    <h3 class="drawer-h">Custody chain</h3>',
      '    <ol class="timeline">' + timeline + '</ol>',
      (flags ? '<ul class="flag-list">' + flags + '</ul>' : ""),
      '  </div>',
      disputeBlock,
      '</div>'
    ].join("\n");
  }

  function openDrawer(waybill) {
    var r = DATA.consignments.filter(function (x) { return x.waybill === waybill; })[0];
    if (!r) return;
    state.currentWaybill = waybill;
    state.lastFocus = document.activeElement;
    var panel = $("#drawer"), overlay = $("#drawerOverlay");
    panel.innerHTML = drawerHTML(r, state.aiDispute[waybill]);
    overlay.hidden = false;
    document.body.classList.add("drawer-open");
    requestAnimationFrame(function () {
      overlay.classList.add("is-open");
      panel.classList.add("is-open");
      panel.setAttribute("aria-hidden", "false");
      var x = $(".drawer-x", panel);
      if (x) x.focus();
    });
  }

  function closeDrawer() {
    var panel = $("#drawer"), overlay = $("#drawerOverlay");
    if (!panel || !panel.classList.contains("is-open")) return;
    panel.classList.remove("is-open");
    panel.setAttribute("aria-hidden", "true");
    overlay.classList.remove("is-open");
    document.body.classList.remove("drawer-open");
    setTimeout(function () { overlay.hidden = true; }, 260);
    if (state.lastFocus && typeof state.lastFocus.focus === "function") {
      try { state.lastFocus.focus(); } catch (e) { /* noop */ }
    }
    state.currentWaybill = null;
  }

  function copyDraft() {
    var box = $("#disputeText");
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
      toast(ok ? "Dispute letter copied to clipboard" : "Copy blocked — select the letter text manually");
    }
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(function () { toast("Dispute letter copied to clipboard"); }, fallback);
    } else {
      fallback();
    }
  }

  function draftWithAI(waybill) {
    var btn = $('[data-action="ai-draft"]');
    var old = btn ? btn.innerHTML : "";
    function setBusy(busy) {
      if (!btn) return;
      btn.disabled = busy;
      btn.innerHTML = busy ? icon("sparkle") + " Drafting…" : old;
    }
    setBusy(true);
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, 35000);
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
      state.aiDispute[waybill] = j;
      var r = DATA.consignments.filter(function (x) { return x.waybill === waybill; })[0];
      var panel = $("#drawer");
      if (panel && state.currentWaybill === waybill && r) {
        panel.innerHTML = drawerHTML(r, j);
      }
      var src = String(j.source || "template");
      if (src.indexOf("template") === 0) toast("Local model unavailable — deterministic template draft shown");
      else toast("Dispute letter drafted with local model (" + (j.model || src) + ")");
    }).catch(function () {
      clearTimeout(timer);
      setBusy(false);
      toast("Local model API not reachable here — keeping the template draft");
    });
  }

  // ================================================================ BATCHES
  function batchDetailHtml(b) {
    var credits = b.credits.length
      ? b.credits.map(function (c) {
          return '<div class="credit-line"><span class="mono">' + esc(c.credit_id) + '</span><span>' + fmtDate(c.credit_date) + '</span><span>' + esc(c.bank) + '</span><span class="mono" style="margin-left:auto">' + rs(c.amount) + '</span>' +
            (c.mode === "lump_sum" ? '<span class="pill pill-info">lump-sum allocation</span>' : "") + '</div>';
        }).join("")
      : '<p class="muted small">No bank credit has reached the bank for this statement yet.</p>';
    var flags = b.flags.length
      ? '<ul class="flag-list">' + b.flags.map(function (f) { return '<li>' + icon("clock") + '<span>' + esc(f) + '</span></li>'; }).join("") + '</ul>'
      : '<p class="small ok-text" style="display:flex;align-items:center;gap:6px;margin-top:8px">' + '<span style="width:14px;height:14px;display:inline-block">' + icon("check") + '</span> No flags — statement credited in full.</p>';
    return '<div class="batch-detail">' +
      '<div><p class="eyebrow">Bank credit' + (b.credits.length > 1 ? 's' : '') + '</p>' + credits +
      '<p class="mini-note">' + esc(b.credits[0] ? b.credits[0].narration : "—") + '</p></div>' +
      '<div><p class="eyebrow">Statement health</p>' +
      '<p class="small">Period ' + fmtDate(b.period_start) + ' – ' + fmtDate(b.period_end) + ' · ' + num(b.lines_count) + ' lines · ' + num(b.consignment_count) + ' consignments</p>' +
      '<p class="small" style="margin-top:5px">Sum of lines <span class="mono">' + rs(b.verified_total) + '</span> ' +
      (b.statement_mismatch ? '<span class="pill pill-bad">statement total mismatch</span>' : '<span class="pill pill-ok">ties to statement</span>') + '</p>' +
      flags + '</div></div>';
  }

  function renderBatches() {
    var el = $("#view-batches");
    if (!el) return;
    var bs = DATA.batches;
    var matched = bs.filter(function (b) { return b.status === "matched"; });
    var shortfall = bs.filter(function (b) { return b.status === "shortfall"; });
    var awaiting = bs.filter(function (b) { return b.status === "awaiting_credit"; });
    var pendingAmt = awaiting.reduce(function (s, b) { return s + b.statement_total; }, 0);
    var shortAmt = shortfall.reduce(function (s, b) { return s + Math.abs(b.variance); }, 0);

    var rows = bs.slice().sort(function (a, b) { return b.statement_date.localeCompare(a.statement_date); }).map(function (b) {
      var st = BATCH_STATUS[b.status] || { tone: "info", label: b.status };
      var expanded = state.expandedBatch === b.batch_id;
      var gapCls = b.variance < -1 ? "neg" : b.variance > 1 ? "pos" : "";
      var hasCredit = b.credits && b.credits.length > 0;
      return '<tr class="clickable" data-batch="' + esc(b.batch_id) + '" tabindex="0" role="button" aria-expanded="' + (expanded ? "true" : "false") + '">' +
        '<td><span class="wb mono" style="font-size:11.8px">' + esc(b.batch_id) + '</span><span class="cell-sub">' + num(b.lines_count) + ' lines · ' + num(b.consignment_count) + ' consignments</span></td>' +
        '<td><span class="courier-chip"><span class="courier-dot ' + courierClass(b.courier) + '"></span>' + esc(b.courier) + '</span></td>' +
        '<td class="mono" style="font-size:11.5px;white-space:nowrap">' + fmtDate(b.statement_date) + '</td>' +
        '<td class="num mono">' + rs(b.statement_total) + '</td>' +
        '<td class="num mono">' + (hasCredit ? rs(b.credited_total) : "—") + '</td>' +
        '<td class="num mono ' + gapCls + '" style="font-weight:600">' + (hasCredit && Math.abs(b.variance) > 1 ? signed(b.variance) : "—") + '</td>' +
        '<td><span class="pill pill-' + st.tone + '">' + esc(st.label) + '</span></td>' +
        '</tr>' +
        (expanded ? '<tr class="detail-row"><td colspan="7">' + batchDetailHtml(b) + '</td></tr>' : "");
    }).join("\n");

    var lumpHtml = (DATA.lump_matches || []).map(function (lm) {
      return '<div class="card lump-card">' +
        '<div class="lump-icon" aria-hidden="true">' + icon("sparkle") + '</div>' +
        '<div><p class="eyebrow">Lump-sum credit, auto-matched</p>' +
        '<h3>' + esc(lm.narration) + ' → ' + lm.batches.length + ' settlement batches</h3>' +
        '<p>Bank credit <strong class="mono">' + esc(lm.credit_id) + '</strong> of <strong class="mono">' + rs(lm.amount) + '</strong> (' + fmtDate(lm.credit_date) + ', ' + esc(lm.bank) + ') arrived with no batch reference. Baki searched the open statements and found the exact combination: ' +
        lm.batches.map(function (b) { return '<button type="button" class="chip-btn mono" data-batch-jump="' + esc(b) + '">' + esc(b) + '</button>'; }).join(" + ") +
        ' = <span class="mono">' + rs(lm.amount) + '</span>. No manual guesswork, no unmatched suspense.</p></div></div>';
    }).join("\n");

    var unmatched = (DATA.unmatched_credits || []);
    var unmatchedHtml = unmatched.length
      ? '<div class="card" style="margin-bottom:15px;border-left:3px solid var(--crimson)"><p class="eyebrow">Unmatched bank credits</p>' +
        unmatched.map(function (u) { return '<p class="small"><strong class="mono">' + esc(u.credit_id) + '</strong> · ' + rs(u.amount) + ' · ' + esc(u.narration) + ' — ' + esc(u.reason) + '</p>'; }).join("") + '</div>'
      : "";

    el.innerHTML = [
      '<div class="view-head">',
      '  <div><h2 class="view-title">Statements vs the bank.</h2>',
      '  <p class="view-sub">A batch can be right per consignment and still arrive short. Baki ties each statement to the bank credit that paid it — and chases the gap when they disagree.</p></div>',
      '</div>',
      '<div class="stat-row">',
      '  <div class="stat"><span class="kpi-label">Settlement batches</span><div class="stat-value">' + num(bs.length) + '</div><div class="stat-sub">Across ' + meta.couriers.length + ' couriers · weekly cycles</div></div>',
      '  <div class="stat tone-ok"><span class="kpi-label">Reconciled to bank</span><div class="stat-value">' + num(matched.length) + '</div><div class="stat-sub">' + pct(matched.length / (bs.length || 1)) + ' of batches match to the rupee</div></div>',
      '  <div class="stat tone-bad"><span class="kpi-label">Shortfall</span><div class="stat-value">' + (shortfall.length ? rs(shortAmt) : "—") + '</div><div class="stat-sub">' + shortfall.length + ' batch' + (shortfall.length === 1 ? "" : "es") + ' credited short of its statement</div></div>',
      '  <div class="stat tone-warn"><span class="kpi-label">Awaiting credit</span><div class="stat-value">' + (awaiting.length ? rs(pendingAmt) : "—") + '</div><div class="stat-sub">' + awaiting.length + ' statement' + (awaiting.length === 1 ? "" : "s") + ' not yet in the bank</div></div>',
      '</div>',
      lumpHtml,
      unmatchedHtml,
      '<div class="card" style="padding-top:14px">',
      '  <div class="table-wrap"><table class="data-table batch-table">',
      '    <thead><tr><th>Batch</th><th>Courier</th><th>Statement date</th><th class="num">Statement total</th><th class="num">Bank credited</th><th class="num">Gap</th><th>Status</th></tr></thead>',
      '    <tbody>' + rows + '</tbody>',
      '  </table></div>',
      '  <p class="table-note">Click any batch to see its bank credit(s), narration and health checks. Red gap = credited below statement total.</p>',
      '</div>'
    ].join("\n");
  }

  function toggleBatch(batchId) {
    state.expandedBatch = state.expandedBatch === batchId ? null : batchId;
    renderBatches();
    if (state.expandedBatch) {
      var row = $$("tr[data-batch]").filter(function (r) { return r.dataset.batch === batchId; })[0];
      if (row && row.scrollIntoView) row.scrollIntoView({ block: "nearest" });
    }
  }

  function scrollToBatch(batchId) {
    var row = $$("tr[data-batch]").filter(function (r) { return r.dataset.batch === batchId; })[0];
    if (row && row.scrollIntoView) row.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  // =============================================================== INSIGHTS
  function templateBriefing() {
    var k = kpis;
    var top = DATA.insights.slice().sort(function (a, b) { return b.amount - a.amount; })[0];
    var parts = [];
    parts.push("Across " + num(k.consignments) + " consignments (" + num(k.delivered) + " delivered, " + num(k.returned) + " returned), expected net cash from couriers is " + rs(k.expected_net) + " and " + rs(k.settled_in_statements) + " was settled in statements — " + rs(k.variance_flagged) + " is flagged across " + num(k.flagged_items) + " items.");
    parts.push("Of that, " + rs(k.recoverable) + " is billing errors recoverable with the rate card attached, " + rs(k.collection_gaps) + " is cash collected short at the door, and " + rs(k.missing_cash) + " is simply not remitted.");
    parts.push("Baki matched " + num(k.matched) + " consignments automatically (" + pct(k.match_rate) + ") and the average journey from doorstep to bank is " + k.avg_days_to_bank + " days.");
    if (top) parts.push("Biggest single issue: " + top.title + " (" + rs(top.amount) + ").");
    parts.push("Next: send dispute letters for the " + rs(k.recoverable) + " of billing errors, chase the " + rs(k.awaiting_credit) + " awaiting bank credit, and escalate the " + num(k.aging_no_statement) + " consignments that never entered a statement.");
    return parts.join(" ");
  }

  function insightCardHtml(ins, idx) {
    var a = insightAction(ins);
    var extra = "";
    if (ins.kind === "systematic_rate_drift" && ins.detail) {
      var eff = ins.detail.effective_rate || 0;
      var con = ins.detail.contracted_rate || 0;
      var maxR = Math.max(eff, con, 0.001);
      extra = '<div class="rate-compare">' +
        '<div class="rate-row"><span>Contracted</span><div class="track"><span style="width:' + ((con / maxR) * 100).toFixed(1) + '%"></span></div><span class="mono">' + pct(con, 2) + '</span></div>' +
        '<div class="rate-row is-over"><span>Actually billed</span><div class="track"><span style="width:' + ((eff / maxR) * 100).toFixed(1) + '%"></span></div><span class="mono">' + pct(eff, 2) + '</span></div>' +
        '</div>' +
        (ins.detail.sample_waybills && ins.detail.sample_waybills.length
          ? '<div class="sample-chips"><span>Sample:</span>' + ins.detail.sample_waybills.map(function (w) {
              return '<button type="button" class="sample-chip" data-waybill="' + esc(w) + '">' + esc(w) + '</button>';
            }).join("") + '</div>'
          : "");
    }
    return '<article class="insight tone-' + esc(ins.tone) + '">' +
      '<div class="insight-kicker"><span class="insight-kind">' + esc(KIND_LABEL[ins.kind] || "Finding") + ' · ' + num(ins.count) + ' item' + (ins.count === 1 ? "" : "s") + '</span>' +
      '<span class="insight-amount">' + rs(ins.amount) + '</span></div>' +
      '<h3 class="insight-title">' + esc(ins.title) + '</h3>' +
      extra +
      '<p class="insight-text">' + esc(ins.text) + '</p>' +
      '<div class="insight-foot"><button type="button" class="link-btn"' + gotoAttrs(a) + '>' + esc(a.label) + ' →</button>' +
      (ins.detail && ins.detail.date_from ? '<span class="muted small" style="font-size:10.5px">' + fmtDate(ins.detail.date_from) + ' – ' + fmtDate(ins.detail.date_to) + '</span>' : "") +
      '</div></article>';
  }

  function agingHtml() {
    var a = DATA.aging || { no_statement: [], on_hold: [] };
    if (!a.no_statement.length && !a.on_hold.length) return "";
    var all = a.no_statement.concat(a.on_hold);
    var maxDays = Math.max.apply(null, all.map(function (x) { return x.days_outstanding; }).concat([1]));
    function list(items) {
      if (!items.length) return '<p class="muted small" style="padding:8px 4px">Nothing here — every delivered consignment is accounted for.</p>';
      return items.map(function (x) {
        return '<li><button type="button" class="aging-row" data-waybill="' + esc(x.waybill) + '">' +
          '<span class="aging-main"><strong class="mono">' + esc(x.waybill) + '</strong>' +
          '<span class="cell-sub">' + esc(x.customer) + ' · ' + esc(x.city) + ' · delivered ' + fmtDate(x.delivered_date) + '</span></span>' +
          '<span class="aging-bar" aria-hidden="true"><span style="width:' + Math.max(8, (x.days_outstanding / maxDays) * 100).toFixed(1) + '%"></span></span>' +
          '<span class="aging-days mono">' + x.days_outstanding + ' d</span>' +
          '<span class="aging-amt mono">' + rs(x.amount) + '</span>' +
          '</button></li>';
      }).join("");
    }
    return '<div class="aging-grid">' +
      '<div class="card"><div class="card-head"><div><p class="eyebrow">Aging · never in a statement</p><h3 class="card-title">Delivered, then vanished</h3></div></div><ul class="aging-list">' + list(a.no_statement) + '</ul></div>' +
      '<div class="card"><div class="card-head"><div><p class="eyebrow">Aging · marked on hold</p><h3 class="card-title">“Under verification” forever</h3></div></div><ul class="aging-list">' + list(a.on_hold) + '</ul></div>' +
      '</div>';
  }

  function methodHtml() {
    var rules = REASON_ORDER.filter(function (c) { return REASON_BLURB[c]; }).map(function (code) {
      return '<li><strong>' + esc(REASON_META_LABEL(code)) + '</strong> — ' + esc(REASON_BLURB[code]) + '</li>';
    }).join("");
    return '<div class="method-grid">' +
      '<div class="card method"><h3>Expected cash</h3><div class="method-formula">net = COD − delivery fee − max(rate × COD, floor) − return fee</div>' +
      '<p>Every consignment gets an expected net figure from the courier’s rate card before any statement is read. Delivered orders expect cash; returned orders expect only the return-handling fee.</p></div>' +
      '<div class="card method"><h3>Variance rules</h3><ul>' + rules + '</ul></div>' +
      '<div class="card method"><h3>Batch ↔ bank matching</h3><p>Credits whose narration names a batch are linked directly. Lump-sum credits with no reference are matched by searching open batches for the exact combination that sums to the credit amount (subset-sum, up to three batches). Shortfalls and overdue credits become batch flags.</p>' +
      '<p style="margin-top:8px">Custody thresholds: flag cash held &gt; 7 days before a statement, bank credit &gt; 3 days after a statement, or a statement uncredited after 3 days.</p></div>' +
      '<div class="card method"><h3>AI, kept local</h3><p>Dispute drafting and the weekly briefing call a local Ollama model when one is running (<span class="mono">qwen2.5:0.5b</span> by default). If no model answers, Baki falls back to deterministic templates built from the same figures — nothing leaves the machine either way.</p>' +
      '<p style="margin-top:8px">All figures in this dashboard are synthetic and illustrative.</p></div>' +
      '</div>';
  }

  function renderInsights() {
    var el = $("#view-insights");
    if (!el) return;
    var brief = state.aiBriefing || templateBriefing();
    var srcLabel = state.aiBriefingSource || "template · computed in browser";
    el.innerHTML = [
      '<div class="view-head">',
      '  <div><h2 class="view-title">Patterns worth money.</h2>',
      '  <p class="view-sub">Per-consignment checks catch leaks. Patterns — fee drift, unexplained holds, aging cash — are where the recoveries live.</p></div>',
      '</div>',
      '<div class="card briefing">',
      '  <div class="briefing-head"><div><p class="eyebrow">Weekly briefing</p><h3>Six sentences your accountant would charge for</h3></div>',
      '  <div class="briefing-actions"><span class="src-chip">' + esc(srcLabel) + '</span>',
      '  <button type="button" class="btn btn-dark btn-sm" id="briefBtn"' + (state.briefLoading ? " disabled" : "") + '>' + icon("sparkle") + ' ' + (state.briefLoading ? "Thinking…" : "Regenerate with local model") + '</button></div></div>',
      '  <p class="briefing-text" id="briefingText">' + esc(brief) + '</p>',
      '  <p class="mini-note">Tries the local Ollama model first; falls back to this deterministic briefing when none is running. No cloud calls.</p>',
      '</div>',
      '<div class="insight-grid">' + DATA.insights.map(insightCardHtml).join("\n") + '</div>',
      agingHtml(),
      '<div class="view-head" style="margin-top:22px"><div><h2 class="view-title" style="font-size:1.5rem">How Baki thinks</h2></div></div>',
      methodHtml()
    ].join("\n");
  }

  function briefWithModel() {
    if (state.briefLoading) return;
    state.briefLoading = true;
    renderInsights();
    var finished = false;
    function done() {
      if (finished) return;
      finished = true;
      state.briefLoading = false;
      renderInsights();
    }
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, 45000);
    fetch(API_BASE + "/api/ai/briefing", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: "{}", signal: ctrl.signal
    }).then(function (res) {
      if (!res.ok) throw new Error("HTTP " + res.status);
      return res.json();
    }).then(function (j) {
      clearTimeout(timer);
      if (j && j.text) {
        var src = String(j.source || "template");
        var isTemplate = src.indexOf("template") === 0;
        state.aiBriefing = j.text;
        state.aiBriefingSource = isTemplate ? "template · local model unavailable" : src;
        done();
        toast(isTemplate ? "Local model unavailable — deterministic briefing shown" : "Briefing generated with " + src);
      } else {
        throw new Error("empty");
      }
    }).catch(function () {
      clearTimeout(timer);
      done();
      toast("Local model API not reachable here — deterministic briefing shown");
    });
  }

  // ==================================================================== TABS
  var TAB_META = {
    overview: { title: "Overview" },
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
      if (el.dataset.batchTarget) state.expandedBatch = el.dataset.batchTarget;
      setTab("batches");
      renderBatches();
      if (el.dataset.batchTarget) setTimeout(function () { scrollToBatch(el.dataset.batchTarget); }, 80);
    } else {
      setTab(tab);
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

    var briefBtn = t.closest("#briefBtn");
    if (briefBtn) { briefWithModel(); return; }

    var copyBtn = t.closest('[data-action="copy-draft"]');
    if (copyBtn) { copyDraft(); return; }

    var aiBtn = t.closest('[data-action="ai-draft"]');
    if (aiBtn) { draftWithAI(aiBtn.dataset.waybill); return; }

    var closeBtn = t.closest("[data-drawer-close]");
    if (closeBtn || t.id === "drawerOverlay") { closeDrawer(); return; }

    var batchJump = t.closest("[data-batch-jump]");
    if (batchJump) {
      state.expandedBatch = batchJump.dataset.batchJump;
      setTab("batches");
      renderBatches();
      setTimeout(function () { scrollToBatch(batchJump.dataset.batchJump); }, 80);
      return;
    }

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

    var batchRow = t.closest("tr[data-batch]");
    if (batchRow) { toggleBatch(batchRow.dataset.batch); return; }
  });

  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") { closeDrawer(); return; }
    if (e.key === "Enter" || e.key === " ") {
      var t = e.target;
      if (t instanceof Element && t.matches && t.matches("tr[data-waybill], tr[data-batch]")) {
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
    var period = $("#periodText");
    if (period) period.textContent = fmtDate(meta.period.start) + " – " + fmtDate(meta.period.end) + " · " + num(kpis.consignments) + " consignments";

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
        briefWithModel();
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
