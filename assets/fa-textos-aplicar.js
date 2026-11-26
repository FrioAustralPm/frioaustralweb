/* Textos, horario y datos de contacto del sitio cambiados desde el panel del equipo (equipo.html › Páginas del sitio).
   Pide /api/account?action=site-texts y cambia SOLO lo que el equipo cambió:
   - [data-fa-t="<id>"]  textos (catálogo: assets/fa-textos.js).
   - [data-fa-hora="<estilo>"]  textos del horario, generados desde el horario guardado (assets/fa-horario.js).
   - teléfono y WhatsApp (enlaces tel: y wa.me y el número escrito) y la dirección (texto y enlaces del mapa).
   Fallback: si no hay cambios, la API falla o tarda más de 2,5 s, queda el HTML original tal cual.
   Seguridad: todo se pinta como TEXTO (textContent / createElement). Nunca se usa innerHTML.
   Lo que va entre asteriscos (*así*) toma el estilo de la parte resaltada original del mismo texto. */
(function (root) {
  "use strict";
  var MAX = 2000;
  var CONTACTO = { telTaller: "+56 9 8778 5601", waTaller: "+56 9 8778 5601", waCursos: "+56 9 6102 9188", direccion: "Augusto Goecke 296", ciudad: "Puerto Montt" };
  var FIJOS = { SVG: 1, IMG: 1, PICTURE: 1, VIDEO: 1, IFRAME: 1, CANVAS: 1, INPUT: 1 };
  var LETRAS = /[\p{L}\p{N}]/u;

  function limpiar(v) {
    return String(v == null ? "" : v).replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").slice(0, MAX);
  }
  var digitos = function (s) { return String(s || "").replace(/\D/g, ""); };

  /* Partes de una línea: [{t:"texto"|"resalte", v}] */
  function partes(linea) {
    var out = [], re = /\*([^*\n]+)\*/g, last = 0, m;
    while ((m = re.exec(linea))) {
      if (m.index > last) out.push({ t: "texto", v: linea.slice(last, m.index) });
      out.push({ t: "resalte", v: m[1] });
      last = m.index + m[0].length;
    }
    if (last < linea.length) out.push({ t: "texto", v: linea.slice(last) });
    return out;
  }

  function esFijo(n) {
    if (n.nodeType !== 1 || n.tagName === "BR") return false;
    return !!FIJOS[n.tagName.toUpperCase()] || n.getAttribute("aria-hidden") === "true" || !LETRAS.test(n.textContent || "");
  }
  var plantillas = typeof WeakMap !== "undefined" ? new WeakMap() : null;
  /* Lo que se conserva del elemento original: hijos fijos (íconos, flechas), espacios y el estilo de las partes resaltadas. */
  function plantilla(el) {
    if (plantillas && plantillas.has(el)) return plantillas.get(el);
    var kids = Array.prototype.slice.call(el.childNodes), contenido = function (n) { return (n.nodeType === 3 && /\S/.test(n.data)) || (n.nodeType === 1 && !esFijo(n)); };
    var i0 = kids.findIndex(contenido), i1 = -1;
    for (var i = kids.length - 1; i >= 0; i--) if (contenido(kids[i])) { i1 = i; break; }
    var t = {
      antes: kids.filter(function (n, i) { return esFijo(n) && (i0 === -1 || i < i0); }),
      despues: kids.filter(function (n, i) { return esFijo(n) && i0 !== -1 && i > i0; }),
      resaltes: kids.filter(function (n) { return n.nodeType === 1 && n.tagName !== "BR" && !esFijo(n); }).map(function (n) { return n.cloneNode(false); }),
      espIzq: i0 !== -1 && kids[i0].nodeType === 3 ? (/^\s+/.exec(kids[i0].data) || [""])[0].replace(/\s+/g, " ") : "",
      espDer: i1 !== -1 && kids[i1].nodeType === 3 ? (/\s+$/.exec(kids[i1].data) || [""])[0].replace(/\s+/g, " ") : "",
    };
    if (plantillas) plantillas.set(el, t);
    return t;
  }

  /** Pinta un valor (formato del panel) en un elemento, conservando íconos y el estilo de lo resaltado. */
  function aplicar(el, valor, doc) {
    var d = doc || el.ownerDocument, t = plantilla(el), v = limpiar(valor).trim();
    if (!v) return false;
    while (el.firstChild) el.removeChild(el.firstChild);
    t.antes.forEach(function (n) { el.appendChild(n); });
    if (t.espIzq) el.appendChild(d.createTextNode(t.espIzq));
    var k = 0;
    v.split("\n").forEach(function (linea, i) {
      if (i) el.appendChild(d.createElement("br"));
      partes(linea).forEach(function (p) {
        if (p.t === "resalte" && t.resaltes.length) {
          var c = t.resaltes[Math.min(k++, t.resaltes.length - 1)].cloneNode(false);
          c.textContent = p.v;
          el.appendChild(c);
        } else el.appendChild(d.createTextNode(p.t === "resalte" ? "*" + p.v + "*" : p.v));
      });
    });
    if (t.espDer) el.appendChild(d.createTextNode(t.espDer));
    t.despues.forEach(function (n) { el.appendChild(n); });
    return true;
  }

  function leerJson(s) { try { var o = JSON.parse(s); return o && typeof o === "object" && !Array.isArray(o) ? o : null; } catch (e) { return null; } }

  /** Datos de contacto vigentes (los guardados encima de los originales). */
  function contacto(items) {
    var o = (items && leerJson(items["ajustes.contacto"])) || {}, out = {};
    Object.keys(CONTACTO).forEach(function (k) { out[k] = typeof o[k] === "string" && o[k].trim() ? o[k].trim().slice(0, 120) : CONTACTO[k]; });
    return out;
  }

  function cambiarTexto(doc, de, a) {
    if (!de || de === a) return;
    var w = doc.createTreeWalker(doc.body, 4, null), n, lista = [];
    while ((n = w.nextNode())) if (n.data.indexOf(de) !== -1 && !/^(SCRIPT|STYLE|NOSCRIPT)$/.test(n.parentNode.nodeName)) lista.push(n);
    lista.forEach(function (x) {
      var enlace = x.parentNode.closest ? x.parentNode.closest("a[href]") : null, h = enlace ? enlace.getAttribute("href") : "";
      x.data = x.data.split(de).join(typeof a === "function" ? a(h) : a);
    });
  }

  function aplicarContacto(doc, c) {
    var D = CONTACTO, tel = digitos(c.telTaller), wa = digitos(c.waTaller), wc = digitos(c.waCursos);
    doc.querySelectorAll("a[href]").forEach(function (a) {
      var h = a.getAttribute("href");
      if (/^tel:/i.test(h) && digitos(h) === digitos(D.telTaller) && tel !== digitos(D.telTaller)) a.setAttribute("href", "tel:+" + tel);
      else if (/^https:\/\/wa\.me\/\d+/.test(h)) {
        var n = (/^https:\/\/wa\.me\/(\d+)/.exec(h) || [])[1];
        if (n === digitos(D.waTaller) && wa !== n) a.setAttribute("href", h.replace("wa.me/" + n, "wa.me/" + wa));
        else if (n === digitos(D.waCursos) && wc !== n) a.setAttribute("href", h.replace("wa.me/" + n, "wa.me/" + wc));
      }
    });
    /* número escrito: en un enlace de WhatsApp se usa el WhatsApp; en el resto, el teléfono del taller */
    if (c.telTaller !== D.telTaller || c.waTaller !== D.waTaller) cambiarTexto(doc, D.telTaller, function (h) { return /wa\.me/.test(h) ? c.waTaller : c.telTaller; });
    if (c.waCursos !== D.waCursos) cambiarTexto(doc, D.waCursos, c.waCursos);
    if (c.direccion !== D.direccion || c.ciudad !== D.ciudad) {
      cambiarTexto(doc, D.direccion, c.direccion);
      var q = encodeURIComponent(c.direccion + ", " + c.ciudad + ", Chile");
      doc.querySelectorAll('a[href^="https://www.google.com/maps"]').forEach(function (a) {
        a.setAttribute("href", /\/dir\//.test(a.getAttribute("href")) ? "https://www.google.com/maps/dir/?api=1&destination=" + q : "https://www.google.com/maps/search/?api=1&query=" + q);
      });
      doc.querySelectorAll('iframe[src*="maps"]').forEach(function (f) { f.setAttribute("src", "https://www.google.com/maps?q=" + q + "&z=16&output=embed"); });
    }
  }

  function pintarHorario(doc, h) {
    var HOR = root.FA_HORARIO;
    if (!HOR) return;
    doc.querySelectorAll("[data-fa-hora]").forEach(function (el) { aplicar(el, HOR.texto(h, el.getAttribute("data-fa-hora")), doc); });
  }

  /** Aplica todo lo guardado. Devuelve cuántos textos cambió. */
  function aplicarTodo(doc, items) {
    var n = 0, data = items && typeof items === "object" && !Array.isArray(items) ? items : {};
    doc.querySelectorAll("[data-fa-t]").forEach(function (el) {
      var id = el.getAttribute("data-fa-t");
      if (!Object.prototype.hasOwnProperty.call(data, id) || typeof data[id] !== "string") return;
      if (el.classList.contains("is-soon")) return;                /* botón «Próximamente» de un curso sin link */
      if (aplicar(el, data[id], doc)) { el.setAttribute("data-fa-cambiado", ""); n++; }
    });
    var HOR = root.FA_HORARIO, hj = leerJson(data["ajustes.horario"]);
    if (HOR && hj && HOR.usar(hj)) pintarHorario(doc, HOR.actual());
    aplicarContacto(doc, contacto(data));
    return n;
  }

  var api = { MAX: MAX, CONTACTO: CONTACTO, limpiar: limpiar, partes: partes, plantilla: plantilla, aplicar: aplicar, aplicarTodo: aplicarTodo, contacto: contacto, digitos: digitos };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.FA_TEXTOS_APLICAR = api;

  if (typeof document === "undefined" || typeof fetch === "undefined") return;
  var listo = fetch("/api/account?action=site-texts", { headers: { Accept: "application/json" } })
    .then(function (r) { return r.ok ? r.json() : { items: {} }; })
    .then(function (d) { return d && d.items && typeof d.items === "object" ? d.items : {}; })
    .catch(function () { return {}; });
  root.FA_TEXTOS_READY = Promise.race([listo, new Promise(function (ok) { setTimeout(function () { ok({}); }, 2500); })]);
  function go() { root.FA_TEXTOS_READY.then(function (items) { if (Object.keys(items).length) aplicarTodo(document, items); }); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", go); else go();
})(typeof window !== "undefined" ? window : globalThis);
