/**
 * Cifras del panel del equipo (Resumen, Mensajes, Accesos). Funciones puras: reciben filas ya leídas de la base.
 * Una persona con plan activo cuenta una sola vez, tenga o no cuenta en el sitio:
 *  - con cuenta: vale lo que dice su fila de subscribers (S.canAsk);
 *  - sin cuenta todavía (compró en Hotmart con otro correo o aún no se registra): vale su fila de plan_access.
 */
const plans = require("./plans");
const S = require("./subs");
const C = require("./content");

const DAY = 86400000;
const RANK = { basico: 1, pro: 2, premium: 3 };
const norm = (e) => String(e || "").trim().toLowerCase();

/** ¿La fila de plan_access está vigente? (mismo margen de 1 día que S.canAsk) */
function accessActive(r, now = new Date()) {
  return (r.status === "activa" || r.status === "cancelada_fin_periodo") && !!r.period_end && new Date(r.period_end).getTime() + DAY >= now.getTime();
}

function subscriberStats(subs, access, now = new Date()) {
  const byPlan = Object.fromEntries(C.PLAN_KEYS.map((k) => [k, 0]));
  let mrr = 0, problems = 0, active = 0, withoutPlan = 0;
  const counted = new Set(), accounts = new Set();
  for (const s of subs || []) {
    accounts.add(norm(s.email));
    if (S.canAsk(s, now)) {
      byPlan[s.plan] = (byPlan[s.plan] || 0) + 1; mrr += (plans.getPlan(s.plan) || {}).amount || 0; active++;
      counted.add(norm(s.email));
    } else if (!s.plan) withoutPlan++;
    if (["morosa", "pago_pendiente", "pendiente_tarjeta"].includes(s.status)) problems++;
  }
  /* Con plan en Hotmart pero sin fila de cuenta activa: el mejor plan vigente de cada correo. */
  const best = new Map();
  for (const r of access || []) {
    const e = norm(r.email);
    if (!e || counted.has(e) || !accessActive(r, now) || !RANK[r.plan]) continue;
    if (!best.has(e) || RANK[r.plan] > RANK[best.get(e)]) best.set(e, r.plan);
  }
  let withoutAccount = 0;
  for (const [e, plan] of best) {
    byPlan[plan]++; mrr += (plans.getPlan(plan) || {}).amount || 0; active++;
    if (!accounts.has(e)) withoutAccount++;
  }
  return { byPlan, problems, total: (subs || []).length, mrr, active, accounts: (subs || []).length, withoutPlan, withoutAccount };
}

/** rows: mensajes de clientes {user_id, read_by_team, created_at}. */
function messageStats(rows) {
  const all = rows || [];
  const unread = all.filter((m) => m.read_by_team === false);
  const writers = new Set(all.map((m) => m.user_id));
  const last = all.reduce((a, m) => (!a || String(m.created_at) > a ? String(m.created_at) : a), null);
  return { people: new Set(unread.map((m) => m.user_id)).size, messages: unread.length, total: all.length, writers: writers.size, lastAt: last };
}

/** Compras de Hotmart que no se pudieron asignar a un plan (sin plan o sin correo). Se agrupan por transacción. */
function reviewPurchases(events, registered) {
  const groups = new Map();
  for (const e of events || []) {
    if (e.outcome !== "unmapped" && e.outcome !== "no_email") continue;
    if (String(e.product_id) === "0") continue; /* avisos de prueba del botón «enviar prueba» de Hotmart */
    const key = e.transaction || e.event_id || e.id || `${e.email}|${e.received_at}`;
    const g = groups.get(key) || { transaction: e.transaction || null, email: e.email || null, productId: e.product_id || null, offerCode: e.offer_code || null,
      productName: e.product_name || null, price: e.price_value != null ? { value: Number(e.price_value), currency: e.price_currency || null } : null,
      outcome: e.outcome, events: [], firstAt: e.received_at, lastAt: e.received_at };
    g.events.push(e.event);
    if (String(e.received_at) < String(g.firstAt)) g.firstAt = e.received_at;
    if (String(e.received_at) > String(g.lastAt)) { g.lastAt = e.received_at; g.lastEvent = e.event; }
    if (!g.lastEvent) g.lastEvent = e.event;
    g.productName = g.productName || e.product_name || null;
    groups.set(key, g);
  }
  return [...groups.values()].map((g) => ({ ...g, hasAccount: !!g.email && registered.has(norm(g.email)) }))
    .sort((a, b) => String(b.lastAt).localeCompare(String(a.lastAt)));
}

module.exports = { subscriberStats, messageStats, reviewPurchases, accessActive };
