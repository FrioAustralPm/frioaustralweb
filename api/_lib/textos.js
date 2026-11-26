/** Textos, horario y datos de contacto del sitio editables desde el panel (lógica pura, sin red).
 *  Catálogo de textos: assets/fa-textos.js · horario: assets/fa-horario.js · aplicación en el sitio: assets/fa-textos-aplicar.js */
const { HttpError } = require("./supa");
const FA_TEXTOS = require("../../assets/fa-textos.js");
const HOR = require("../../assets/fa-horario.js");
const AP = require("../../assets/fa-textos-aplicar.js");

const HORARIO = "ajustes.horario";
const CONTACTO = "ajustes.contacto";
const AJUSTES = [HORARIO, CONTACTO];
const TEL_RE = /^\+?[0-9][0-9 ]{7,19}$/;

const esClave = (id) => typeof id === "string" && (AJUSTES.includes(id) || !!FA_TEXTOS.por(id));

function limpiarTexto(v) {
  return String(v == null ? "" : v).replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").split("\n").map((l) => l.replace(/[ \t\u00a0]+/g, " ").trim()).join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

function validarContacto(o) {
  if (!o || typeof o !== "object" || Array.isArray(o)) throw new HttpError(400, "Los datos de contacto no tienen el formato esperado.", "bad_body");
  const out = {};
  for (const k of Object.keys(AP.CONTACTO)) {
    const v = String(o[k] == null ? AP.CONTACTO[k] : o[k]).replace(/[\u0000-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim();
    if (k === "telTaller" || k === "waTaller" || k === "waCursos") {
      if (!TEL_RE.test(v) || AP.digitos(v).length < 8 || AP.digitos(v).length > 15) throw new HttpError(400, "Escribe el número con código de país, por ejemplo +56 9 1234 5678.", "bad_phone");
    } else if (!v || v.length > 120) throw new HttpError(400, k === "direccion" ? "Escribe la dirección (hasta 120 letras)." : "Escribe la ciudad (hasta 120 letras).", "bad_text");
    out[k] = v;
  }
  return out;
}

/** Valida lo que se va a guardar. Devuelve { id, body } listo para la base, o { id, reset: true } si vuelve al original. */
function validar(id, body) {
  id = String(id == null ? "" : id);
  if (!esClave(id)) throw new HttpError(400, "Ese texto no existe en el sitio.", "bad_text_id");
  if (id === HORARIO) {
    const h = typeof body === "string" ? (() => { try { return JSON.parse(body); } catch (e) { return null; } })() : body;
    const n = HOR.normalizar(h);
    if (!n.ok) throw new HttpError(400, n.error, "bad_hours");
    if (JSON.stringify(n.horario) === JSON.stringify(HOR.POR_DEFECTO)) return { id, reset: true };
    return { id, body: JSON.stringify(n.horario) };
  }
  if (id === CONTACTO) {
    const o = typeof body === "string" ? (() => { try { return JSON.parse(body); } catch (e) { return null; } })() : body;
    const c = validarContacto(o);
    if (JSON.stringify(c) === JSON.stringify(AP.CONTACTO)) return { id, reset: true };
    return { id, body: JSON.stringify(c) };
  }
  if (typeof body !== "string") throw new HttpError(400, "Escribe el texto.", "bad_text");
  const t = limpiarTexto(body);
  if (!t) throw new HttpError(400, "El texto no puede quedar vacío. Si quieres el original, usa «Volver al texto original».", "empty_text");
  if (t.length > FA_TEXTOS.MAX) throw new HttpError(400, `El texto es muy largo (máximo ${FA_TEXTOS.MAX} letras).`, "too_long");
  if (t === FA_TEXTOS.por(id).d) return { id, reset: true };
  return { id, body: t };
}

/** Filas de la base -> { id: body } solo con claves que existen (lo demás se ignora). */
function publicos(rows) {
  const out = {};
  for (const r of rows || []) if (r && esClave(r.id) && typeof r.body === "string" && r.body) out[r.id] = r.body;
  return out;
}

module.exports = { HORARIO, CONTACTO, AJUSTES, esClave, validar, publicos, limpiarTexto, validarContacto };
