/**
 * POST /api/hotmart/webhook  — postback v2.0.0 de Hotmart.
 *  - Autenticación: header X-HOTMART-HOTTOK debe ser igual a la variable HOTMART_HOTTOK (401 si no coincide).
 *  - PURCHASE_APPROVED / PURCHASE_COMPLETE      → activa el plan del correo del comprador (con o sin cuenta).
 *  - PURCHASE_CANCELED / REFUNDED / CHARGEBACK  → desactiva el plan.
 *  - SUBSCRIPTION_CANCELLATION                  → el plan sigue hasta la fecha ya pagada (date_next_charge); si ya pasó, se desactiva.
 *  - Idempotente: el mismo evento (id) dos veces no cambia nada; un evento más antiguo que el último aplicado se ignora.
 *  - Todos los eventos quedan en la tabla hotmart_events. Responde 200 a todo lo que no sea error del servidor.
 */
const { readBody, send } = require("../_lib/http");
const { HttpError } = require("../_lib/supa");
const H = require("../_lib/hotmart");
const A = require("../_lib/access");
const X = require("../_lib/hotmart-apply");

function headerOf(req, name) {
  const h = req.headers || {};
  return h[name] || h[name.toLowerCase()] || "";
}

module.exports = async (req, res) => {
  try {
    if (req.method !== "POST") return send(res, 405, { ok: false, code: "method" });
    const expected = (process.env.HOTMART_HOTTOK || "").trim();
    if (!expected) {
      console.error("[hotmart] falta HOTMART_HOTTOK: se rechaza el evento");
      return send(res, 503, { ok: false, code: "not_configured" });
    }
    if (!H.hottokOk(headerOf(req, "x-hotmart-hottok"), expected)) return send(res, 401, { ok: false, code: "unauthorized" });

    const payload = await readBody(req);
    if (!payload || typeof payload !== "object" || !payload.event) throw new HttpError(400, "Evento no válido.", "bad_event");
    const ev = H.interpret(payload, process.env, await X.dbMap());

    if (await A.eventSeen(ev.eventId)) return send(res, 200, { ok: true, duplicate: true });
    const entry = await X.handleEvent(ev);
    if (entry.outcome === "applied" && ev.email) await A.applyAccess(ev.email);
    await X.saveEvent(entry, ev);
    send(res, 200, { ok: true, outcome: entry.outcome });
  } catch (err) {
    const status = err instanceof HttpError ? err.status : 500;
    if (status >= 500) console.error("[hotmart]", err && err.code, err && err.message);
    send(res, status, { ok: false, code: (err && err.code) || "error" });
  }
};
