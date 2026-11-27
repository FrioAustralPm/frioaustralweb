/* Textos, horario y contacto editables desde el panel: catálogo al día, el sitio igual que antes sin cambios,
   reglas del horario, API con control de acceso (Supabase simulado, sin red) y migración con RLS. */
const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

process.env.SUPABASE_URL = "https://db.test";
process.env.SUPABASE_ANON_KEY = "anon";
process.env.SUPABASE_SERVICE_ROLE_KEY = "service";
process.env.ADMIN_EMAILS = "equipo@test.cl";
process.env.SITE_URL = "https://sitio.test";

const root = path.join(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
const H = require("./herramientas/html-textos");
const MARCAR = require("./herramientas/marcar-textos");
const T = require("../assets/fa-textos.js");
const HOR = require("../assets/fa-horario.js");
const AP = require("../assets/fa-textos-aplicar.js");

const U = {
  admin: { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", email: "equipo@test.cl" },
  cli: { id: "11111111-1111-4111-8111-111111111111", email: "cliente@test.cl" },
};
let db;
function reset() { db = { admins: [], subscribers: [], site_texts: [] }; }
global.fetch = async (url, init = {}) => {
  const u = new URL(url);
  const json = (status, data) => ({ ok: status < 400, status, statusText: "", headers: { get: () => null }, json: async () => data, text: async () => (data == null ? "" : JSON.stringify(data)) });
  if (u.host !== "db.test") return json(404, {});
  if (u.pathname === "/auth/v1/user") {
    const who = Object.values(U).find((x) => (init.headers || {}).Authorization === `Bearer t-${x.id}`);
    return who ? json(200, who) : json(401, {});
  }
  if (u.pathname.startsWith("/rest/v1/")) {
    const rows = db[u.pathname.split("/").pop()];
    if (!rows) return json(404, { message: "relation does not exist" });
    const method = init.method || "GET";
    const sel = () => rows.filter((r) => [...u.searchParams].every(([k, v]) => ["select", "order", "limit", "on_conflict"].includes(k) || (v.startsWith("eq.") ? String(r[k]) === v.slice(3) : true)));
    if (method === "GET") return json(200, sel());
    if (method === "POST") {
      const key = u.searchParams.get("on_conflict");
      JSON.parse(init.body).forEach((r) => { const ex = key && rows.find((x) => x[key] === r[key]); if (ex) Object.assign(ex, r); else rows.push({ ...r }); });
      return json(201, null);
    }
    if (method === "DELETE") { sel().forEach((r) => rows.splice(rows.indexOf(r), 1)); return json(204, null); }
  }
  return json(404, { message: "sin mock " + url });
};
const account = require("../api/account");
const admin = require("../api/admin");
function call(handler, { method = "GET", url, body, as }) {
  return new Promise((resolve) => {
    const req = { method, url, headers: { authorization: as ? `Bearer t-${U[as].id}` : "", "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined, query: Object.fromEntries(new URL(url, "http://x").searchParams) };
    const res = { statusCode: 200, headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(d) { resolve({ status: this.statusCode, headers: this.headers, body: d ? JSON.parse(d) : null }); } };
    handler(req, res);
  });
}
const save = (id, body, as = "admin") => call(admin, { method: "POST", url: "/api/admin?action=text-save", body: { id, body }, as });
beforeEach(reset);

/* ---------- catálogo y HTML ---------- */
test("el catálogo y las marcas del HTML están al día (sin textos sin marcar)", () => {
  const r = MARCAR.run(true);
  assert.deepEqual(r.problems, []);
  assert.ok(T.TEXTOS.length > 300, "se pueden editar todos los textos visibles");
});

test("cada texto del catálogo existe en su página con el mismo valor original (el sitio no cambia sin cambios guardados)", () => {
  const vistos = new Set();
  for (const pg of MARCAR.PAGES) {
    const html = read(pg.file), rootN = H.parse(html);
    (function walk(n) {
      for (const c of n.children || []) {
        if (c.tag === "#text") continue;
        const id = c.attrs && c.attrs["data-fa-t"];
        if (id) {
          const t = T.por(id);
          assert.ok(t, `${pg.file}: ${id} no está en el catálogo`);
          assert.equal(H.valueOf(c), t.d, `${pg.file}: ${id}`);
          vistos.add(id);
        }
        walk(c);
      }
    })(rootN);
  }
  for (const t of T.TEXTOS) assert.ok(vistos.has(t.id), `${t.id} no aparece en ninguna página`);
});

test("cada página trae el horario y el aplicador de textos; el panel trae el editor", () => {
  for (const pg of MARCAR.PAGES) {
    const h = read(pg.file);
    assert.match(h, /<script src="assets\/fa-horario\.js"><\/script><script src="assets\/fa-textos-aplicar\.js"><\/script>/, pg.file);
  }
  const eq = read("equipo.html");
  for (const s of ["fa-horario.js", "fa-textos.js", "fa-panel-textos.js"]) assert.ok(eq.includes(`assets/${s}`), s);
  assert.ok(eq.indexOf("fa-panel-textos.js") < eq.indexOf("fa-panel.js\""), "el editor carga antes del arranque del panel");
});

test("el menú, el pie y la barra del celular usan los mismos textos en todas las páginas", () => {
  const comun = T.dePagina("comun");
  assert.ok(comun.length >= 30);
  assert.ok(comun.every((t) => t.en === "todas"), "cada texto común se ve en todas las páginas");
  assert.ok(T.por("comun.pie-a-56-9-8778-5601"));
});

test("los precios de los planes, el estado abierto/cerrado, la tienda y los recursos gratis no se editan como texto", () => {
  for (const pg of MARCAR.PAGES) {
    const html = read(pg.file);
    assert.doesNotMatch(html, /data-fa-price="[^"]*"[^>]*data-fa-t=|data-fa-t="[^"]*"[^>]*data-fa-price=/, pg.file);
    assert.doesNotMatch(html, /class="st-t"[^>]*data-fa-t=/, pg.file);
  }
  const tienda = H.parse(read("tienda.html"));
  const marcas = (n) => (n.children || []).reduce((a, c) => a + (c.tag === "#text" ? 0 : (c.attrs["data-fa-t"] ? 1 : 0) + marcas(c)), 0);
  (function find(n) { for (const c of n.children || []) { if (c.tag === "#text") continue; if (c.attrs["data-tienda"] !== undefined) assert.equal(marcas(c), 0, "productos de la tienda"); find(c); } })(tienda);
});

/* ---------- horario ---------- */
test("con el horario de siempre, los textos del horario son idénticos a los del sitio", () => {
  assert.equal(HOR.texto(HOR.POR_DEFECTO, "corto"), "Lun a Vie · 9:00 a 18:00");
  assert.equal(HOR.texto(HOR.POR_DEFECTO, "corto-b"), "*Lun a Vie* · 9:00 a 18:00");
  assert.equal(HOR.texto(HOR.POR_DEFECTO, "largo"), "Lunes a viernes, 9:00 a 18:00");
  assert.equal(HOR.texto(HOR.POR_DEFECTO, "ficha"), "Lunes a Viernes · 9:00 – 18:00");
  assert.equal((read("index.html").match(/data-fa-hora=/g) || []).length, 2);
  assert.equal((read("taller.html").match(/data-fa-hora=/g) || []).length, 2);
});

test("«Abierto ahora / Cerrado · abre…» con el horario de siempre: igual que antes en cada minuto de la semana", () => {
  const viejo = (d, hm) => { const h = hm / 60, open = d >= 1 && d <= 5 && h >= 9 && h < 18; return open ? "Abierto ahora · por orden de llegada" : (d >= 1 && d <= 5 && h < 9) ? "Cerrado · abre hoy a las 9:00" : (d >= 1 && d <= 4) ? "Cerrado · abre mañana a las 9:00" : "Cerrado · abre el lunes a las 9:00"; };
  for (let d = 0; d < 7; d++) for (let m = 0; m < 1440; m += 5) assert.equal(HOR.estado(HOR.POR_DEFECTO, { d, min: m }).texto, viejo(d, m), `día ${d} minuto ${m}`);
});

test("horario nuevo: sábado medio día y almuerzo el miércoles", () => {
  const h = HOR.copia(HOR.POR_DEFECTO);
  h.dias["6"] = [["10:00", "13:00"]];
  h.dias["3"] = [["15:00", "18:00"], ["09:00", "13:00"]];
  const n = HOR.normalizar(h);
  assert.ok(n.ok);
  assert.deepEqual(n.horario.dias["3"], [["09:00", "13:00"], ["15:00", "18:00"]], "se ordenan los tramos");
  assert.equal(HOR.texto(n.horario, "largo"), "Lunes y martes, 9:00 a 18:00 · Miércoles, 9:00 a 13:00 y 15:00 a 18:00 · Jueves y viernes, 9:00 a 18:00 · Sábado, 10:00 a 13:00");
  assert.equal(HOR.estado(n.horario, { d: 3, min: 14 * 60 }).texto, "Cerrado · abre hoy a las 15:00");
  assert.equal(HOR.estado(n.horario, { d: 5, min: 19 * 60 }).texto, "Cerrado · abre mañana a las 10:00");
  assert.equal(HOR.estado(n.horario, { d: 6, min: 11 * 60 }).abierto, true);
  assert.equal(HOR.texto({ dias: { 0: [], 1: [], 2: [], 3: [], 4: [], 5: [], 6: [] } }, "corto"), "Cerrado por ahora");
});

test("horario no válido: horas al revés, tramos que se cruzan, más de dos tramos, formato raro", () => {
  const base = () => HOR.copia(HOR.POR_DEFECTO);
  let h = base(); h.dias["1"] = [["18:00", "09:00"]]; assert.equal(HOR.normalizar(h).ok, false);
  h = base(); h.dias["1"] = [["09:00", "14:00"], ["13:00", "18:00"]]; assert.equal(HOR.normalizar(h).ok, false);
  h = base(); h.dias["1"] = [["08:00", "09:00"], ["10:00", "11:00"], ["12:00", "13:00"]]; assert.equal(HOR.normalizar(h).ok, false);
  h = base(); h.dias["1"] = [["9", "18"]]; assert.equal(HOR.normalizar(h).ok, false);
  h = base(); h.dias["7"] = []; assert.equal(HOR.normalizar(h).ok, false);
  assert.equal(HOR.normalizar(null).ok, false);
  assert.equal(HOR.normalizar({ dias: [] }).ok, false);
});

/* ---------- aplicador (lógica pura) ---------- */
test("el aplicador nunca usa innerHTML y separa las partes resaltadas", () => {
  const src = read("assets/fa-textos-aplicar.js");
  assert.doesNotMatch(src.replace(/\/\*[\s\S]*?\*\//g, ""), /innerHTML|outerHTML|insertAdjacentHTML|document\.write/);
  assert.deepEqual(AP.partes("Domina el *aire acondicionado* automotriz."), [{ t: "texto", v: "Domina el " }, { t: "resalte", v: "aire acondicionado" }, { t: "texto", v: " automotriz." }]);
  assert.equal(AP.limpiar("a\u0000b\r\nc"), "ab\nc");
  assert.equal(AP.limpiar("x".repeat(5000)).length, AP.MAX);
});

/* ---------- API ---------- */
test("solo el equipo puede ver y guardar textos (sin sesión 401, cliente 403)", async () => {
  assert.equal((await call(admin, { url: "/api/admin?action=texts" })).status, 401);
  assert.equal((await call(admin, { url: "/api/admin?action=texts", as: "cli" })).status, 403);
  assert.equal((await save("taller.012", "Hola", "cli")).status, 403);
  assert.equal(db.site_texts.length, 0);
  assert.equal((await call(admin, { url: "/api/admin?action=texts", as: "admin" })).status, 200);
});

test("guardar un texto: se ve en la lista pública; igual al original o «Volver al original» lo borra", async () => {
  const t = T.TEXTOS.find((x) => x.p === "taller" && x.e === "Título principal");
  let r = await save(t.id, "  Ven  sin reserva,\n *atendemos rápido.*  ");
  assert.equal(r.status, 200);
  assert.equal(r.body.body, "Ven sin reserva,\n*atendemos rápido.*");
  assert.equal(db.site_texts[0].updated_by, U.admin.id);
  const pub = await call(account, { url: "/api/account?action=site-texts" });
  assert.equal(pub.status, 200);
  assert.deepEqual(pub.body.items, { [t.id]: "Ven sin reserva,\n*atendemos rápido.*" });
  assert.match(pub.headers["Cache-Control"], /no-store/);   /* lo guardado se ve al recargar, sin esperar a la caché */
  r = await save(t.id, t.d);
  assert.equal(r.body.original, true);
  assert.equal(db.site_texts.length, 0, "igual al original = sin fila");
  await save(t.id, "Otro");
  r = await call(admin, { method: "POST", url: "/api/admin?action=text-reset", body: { id: t.id }, as: "admin" });
  assert.equal(r.status, 200);
  assert.equal(db.site_texts.length, 0);
});

test("el texto se guarda como texto (lo que parece HTML queda escrito tal cual, el sitio no lo interpreta)", async () => {
  const r = await save("taller.012", '<img src=x onerror="alert(1)"><script>alert(1)</script>');
  assert.equal(r.status, 200);
  assert.equal(db.site_texts[0].body, '<img src=x onerror="alert(1)"><script>alert(1)</script>');
});

test("rechaza claves que no existen, textos vacíos o muy largos, y no publica filas desconocidas", async () => {
  assert.equal((await save("taller.999", "x")).status, 400);
  assert.equal((await save("../admins", "x")).status, 400);
  assert.equal((await save("taller.012", "   ")).status, 400);
  assert.equal((await save("taller.012", "x".repeat(2100))).status, 400);
  assert.equal((await save("taller.012", 5)).status, 400);
  db.site_texts.push({ id: "otra.cosa", body: "x" }, { id: "taller.012", body: "ok" });
  assert.deepEqual((await call(account, { url: "/api/account?action=site-texts" })).body.items, { "taller.012": "ok" });
});

test("horario y contacto: se validan y se guardan; el original no deja fila", async () => {
  const h = HOR.copia(HOR.POR_DEFECTO); h.dias["6"] = [["10:00", "13:00"]];
  let r = await save("ajustes.horario", h);
  assert.equal(r.status, 200);
  assert.deepEqual(JSON.parse(db.site_texts[0].body).dias["6"], [["10:00", "13:00"]]);
  r = await save("ajustes.horario", { dias: { 1: [["18:00", "09:00"]] } });
  assert.equal(r.status, 400);
  assert.match(r.body.message, /cierre/);
  r = await save("ajustes.horario", HOR.POR_DEFECTO);
  assert.equal(r.body.original, true);
  assert.equal(db.site_texts.length, 0);
  r = await save("ajustes.contacto", { ...AP.CONTACTO, telTaller: "+56 9 1111 2222" });
  assert.equal(r.status, 200);
  assert.equal(JSON.parse(db.site_texts[0].body).telTaller, "+56 9 1111 2222");
  assert.equal((await save("ajustes.contacto", { ...AP.CONTACTO, waTaller: "llámanos" })).status, 400);
  assert.equal((await save("ajustes.contacto", { ...AP.CONTACTO, direccion: "" })).status, 400);
  const c = AP.contacto({ "ajustes.contacto": db.site_texts[0].body });
  assert.equal(c.telTaller, "+56 9 1111 2222");
  assert.equal(c.waTaller, AP.CONTACTO.waTaller);
});

test("sin base de datos (o sin la tabla todavía) la lista pública queda vacía y el sitio muestra sus textos de siempre", async () => {
  delete db.site_texts;
  const r = await call(account, { url: "/api/account?action=site-texts" });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.items, {});
});

/* ---------- migración ---------- */
test("migración: aditiva, RLS activa, lectura pública y escritura solo del equipo", () => {
  const sql = read("supabase/migrations/20261126180000_textos_del_sitio.sql");
  assert.match(sql, /NO APLICADA EN PRODUCCIÓN/);
  assert.match(sql, /create table if not exists public\.site_texts/);
  assert.match(sql, /alter table public\.site_texts enable row level security/);
  for (const op of ["insert", "update", "delete"]) assert.match(sql, new RegExp(`for ${op} to authenticated[\\s\\S]*?public\\.admins a where a\\.user_id = \\(select auth\\.uid\\(\\)\\)`), op);
  assert.doesNotMatch(sql, /\bdrop table\b|\btruncate\b|\balter table public\.(?!site_texts)/i);
  assert.doesNotMatch(sql, /grant (insert|update|delete|all)[^;]*\banon\b/i);
  assert.match(sql, /revoke all on public\.site_texts from anon, authenticated/);
});
