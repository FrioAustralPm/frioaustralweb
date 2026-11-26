#!/usr/bin/env node
/* Marca los textos visibles de las páginas públicas para que el equipo los edite desde el panel
   (equipo.html › Páginas del sitio › Textos) y genera el catálogo assets/fa-textos.js.

   Uso:  node tests/herramientas/marcar-textos.js           (marca y escribe)
         node tests/herramientas/marcar-textos.js --check   (solo verifica que todo esté al día; lo usa la prueba)

   - Solo AGREGA atributos (data-fa-t="<id>" en textos, data-fa-hora="<estilo>" en los horarios): el HTML se ve igual.
   - Es idempotente: los ids ya puestos se conservan (son las claves guardadas en la base de datos).
   - El menú, el menú del celular, el pie de página y la barra inferior del celular son iguales en todas las páginas:
     sus textos usan ids «comun.*», así un cambio se ve en todas.
   - El valor por defecto de cada texto es el que está hoy en el HTML. Si no hay cambio guardado, el sitio no cambia. */
"use strict";
const fs = require("fs");
const path = require("path");
const H = require("./html-textos");
const HOR = require("../../assets/fa-horario.js");

const ROOT = path.resolve(__dirname, "../..");
const PAGES = [
  { file: "index.html", slug: "inicio", nombre: "Inicio" },
  { file: "taller.html", slug: "taller", nombre: "Taller" },
  { file: "cursos.html", slug: "cursos", nombre: "Cursos" },
  { file: "tienda.html", slug: "tienda", nombre: "Tienda" },
  { file: "gratis.html", slug: "gratis", nombre: "Gratis" },
  { file: "comunidad.html", slug: "comunidad", nombre: "Comunidad" },
  { file: "planes.html", slug: "suscripcion", nombre: "Suscripción" },
];
const REGIONS = [
  { test: (e) => e.tag === "header" && H.hasCls(e, "nav"), key: "menu", nombre: "Menú superior (computador)" },
  { test: (e) => H.hasCls(e, "drawer"), key: "menucel", nombre: "Menú del celular" },
  { test: (e) => e.tag === "footer", key: "pie", nombre: "Pie de página" },
  { test: (e) => H.hasCls(e, "mbar"), key: "barra", nombre: "Botones fijos abajo (celular)" },
];
/* Nombres más claros para bloques sin título propio. */
const NOMBRES = {
  "inicio|Bloque «Recursos gratis»": "Accesos a Gratis, Comunidad y Tienda, y mapa del taller",
  "taller|Bloque «Cargas de refrigerante»": "Servicios y cómo atendemos",
  "cursos|Bloque «Formación en Aire Acondicionado Automotriz: Nivel Básico a Avanzado»": "Curso principal y curso profesional",
  "suscripcion|Bloque «Plan Aprendiz»": "Los tres planes",
  "tienda|Otros textos": "Final de la página",
  "gratis|Otros textos": "Final de la página",
};
const ACADEMIA = /^(academia|ingresar|mi-academia|leccion|certificado)\.html/i;

/* Elementos que NO se editan como texto: los pinta el código (precios del plan, estado abierto/cerrado,
   productos de la tienda y recursos gratis que vienen de la base de datos), o están ocultos por la Academia apagada. */
function skip(el) {
  const a = el.attrs;
  if (H.hasCls(el, "burger") || H.hasCls(el, "st-t") || H.hasCls(el, "nav-login")) return true;
  if (a["data-tienda"] !== undefined || a["data-fa-price"] !== undefined || a["data-fa-quota"] !== undefined || a["data-horario"] !== undefined) return true;
  if (/^faFree/.test(a.id || "")) return true;
  if (el.tag === "a" && ACADEMIA.test(a.href || "")) return true;
  /* sección de ebooks: oculta y con textos de ejemplo («[Título ebook 1]») hasta que haya ebooks reales */
  if (a.id === "ebooks") return true;
  return false;
}

const slug = (s) => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 28).replace(/-+$/, "") || "x";
const plain = (v) => v.replace(/\*/g, "").replace(/\n/g, " ");

function label(el) {
  const t = el.tag, c = (k) => H.hasCls(el, k);
  const inNav = H.closest(el, (p) => p.tag === "nav" || H.hasCls(p, "drawer"));
  if (t === "h1") return "Título principal";
  if (t === "h2") return "Título de la sección";
  if (/^h[3-6]$/.test(t)) return "Subtítulo";
  if (t === "summary") return "Pregunta";
  if (t === "dt") return "Nombre del dato";
  if (t === "dd") return "Dato";
  if (t === "li") return "Punto de la lista";
  if (t === "button" || (t === "a" && (c("btn") || /\bbtn-/.test(el.attrs.class || "")))) return "Botón";
  if (t === "a") return inNav ? "Enlace del menú" : "Enlace";
  if (c("kicker") || c("eyebrow") || c("mono") || c("fa-plan-kicker")) return "Texto pequeño (sobre el título)";
  if (c("lead")) return "Texto bajo el título";
  if (t === "p" || t === "aside" || t === "blockquote" || t === "figcaption") return "Párrafo";
  if (t === "b" || t === "strong") return "Texto destacado";
  return "Texto";
}

