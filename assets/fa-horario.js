/* Horario de atención del taller (Frío Austral). Lo usan el sitio (textos de horario y «Abierto/Cerrado»),
   el panel del equipo (editor de horario) y /api (validación). Sin dependencias.
   Formato guardado: { dias: { "0": [], "1": [["09:00","18:00"]], … "6": [] } }   (0 = domingo … 6 = sábado)
   Cada día: lista vacía = cerrado; uno o dos tramos [desde, hasta] en formato HH:MM.
   Si el equipo no ha cambiado el horario, se usa POR_DEFECTO (el mismo que estaba escrito en el sitio). */
(function (root) {
  "use strict";
  var ORDEN = [1, 2, 3, 4, 5, 6, 0];
  var CORTO = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
  var LARGO = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
  var POR_DEFECTO = { dias: { "0": [], "1": [["09:00", "18:00"]], "2": [["09:00", "18:00"]], "3": [["09:00", "18:00"]], "4": [["09:00", "18:00"]], "5": [["09:00", "18:00"]], "6": [] } };
  var HHMM = /^([01][0-9]|2[0-3]):([0-5][0-9])$/;

  /* Estilos de texto que ya usa el sitio (cada uno reproduce EXACTAMENTE el texto original con el horario por defecto). */
  var ESTILOS = {
    "corto": { dias: "corto", sep: " · ", rango: " a ", grupos: " · " },          /* Lun a Vie · 9:00 a 18:00 */
    "corto-b": { dias: "corto", sep: " · ", rango: " a ", grupos: " · ", b: 1 },  /* <b>Lun a Vie</b> · 9:00 a 18:00 */
    "largo": { dias: "largo", sep: ", ", rango: " a ", grupos: " · " },           /* Lunes a viernes, 9:00 a 18:00 */
    "ficha": { dias: "ficha", sep: " · ", rango: " – ", grupos: " · " },          /* Lunes a Viernes · 9:00 – 18:00 */
  };

  var cap = function (s) { return s.charAt(0).toUpperCase() + s.slice(1); };
  var hora = function (t) { return String(t).replace(/^0(\d)/, "$1"); };
  var aMin = function (t) { var m = HHMM.exec(String(t)); return m ? +m[1] * 60 + +m[2] : NaN; };

  function copia(h) { return JSON.parse(JSON.stringify(h)); }

  /** Valida y ordena un horario. Devuelve { ok: true, horario } o { ok: false, error }. */
  function normalizar(h) {
    if (!h || typeof h !== "object" || Array.isArray(h) || !h.dias || typeof h.dias !== "object" || Array.isArray(h.dias)) return { ok: false, error: "El horario no tiene el formato esperado." };
    var keys = Object.keys(h.dias);
    if (keys.some(function (k) { return !/^[0-6]$/.test(k); })) return { ok: false, error: "Hay un día que no existe en el horario." };
    var out = { dias: {} };
    for (var d = 0; d < 7; d++) {
      var tr = h.dias[String(d)] == null ? [] : h.dias[String(d)];
      if (!Array.isArray(tr) || tr.length > 2) return { ok: false, error: "Cada día puede tener como máximo dos tramos de horario." };
      var lista = [];
      for (var i = 0; i < tr.length; i++) {
        var r = tr[i];
        if (!Array.isArray(r) || r.length !== 2 || !HHMM.test(String(r[0])) || !HHMM.test(String(r[1]))) return { ok: false, error: "Revisa las horas del " + LARGO[d] + ": usa el formato 09:00." };
        if (aMin(r[0]) >= aMin(r[1])) return { ok: false, error: "El " + LARGO[d] + ": la hora de cierre debe ser después de la de apertura." };
        lista.push([String(r[0]), String(r[1])]);
      }
      lista.sort(function (a, b) { return aMin(a[0]) - aMin(b[0]); });
      if (lista.length === 2 && aMin(lista[1][0]) < aMin(lista[0][1])) return { ok: false, error: "El " + LARGO[d] + ": los dos tramos se cruzan." };
      out.dias[String(d)] = lista;
    }
    return { ok: true, horario: out };
  }

  function nombreDias(desde, hasta, n, estilo) {
    var e = ESTILOS[estilo] || ESTILOS.corto;
    var nom = function (d) { return e.dias === "corto" ? CORTO[d] : e.dias === "ficha" ? cap(LARGO[d]) : LARGO[d]; };
    var t = n === 1 ? nom(desde) : nom(desde) + (n === 2 ? " y " : " a ") + nom(hasta);
    return e.dias === "corto" ? t : cap(t.charAt(0)) + t.slice(1);
  }

  /** Grupos de días seguidos con el mismo horario: [{ dias: "Lun a Vie", horas: "9:00 a 18:00" }]. */
  function grupos(h, estilo) {
    var e = ESTILOS[estilo] || ESTILOS.corto, out = [], cur = null;
    var hs = function (tr) { return tr.map(function (r) { return hora(r[0]) + e.rango + hora(r[1]); }).join(" y "); };
    ORDEN.forEach(function (d) {
      var tr = (h.dias[String(d)] || []), k = JSON.stringify(tr);
      if (!tr.length) { cur = null; return; }
      if (cur && cur.k === k) { cur.hasta = d; cur.n++; return; }
      cur = { k: k, desde: d, hasta: d, n: 1, horas: hs(tr) };
      out.push(cur);
    });
    return out.map(function (g) { return { dias: nombreDias(g.desde, g.hasta, g.n, estilo), horas: g.horas }; });
  }

  /** Texto del horario en un estilo. Con *…* marca los días cuando el estilo los pone en negrita. */
  function texto(h, estilo) {
    var e = ESTILOS[estilo] || ESTILOS.corto, g = grupos(h, estilo);
    if (!g.length) return "Cerrado por ahora";
    return g.map(function (x) { return (e.b ? "*" + x.dias + "*" : x.dias) + e.sep + x.horas; }).join(e.grupos);
  }

  /** ¿Este texto del sitio es un horario? Devuelve el estilo que lo reproduce o "". */
  function estiloDe(valor) {
    for (var k in ESTILOS) if (texto(POR_DEFECTO, k) === valor) return k;
    return "";
  }

  /** Día (0-6) y minuto del día en Puerto Montt (America/Santiago). */
  function ahoraChile(fecha) {
    var n = fecha || new Date();
    try {
      var p = {};
      new Intl.DateTimeFormat("en-US", { timeZone: "America/Santiago", weekday: "short", hour: "numeric", minute: "numeric", hour12: false }).formatToParts(n).forEach(function (x) { p[x.type] = x.value; });
      return { d: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday), min: (+p.hour % 24) * 60 + +p.minute };
    } catch (e) { return { d: n.getDay(), min: n.getHours() * 60 + n.getMinutes() }; }
  }

  /** ¿Está abierto ahora? y el texto de estado que usa el sitio. */
  function estado(h, ahora) {
    var a = ahora || ahoraChile(), hoy = h.dias[String(a.d)] || [];
    for (var i = 0; i < hoy.length; i++) if (a.min >= aMin(hoy[i][0]) && a.min < aMin(hoy[i][1])) return { abierto: true, texto: "Abierto ahora · por orden de llegada" };
    for (var j = 0; j < hoy.length; j++) if (aMin(hoy[j][0]) > a.min) return { abierto: false, texto: "Cerrado · abre hoy a las " + hora(hoy[j][0]) };
    for (var k = 1; k <= 7; k++) {
      var d = (a.d + k) % 7, tr = h.dias[String(d)] || [];
      if (!tr.length) continue;
      var cuando = k === 1 && hoy.length ? "mañana" : "el " + LARGO[d];
      return { abierto: false, texto: "Cerrado · abre " + cuando + " a las " + hora(tr[0][0]) };
    }
    return { abierto: false, texto: "Cerrado" };
  }

  /* Horario vigente en esta página (lo cambia assets/fa-textos-aplicar.js si el equipo guardó uno). */
  var actual = copia(POR_DEFECTO), oyentes = [];
  function usar(h) {
    var n = normalizar(h);
    if (!n.ok) return false;
    actual = n.horario;
    oyentes.slice().forEach(function (f) { try { f(actual); } catch (e) { /* sigue */ } });
    return true;
  }

  var api = {
    POR_DEFECTO: POR_DEFECTO, ESTILOS: ESTILOS, ORDEN: ORDEN, LARGO: LARGO, CORTO: CORTO,
    normalizar: normalizar, grupos: grupos, texto: texto, estiloDe: estiloDe, estado: estado, ahoraChile: ahoraChile, aMin: aMin, copia: copia,
    actual: function () { return actual; }, usar: usar, alCambiar: function (f) { oyentes.push(f); },
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.FA_HORARIO = api;
})(typeof window !== "undefined" ? window : globalThis);
