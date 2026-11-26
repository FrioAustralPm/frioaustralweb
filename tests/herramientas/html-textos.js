/* Lee el HTML del sitio (sin dependencias) y encuentra los textos visibles que el equipo puede editar.
   Lo usan la herramienta que marca los textos (marcar-textos.js) y las pruebas (tests/textos.test.js).
   Reglas (las mismas que aplica assets/fa-textos-aplicar.js en el navegador):
   - Un texto editable es un elemento con texto propio cuyos hijos son solo texto, <br> o elementos «en línea»
     sin hijos (b, em, span, a…). Esos hijos en línea se escriben en el panel entre asteriscos: *así*.
   - Hijos «fijos» (svg, img, aria-hidden o sin letras/números, como una flecha →) se conservan tal cual.
   - Si un elemento no tiene texto propio, se buscan los textos dentro de sus hijos. */
"use strict";

const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);
const RAW = new Set(["script", "style", "textarea", "title"]);
const SKIP = new Set(["head", "script", "style", "noscript", "svg", "template", "select", "option", "textarea", "video", "audio", "picture", "iframe", "canvas"]);
const FIXED_TAGS = new Set(["svg", "img", "picture", "video", "iframe", "canvas", "input"]);

const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0", middot: "·", copy: "©", rarr: "→", larr: "←", hellip: "…", ndash: "–", mdash: "—" };
function decode(s) {
  return String(s).replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (m, e) => {
    if (e[0] === "#") return String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
    return Object.prototype.hasOwnProperty.call(ENT, e.toLowerCase()) ? ENT[e.toLowerCase()] : m;
  });
}

function parseAttrs(raw) {
  const out = {};
  const re = /([^\s"'<>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let m;
  const inner = raw.replace(/^<[^\s>\/]+/, "").replace(/\/?>$/, "");
  while ((m = re.exec(inner))) out[m[1].toLowerCase()] = decode(m[2] != null ? m[2] : m[3] != null ? m[3] : m[4] != null ? m[4] : "");
  return out;
}

/** Árbol mínimo con posiciones en el texto original (para poder insertar atributos sin reescribir el HTML). */
function parse(html) {
  const root = { tag: "#root", attrs: {}, children: [], parent: null };
  let cur = root, i = 0;
  const n = html.length;
  const pushText = (s, a) => { if (s) cur.children.push({ tag: "#text", text: s, start: a, parent: cur }); };
  while (i < n) {
    const lt = html.indexOf("<", i);
    if (lt === -1) { pushText(html.slice(i), i); break; }
    if (lt > i) pushText(html.slice(i, lt), i);
    if (html.startsWith("<!--", lt)) { const e = html.indexOf("-->", lt + 4); i = e === -1 ? n : e + 3; continue; }
    if (html[lt + 1] === "!" || html[lt + 1] === "?") { const e = html.indexOf(">", lt); i = e === -1 ? n : e + 1; continue; }
    if (html[lt + 1] === "/") {
      const e = html.indexOf(">", lt);
      const tag = html.slice(lt + 2, e).trim().toLowerCase();
      let p = cur;
      while (p && p.tag !== tag) p = p.parent;
      if (p) { p.end = lt; p.endTagEnd = e + 1; cur = p.parent; }
      i = e + 1; continue;
    }
    const m = /^<([a-zA-Z][a-zA-Z0-9-]*)/.exec(html.slice(lt, lt + 40));
    if (!m) { pushText("<", lt); i = lt + 1; continue; }
    /* fin de la etiqueta respetando comillas */
    let j = lt + m[0].length, q = null;
    for (; j < n; j++) { const c = html[j]; if (q) { if (c === q) q = null; } else if (c === '"' || c === "'") q = c; else if (c === ">") break; }
    const raw = html.slice(lt, j + 1), tag = m[1].toLowerCase();
    const el = { tag, attrs: parseAttrs(raw), raw, start: lt, tagEnd: j + 1, children: [], parent: cur };
    cur.children.push(el);
    i = j + 1;
    if (VOID.has(tag) || raw.endsWith("/>")) continue;
    if (RAW.has(tag)) {
      const close = html.toLowerCase().indexOf("</" + tag, i);
      const e = close === -1 ? n : close;
      el.children.push({ tag: "#text", text: html.slice(i, e), start: i, parent: el });
      el.end = e; el.endTagEnd = html.indexOf(">", e) + 1; i = el.endTagEnd; continue;
    }
    cur = el;
  }
  return root;
}

const hasLetters = (s) => /[\p{L}\p{N}]/u.test(s);
const norm = (s) => decode(s).replace(/[\s\u00a0]+/g, " ");
function textOf(node) {
  if (node.tag === "#text") return node.text;
  if (SKIP.has(node.tag)) return "";
  return node.children.map(textOf).join("");
}
const isText = (c) => c.tag === "#text";
const blank = (c) => isText(c) && !norm(c.text).trim();

/** ¿Hijo fijo (se conserva, no se edita)? */
function isFixed(c) {
  if (isText(c)) return false;
  if (FIXED_TAGS.has(c.tag) || c.attrs["aria-hidden"] === "true" || c.tag === "br") return c.tag !== "br";
  return !hasLetters(norm(textOf(c)));
}
/** ¿Hijo en línea editable (sin hijos propios salvo texto)? */
function isInline(c) {
  if (isText(c) || c.tag === "br" || isFixed(c)) return false;
  if (SKIP.has(c.tag)) return false;
  return c.children.every((x) => isText(x));
}

/** Valor editable (formato del panel): texto, \n por <br>, *…* por cada hijo en línea. */
function valueOf(el) {
  let out = "";
  for (const c of el.children) {
    if (isText(c)) out += norm(c.text);
    else if (c.tag === "br") out += "\n";
    else if (isFixed(c)) continue;
    else out += "*" + norm(textOf(c)).trim() + "*";
  }
  return out.split("\n").map((l) => l.replace(/ +/g, " ").trim()).join("\n").trim();
}

/** Recorre el árbol y entrega los elementos con texto editable (o con horario), en orden. */
function candidates(root, opts) {
  const skip = (opts && opts.skip) || (() => false);
  const out = [];
  (function walk(el) {
    for (const c of el.children) {
      if (isText(c)) continue;
      if (SKIP.has(c.tag) || c.tag === "#root") continue;
      if (skip(c)) continue;
      const own = c.children.some((x) => isText(x) && hasLetters(norm(x.text)));
      const kids = c.children.filter((x) => !blank(x));
      const simple = kids.every((x) => isText(x) || x.tag === "br" || isFixed(x) || isInline(x));
      if (own && simple) {
        const v = valueOf(c);
        if (hasLetters(v)) out.push({ el: c, value: v });
        continue;
      }
      if (!own && kids.length && kids.every((x) => isText(x) || x.tag === "br" || isFixed(x))) continue;
      walk(c);
    }
  })(root);
  return out;
}

function closest(el, pred) { for (let p = el; p; p = p.parent) if (p.tag !== "#text" && pred(p)) return p; return null; }
const cls = (el) => " " + (el.attrs.class || "") + " ";
const hasCls = (el, c) => cls(el).includes(" " + c + " ");

module.exports = { parse, candidates, valueOf, textOf, norm, decode, closest, hasCls, isFixed, isInline, hasLetters };