function sectionOf(el) {
  const reg = REGIONS.find((r) => H.closest(el, r.test));
  if (reg) return { region: reg, titulo: reg.nombre, node: H.closest(el, reg.test) };
  const sec = H.closest(el, (p) => p.tag === "section" || H.hasCls(p, "ticker") || p.tag === "aside");
  const node = sec && sec.tag === "aside" ? H.closest(sec.parent, (p) => p.tag === "section") || sec : sec;
  if (!node) return { titulo: "Otros textos", node: null };
  if (H.hasCls(node, "ticker")) return { titulo: "Cinta de temas que se mueve", node };
  let titulo = "";
  (function find(n) { if (titulo) return; for (const ch of n.children || []) { if (titulo) return; if (/^h[12]$/.test(ch.tag)) { titulo = plain(H.valueOf(ch)) || plain(H.norm(H.textOf(ch)).trim()); return; } if (ch.children) find(ch); } })(node);
  if (!titulo) {
    let first = "";
    (function find(n) { if (first) return; for (const ch of n.children || []) { if (first) return; if (ch.tag === "#text" || skip(ch)) continue; if (/^(h3|h4|h5|b|strong)$/.test(ch.tag)) { first = plain(H.norm(H.textOf(ch)).trim()); return; } if (ch.children) find(ch); } })(node);
    titulo = first ? `Bloque «${first}»` : "Otros textos";
  }
  return { titulo, node };
}

/* Subtítulos (h3–h5) de la página, para agrupar los textos de una sección larga. */
function headings(root) {
  const out = [];
  (function walk(n) { for (const ch of n.children || []) { if (ch.tag === "#text") continue; if (/^h[3-5]$/.test(ch.tag)) out.push({ start: ch.start, t: plain(H.norm(H.textOf(ch)).trim()) }); walk(ch); } })(root);
  return out;
}

/* Inserta atributos sin tocar el resto del HTML (de atrás hacia adelante para no mover posiciones). */
function insertAttrs(html, edits) {
  edits.sort((a, b) => b.pos - a.pos);
  for (const e of edits) html = html.slice(0, e.pos) + e.text + html.slice(e.pos);
  return html;
}
/* justo después del nombre de la etiqueta: <a data-fa-t="…" class="…"> (no altera el orden del resto de atributos) */
const attrPos = (el) => el.start + 1 + el.tag.length;

const SCRIPTS = '<script src="assets/fa-horario.js"></script><script src="assets/fa-textos-aplicar.js"></script>';
function addScripts(html) {
  if (html.includes("assets/fa-textos-aplicar.js")) return html;
  const anchor = html.includes('<script src="assets/fa-medios.js"></script>') ? '<script src="assets/fa-medios.js"></script>' : '<script src="assets/fa-precios.js"></script>';
  if (!html.includes(anchor)) throw new Error("No encuentro dónde cargar los scripts de textos");
  return html.replace(anchor, anchor + "\n" + SCRIPTS);
}

