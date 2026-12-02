/**
 * Aplica un aviso de Hotmart a los accesos por plan (compartido por el webhook y por el panel del equipo,
 * que puede volver a procesar avisos «sin plan» cuando el equipo asigna el plan de un producto u oferta).
 */
const { rest, enc } = require("./supa");
const H = require("./hotmart");
const A = require("./access");

/** Mapeo producto/oferta → plan que el equipo asignó en el panel. Si la tabla aún no existe, queda vacío. */
async function dbMap() {
  try {
    const rows = await rest("hotmart_plan_map?select=code,plan&limit=500");
    return Object.fromEntries((rows || []).map((r) => [r.code, r.plan]));
  } catch (e) { return {}; }
}

async function handleEvent(ev) {
  const log = (outcome, detail) => ({
    event_id: ev.eventId, event: ev.event || "?", event_created_at: ev.createdAt ? ev.createdAt.toISOString() : null,
    email: ev.email, plan: ev.plan, product_id: ev.productId, offer_code: ev.offerCode, transaction: ev.transaction,
    outcome, detail: detail || null,
  });
  if (ev.action === "ignore") return log("ignored", "Evento sin efecto en los planes.");
  if (!ev.email) return log("no_email", "El evento no trae el correo del comprador.");
  if (!ev.plan) return log("unmapped", "El producto u oferta no corresponde a ningún plan (por ejemplo, un curso).");

  const existing = await A.getAccess(ev.email, ev.plan);
  const evAt = ev.createdAt || ev.approvedAt || new Date();
  if (existing && existing.last_event_at && evAt.getTime() < new Date(existing.last_event_at).getTime()) {
    return log("stale", "Llegó un evento más antiguo que el último aplicado.");
  }
  const now = new Date();
  const common = {
    last_event: ev.event, last_event_id: ev.eventId, last_event_at: evAt.toISOString(),
    hotmart_transaction: ev.transaction, hotmart_subscriber_code: ev.subscriberCode || (existing && existing.hotmart_subscriber_code) || null,
    hotmart_product_id: ev.productId, hotmart_offer_code: ev.offerCode, source: "hotmart",
  };
  if (ev.name) common.buyer_name = ev.name.slice(0, 120);

  if (ev.action === "grant" && ev.event === "PURCHASE_COMPLETE" && existing && existing.status !== "cancelada" && existing.period_end) {
    /* COMPLETE llega al terminar la garantía de una compra ya aprobada: confirma, no extiende ni reactiva. */
    await A.saveAccess(ev.email, ev.plan, common);
    return log("applied", "Compra completa: el plan ya estaba activo, sin cambios en la vigencia.");
  }
  if (ev.action === "grant") {
    let end = H.grantPeriodEnd(ev);
    if (existing && existing.period_end && existing.status !== "cancelada" && new Date(existing.period_end) > end) end = new Date(existing.period_end);
    await A.saveAccess(ev.email, ev.plan, {
      ...common, status: "activa", period_start: (ev.approvedAt || evAt).toISOString(), period_end: end.toISOString(),
    });
    return log("applied", `Plan activo hasta ${end.toISOString()}.`);
  }
  if (ev.action === "revoke") {
    await A.saveAccess(ev.email, ev.plan, { ...common, status: "cancelada", period_end: now.toISOString() });
    return log("applied", "Plan desactivado.");
  }
  /* cancel_at_end */
  if (ev.nextCharge && ev.nextCharge.getTime() > now.getTime()) {
    await A.saveAccess(ev.email, ev.plan, { ...common, status: "cancelada_fin_periodo", period_end: ev.nextCharge.toISOString() });
    return log("applied", `Cancelada: queda activo hasta ${ev.nextCharge.toISOString()}.`);
  }
  await A.saveAccess(ev.email, ev.plan, { ...common, status: "cancelada", period_end: now.toISOString() });
  return log("applied", "Cancelada: plan desactivado.");
}

/** Fila de hotmart_events: lo básico (siempre existe) + el detalle que agrega la migración 20261202120000. */
function eventRow(entry, ev) {
  return {
    ...entry,
    product_name: ev.productName || null,
    price_value: ev.price ? ev.price.value : null,
    price_currency: ev.price ? ev.price.currency : null,
    approved_at: ev.approvedAt ? ev.approvedAt.toISOString() : null,
    next_charge_at: ev.nextCharge ? ev.nextCharge.toISOString() : null,
    subscriber_code: ev.subscriberCode || null,
  };
}

/** Guarda el aviso; si la base todavía no tiene las columnas nuevas, guarda la versión básica (nunca se pierde un aviso). */
async function saveEvent(entry, ev) {
  try { await A.logEvent(eventRow(entry, ev)); }
  catch (e) { await A.logEvent(entry); }
}

const dateOrNull = (v) => (v ? new Date(v) : null);

/**
 * Vuelve a procesar, en orden, los avisos «sin plan» de un producto u oferta (code) después de asignarle un plan.
 * Usa solo lo que Hotmart ya mandó y quedó guardado; no inventa nada. Devuelve cuántos avisos cambiaron.
 */
async function replayUnmapped(code, extraMap) {
  const key = enc(code);
  const rows = (await rest(`hotmart_events?select=*&outcome=eq.unmapped&or=(product_id.eq.${key},offer_code.eq.${key})&limit=500`)) || [];
  rows.sort((a, b) => String(a.event_created_at || a.received_at).localeCompare(String(b.event_created_at || b.received_at)));
  const touched = new Set();
  let changed = 0;
  for (const r of rows) {
    const plan = extraMap[r.offer_code] || extraMap[r.product_id] || null;
    if (!plan || !r.email) continue;
    const ev = {
      eventId: r.event_id, event: r.event, action: H.classify(r.event), createdAt: dateOrNull(r.event_created_at || r.received_at),
      approvedAt: dateOrNull(r.approved_at), nextCharge: dateOrNull(r.next_charge_at), email: r.email, name: null, plan,
      productId: r.product_id, offerCode: r.offer_code, transaction: r.transaction, subscriberCode: r.subscriber_code,
    };
    const entry = await handleEvent(ev);
    await rest(`hotmart_events?id=eq.${enc(r.id)}`, { method: "PATCH", prefer: "return=minimal", body: { outcome: entry.outcome, plan, detail: entry.detail } });
    touched.add(r.email);
    changed++;
  }
  for (const email of touched) await A.applyAccess(email);
  return changed;
}

module.exports = { handleEvent, dbMap, saveEvent, replayUnmapped };