function run(check) {
  const items = [], seen = new Map(), problems = [];
  const outHtml = {};
  for (const pg of PAGES) {
    const file = path.join(ROOT, pg.file);
    const html = fs.readFileSync(file, "utf8");
    const root = H.parse(html);
    const cands = H.candidates(root, { skip });
    const heads = headings(root);
    const used = new Set();
    /* números ya usados en esta página (para ids nuevos) */
    let max = 0;
    for (const c of cands) { const m = /^[a-z]+\.(\d+)$/.exec(c.el.attrs["data-fa-t"] || ""); if (m && c.el.attrs["data-fa-t"].startsWith(pg.slug + ".")) max = Math.max(max, +m[1]); }
    const bySecText = new Map();
    const edits = [];
    for (const c of cands) {
      const el = c.el, sec = sectionOf(el);
      /* horarios: se generan desde el editor de horario */
      const estilo = HOR.estiloDe(c.value);
      if (estilo) {
        if (el.attrs["data-fa-hora"] === undefined) edits.push({ pos: attrPos(el), text: ` data-fa-hora="${estilo}"` });
        else if (el.attrs["data-fa-hora"] !== estilo) problems.push(`${pg.file}: horario con estilo distinto (${el.attrs["data-fa-hora"]} ≠ ${estilo})`);
        continue;
      }
      let id = el.attrs["data-fa-t"];
      if (!id) {
        if (sec.region) {
          const base = `comun.${sec.region.key}-${el.tag}-${slug(plain(c.value))}`;
          id = base;
        } else {
          const k = (sec.node ? sec.node.start : -1) + "|" + el.tag + "|" + c.value;
          id = bySecText.get(k) || `${pg.slug}.${String(++max).padStart(3, "0")}`;
          bySecText.set(k, id);
        }
        edits.push({ pos: attrPos(el), text: ` data-fa-t="${id}"` });
      }
      if (!/^(comun|[a-z]+)\.[a-z0-9-]{1,60}$/.test(id)) problems.push(`${pg.file}: id no válido ${id}`);
      const prev = seen.get(id);
      if (prev) {
        if (prev.d !== c.value) problems.push(`${pg.file}: «${id}» tiene otro texto que en ${prev.archivo} («${c.value}» ≠ «${prev.d}»)`);
        if (!prev.paginas.includes(pg.nombre)) prev.paginas.push(pg.nombre);
        continue;
      }
      if (used.has(id)) continue;
      used.add(id);
      const inl = el.children.filter((x) => H.isInline(x)).length;
      const it = { id, p: sec.region ? "comun" : pg.slug, s: NOMBRES[pg.slug + "|" + sec.titulo] || sec.titulo, e: label(el), d: c.value, archivo: pg.file, paginas: [pg.nombre] };
      if (!sec.region && sec.node) {
        const h = heads.filter((x) => x.start <= el.start && x.start >= sec.node.start).pop();
        if (h && h.t && h.t !== sec.titulo) it.g = h.t;
      }
      if (inl) it.r = inl;                                   /* partes resaltadas (entre asteriscos) */
      if (c.value.length > 90 || c.value.includes("\n") || ["p", "aside", "li", "blockquote"].includes(el.tag) && c.value.length > 60) it.l = 1; /* texto largo */
      items.push(it);
      seen.set(id, it);
    }
    let next = insertAttrs(html, edits);
    next = addScripts(next);
    outHtml[pg.file] = { before: html, after: next };
  }
  const cat = render(items);
  const catFile = path.join(ROOT, "assets/fa-textos.js");
  const curCat = fs.existsSync(catFile) ? fs.readFileSync(catFile, "utf8") : "";
  if (check) {
    for (const [f, v] of Object.entries(outHtml)) if (v.before !== v.after) problems.push(`${f}: hay textos sin marcar (corre node tests/herramientas/marcar-textos.js)`);
    if (curCat !== cat) problems.push("assets/fa-textos.js no está al día (corre node tests/herramientas/marcar-textos.js)");
    return { problems, items };
  }
  if (problems.length) { console.error(problems.join("\n")); process.exit(1); }
  for (const [f, v] of Object.entries(outHtml)) if (v.before !== v.after) fs.writeFileSync(path.join(ROOT, f), v.after);
  fs.writeFileSync(catFile, cat);
  console.log(`${items.length} textos en el catálogo.`);
  return { problems, items };
}

function render(items) {
  const pages = [{ slug: "comun", nombre: "Menú y pie de página", nota: "Se ve igual en todas las páginas del sitio." }].concat(PAGES.map((p) => ({ slug: p.slug, nombre: p.nombre, href: p.file })));
  const rows = items.map((it) => {
    const o = { id: it.id, p: it.p, s: it.s, e: it.e, d: it.d };
    if (it.g) o.g = it.g;
    if (it.r) o.r = it.r;
    if (it.l) o.l = 1;
    if (it.p === "comun") o.en = it.paginas.length === PAGES.length ? "todas" : it.paginas.join(", ");
    return "    " + JSON.stringify(o) + ",";
  }).join("\n");
  return `/* Catálogo de textos del sitio que el equipo puede cambiar desde el panel (equipo.html › Páginas del sitio › Textos).
   ARCHIVO GENERADO por tests/herramientas/marcar-textos.js a partir del HTML: no editar a mano.
   Campos: id (clave en la base de datos y data-fa-t en el HTML) · p (página) · s (sección) · g (subtítulo dentro de la sección)
           e (qué es) · d (texto original)
           r (cuántas partes resaltadas *así* tiene) · l (texto largo) · en (páginas donde se ve, para el menú y el pie).
   Si no hay un cambio guardado para un id, el sitio muestra el texto original del HTML. */
(function (root) {
  const PAGINAS = ${JSON.stringify(pages)};
  const TEXTOS = [
${rows}
  ];
  const by = Object.create(null);
  TEXTOS.forEach((t) => { by[t.id] = t; });
  const api = { PAGINAS, TEXTOS, MAX: 2000, por: (id) => (Object.prototype.hasOwnProperty.call(by, id) ? by[id] : null), dePagina: (p) => TEXTOS.filter((t) => t.p === p) };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.FA_TEXTOS = api;
})(typeof window !== "undefined" ? window : globalThis);
`;
}

if (require.main === module) run(process.argv.includes("--check"));
module.exports = { run, PAGES, skip };
