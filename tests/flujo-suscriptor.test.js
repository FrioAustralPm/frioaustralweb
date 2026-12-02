/* Flujo completo de punta a punta con una base simulada (nada real): compra en Hotmart → webhook → asignar plan → cuenta del suscriptor
   → Mi cuenta (material, cupo) → pregunta → Mensajes del equipo → respuesta → el suscriptor la ve. Datos 100 % ficticios. */
const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");

const HOTTOK = "hottok-de-prueba-local";
process.env.SUPABASE_URL = "https://db.test";
process.env.SUPABASE_ANON_KEY = "anon";
process.env.SUPABASE_SERVICE_ROLE_KEY = "service";
process.env.HOTMART_HOTTOK = HOTTOK;
delete process.env.HOTMART_PLAN_MAP;
delete process.env.ADMIN_EMAILS;

const ADMIN = { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", email: "equipo@test.cl" };
let db, users, objects;
const reset = () => {
  db = { plan_access: [], hotmart_events: [], hotmart_plan_map: [], subscribers: [], messages: [], admins: [{ user_id: ADMIN.id }], videocalls: [], plan_materials: [], free_resources: [], site_media: [] };
  users = { [ADMIN.id]: ADMIN };
  objects = new Set();
};

function cmp(r, k, v) {
  const [op, ...rest] = v.split("."), val = rest.join(".");
  const x = r[k];
  if (op === "eq") return String(x) === val;
  if (op === "neq") return String(x) !== val;
  if (op === "gte") return String(x) >= val;
  if (op === "in") return val.replace(/^\(|\)$/g, "").split(",").includes(String(x));
  if (op === "cs") return val.replace(/^\{|\}$/g, "").split(",").every((q) => (x || []).includes(q));
  return true;
}
function match(r, u) {
  return [...u.searchParams].every(([k, v]) => {
    if (["select", "order", "limit", "on_conflict"].includes(k)) return true;
    if (k === "or") return v.replace(/^\(|\)$/g, "").split(",").some((c) => { const [f, ...o] = c.split("."); return cmp(r, f, o.join(".")); });
    return cmp(r, k, v);
  });
}
global.fetch = async (url, init = {}) => {
  const u = new URL(url), method = init.method || "GET";
  const json = (status, data, h = {}) => ({ ok: status < 400, status, statusText: "", headers: { get: (k) => h[k.toLowerCase()] || null }, json: async () => data, text: async () => (data === null ? "" : JSON.stringify(data)) });
  if (u.pathname === "/auth/v1/user") {
    const id = String(init.headers.Authorization || "").replace("Bearer t-", "");
    return users[id] ? json(200, users[id]) : json(401, {});
  }
  if (u.pathname === "/auth/v1/admin/users" && method === "POST") {
    const b = JSON.parse(init.body);
    if (Object.values(users).some((x) => x.email === b.email)) return json(422, { msg: "already registered" });
    const id = crypto.randomUUID();
    users[id] = { id, email: b.email, user_metadata: b.user_metadata };
    return json(200, users[id]);
  }
  if (u.pathname.startsWith("/storage/v1/object/sign/")) {
    return objects.has(decodeURIComponent(u.pathname.replace("/storage/v1/object/sign/", ""))) ? json(200, { signedURL: "/object/sign/x?token=SIG" }) : json(400, {});
  }
  if (!u.pathname.startsWith("/rest/v1/")) return json(404, {});
  const table = u.pathname.split("/").pop();
  const rows = db[table];
  if (!rows) return json(404, { message: "sin tabla " + table });
  let out = rows.filter((r) => match(r, u));
  if (method === "GET") {
    const ord = u.searchParams.get("order");
    if (ord) { const [f, dir] = ord.split("."); out = out.slice().sort((a, b) => (String(a[f]) < String(b[f]) ? -1 : 1) * (dir === "desc" ? -1 : 1)); }
    const total = out.length, lim = Number(u.searchParams.get("limit"));
    if (lim) out = out.slice(0, lim);
    return json(200, out, { "content-range": `0-${Math.max(0, out.length - 1)}/${total}` });
  }
  if (method === "POST") {
    const key = u.searchParams.get("on_conflict"), made = [], pref = (init.headers && init.headers.Prefer) || "";
    for (const r of JSON.parse(init.body)) {
      const dup = key ? rows.find((x) => x[key] === r[key]) : table === "plan_access" ? rows.find((x) => x.email === r.email && x.plan === r.plan) : null;
      if (dup) { if (/ignore-duplicates/.test(pref)) continue; if (/merge-duplicates/.test(pref)) { Object.assign(dup, r); made.push(dup); continue; } return json(409, { message: "duplicate key" }); }
      const n = { id: crypto.randomUUID(), created_at: new Date().toISOString(), updated_at: new Date().toISOString(), ...(table === "messages" ? { read_by_team: false, read_by_client: false } : {}), ...r };
      rows.push(n); made.push(n);
    }
    return json(201, made);
  }
  if (method === "PATCH") { out.forEach((r) => Object.assign(r, JSON.parse(init.body))); return json(200, out); }
  if (method === "DELETE") { out.forEach((r) => rows.splice(rows.indexOf(r), 1)); return json(204, null); }
  return json(404, {});
};

const webhook = require("../api/hotmart/webhook");
const account = require("../api/account");
const admin = require("../api/admin");

function run(handler, { method = "GET", url, body, headers = {} }) {
  return new Promise((resolve) => {
    const req = { method, url, headers: { "content-type": "application/json", ...headers }, body: body ? JSON.stringify(body) : undefined, query: Object.fromEntries(new URL(url, "http://x").searchParams) };
    const res = { statusCode: 200, setHeader() {}, end(d) { resolve({ status: this.statusCode, body: d ? JSON.parse(d) : null }); } };
    handler(req, res);
  });
}
const hook = (payload) => run(webhook, { method: "POST", url: "/api/hotmart/webhook", body: payload, headers: { "x-hotmart-hottok": HOTTOK } });
const adm = (action, body) => run(admin, { method: body ? "POST" : "GET", url: `/api/admin?action=${action}`, body, headers: { authorization: `Bearer t-${ADMIN.id}` } });
const acc = (who, action, body) => run(account, { method: body ? "POST" : "GET", url: `/api/account?action=${action}`, body, headers: { authorization: `Bearer t-${who}` } });
const idOf = (email) => Object.values(users).find((x) => x.email === email).id;

/* Aviso con la forma real que mandó Hotmart: producto y oferta que NO salen de los links de pago. */
let n = 0;
const T = Date.now() - 2 * 86400000;
const compra = (event, over = {}) => ({
  id: `evt-${++n}`, creation_date: over.at || T, event, version: "2.0.0",
  data: { product: { id: 9011173, ucode: "uc-x", name: "Suscripción Frío Austral" }, buyer: { email: over.email || "Sub@Test.cl", name: "Persona de Prueba" },
    purchase: { transaction: "HP2404TEST", approved_date: over.at || T, date_next_charge: over.next || Date.now() + 28 * 86400000, price: { value: 10000, currency_value: "CLP" }, offer: { code: over.offer || "073qzzgo" } },
    subscription: { subscriber: { code: "SUBX" } } },
});

beforeEach(reset);

test("compra con producto u oferta desconocidos: no activa nada, pero queda a la vista del equipo (Resumen y Accesos)", async () => {
  const r = await hook(compra("PURCHASE_APPROVED"));
  assert.equal(r.body.outcome, "unmapped");
  assert.equal(db.plan_access.length, 0);
  const ev = db.hotmart_events[0];
  assert.deepEqual([ev.product_name, ev.price_value, ev.price_currency], ["Suscripción Frío Austral", 10000, "CLP"]);
  const s = (await adm("summary")).body;
  assert.equal(s.pagos.review, 1, "una compra espera que el equipo le asigne un plan");
  assert.equal(s.pagos.received, 1);
  assert.equal(s.subscribers.active, 0);
  const a = (await adm("access-list")).body;
  assert.equal(a.review.length, 1);
  assert.deepEqual([a.review[0].offerCode, a.review[0].productId, a.review[0].mapped, a.review[0].hasAccount], ["073qzzgo", "9011173", false, false]);
  assert.equal(a.review[0].price.value, 10000);
});

test("el equipo asigna el plan de la oferta: se activa la compra ya recibida y las siguientes se activan solas", async () => {
  await hook(compra("PURCHASE_APPROVED"));
  assert.equal((await adm("plan-map", { code: "bad code!", plan: "pro" })).status, 400);
  assert.equal((await adm("plan-map", { code: "073qzzgo", plan: "otro" })).status, 400);
  const m = await adm("plan-map", { code: "073qzzgo", plan: "pro" });
  assert.equal(m.status, 200);
  assert.equal(m.body.changed, 1);
  assert.equal(db.plan_access.length, 1);
  assert.deepEqual([db.plan_access[0].email, db.plan_access[0].plan, db.plan_access[0].status], ["sub@test.cl", "pro", "activa"]);
  assert.equal(db.hotmart_events[0].outcome, "applied");
  const s = (await adm("summary")).body;
  assert.equal(s.subscribers.byPlan.pro, 1);
  assert.equal(s.subscribers.withoutAccount, 1, "pagó pero aún no crea su cuenta");
  assert.equal(s.pagos.review, 0);
  /* una compra nueva de otra persona con la misma oferta ya no necesita ayuda */
  assert.equal((await hook({ ...compra("PURCHASE_APPROVED", { email: "otra@test.cl" }), id: "otra-1" })).body.outcome, "applied");
  assert.equal((await adm("summary")).body.subscribers.byPlan.pro, 2);
  /* sin el permiso del equipo nadie puede asignar planes */
  users["u1"] = { id: "u1", email: "x@test.cl" };
  assert.equal((await run(admin, { method: "POST", url: "/api/admin?action=plan-map", body: { code: "a", plan: "pro" }, headers: { authorization: "Bearer t-u1" } })).status, 403);
});

test("asignar el plan a una compra que Hotmart ya canceló no deja a nadie con acceso", async () => {
  await hook(compra("PURCHASE_APPROVED", { at: T }));
  await hook(compra("PURCHASE_CANCELED", { at: T + 3 * 86400000 }));
  await adm("plan-map", { code: "073qzzgo", plan: "premium" });
  assert.equal(db.plan_access[0].status, "cancelada");
  assert.equal((await adm("summary")).body.subscribers.active, 0);
});

test("flujo completo: compra → plan → cuenta → pregunta → Mensajes → respuesta → el suscriptor la ve", async () => {
  await hook(compra("PURCHASE_APPROVED"));
  await adm("plan-map", { code: "073qzzgo", plan: "pro" });

  /* 1. la persona crea su cuenta con el mismo correo de la compra: queda con el plan puesto */
  assert.equal((await run(account, { method: "POST", url: "/api/account?action=signup", body: { nombre: "Persona Prueba", email: "sub@test.cl", password: "clave-larga-1" } })).status, 201);
  const uid = idOf("sub@test.cl");
  const me0 = (await acc(uid, "me")).body;
  assert.equal(me0.canAsk, true);
  assert.equal(me0.subscriber.plan, "pro");
  assert.equal(me0.quota.unlimited, true);
  assert.equal(me0.features.videollamada, false, "el plan Técnico no incluye videollamadas");

  /* 2. el material publicado de su plan aparece y se puede abrir; el de otro plan, no */
  const mid = crypto.randomUUID(), mid2 = crypto.randomUUID();
  db.plan_materials.push({ id: mid, title: "Guía de gases", description: "", category: "guia", storage_path: "m/guia.pdf", file_name: "guia.pdf", content_type: "application/pdf", size_bytes: 10, plans: ["pro", "premium"], published: true, created_at: new Date().toISOString() });
  db.plan_materials.push({ id: mid2, title: "Solo Premium", description: "", category: "ebook", storage_path: "m/e.pdf", file_name: "e.pdf", content_type: "application/pdf", size_bytes: 10, plans: ["premium"], published: true, created_at: new Date().toISOString() });
  objects.add("plan-material/m/guia.pdf");
  const mats = (await acc(uid, "materials")).body;
  assert.deepEqual(mats.items.map((x) => x.title), ["Guía de gases"]);
  assert.equal((await acc(uid, "material-url", { id: mid })).status, 200);
  assert.equal((await acc(uid, "material-url", { id: mid2 })).status, 404);
  assert.equal((await acc(uid, "videos")).status, 403);

  /* 3. antes de escribir, el equipo ve que NO ha escrito */
  let list = (await adm("list")).body;
  let row = list.items.find((x) => x.user_id === uid);
  assert.deepEqual([row.sent, row.unread, row.canAsk], [0, 0, true]);
  assert.equal((await adm("summary")).body.messages.writers, 0);

  /* 4. escribe: el equipo lo ve como pendiente, con la fecha del último mensaje */
  assert.equal((await acc(uid, "message", { body: "¿Por qué mi A/C no enfría?" })).status, 201);
  const s1 = (await adm("summary")).body;
  assert.deepEqual([s1.messages.people, s1.messages.messages, s1.messages.writers, s1.messages.total], [1, 1, 1, 1]);
  list = (await adm("list")).body;
  row = list.items.find((x) => x.user_id === uid);
  assert.deepEqual([row.sent, row.unread], [1, 1]);
  assert.ok(row.lastSentAt);
  assert.equal(list.stats.unread, 1);

  /* 5. el equipo abre la conversación (sin marcarla) y responde */
  const th = (await adm(`thread&user=${uid}&mark=0`)).body;
  assert.equal(th.messages.length, 1);
  assert.equal((await adm("reply", { user: uid, body: "Revisa primero la carga de gas." })).status, 201);
  const s2 = (await adm("summary")).body;
  assert.deepEqual([s2.messages.people, s2.messages.writers], [0, 1], "ya no espera respuesta, pero sí escribió");

  /* 6. el suscriptor ve la respuesta como nueva y al abrirla se marca leída */
  const me1 = (await acc(uid, "me")).body;
  assert.equal(me1.unreadReplies, 1);
  assert.equal(me1.messages.at(-1).sender, "equipo");
  await acc(uid, "read", {});
  assert.equal((await acc(uid, "me")).body.unreadReplies, 0);

  /* 7. Hotmart cancela la compra: pierde el acceso y ya no puede preguntar, pero su historial queda */
  await hook(compra("PURCHASE_REFUNDED", { at: Date.now() }));
  const me2 = (await acc(uid, "me")).body;
  assert.equal(me2.canAsk, false);
  assert.equal((await acc(uid, "message", { body: "otra" })).status, 403);
  assert.equal((await adm("summary")).body.subscribers.active, 0);
  assert.equal((await adm(`thread&user=${uid}&mark=0`)).body.messages.length, 2);
});

test("Plan Aprendiz: 3 preguntas al mes, la cuarta se rechaza; Premium suma videollamada y preguntas de otros", async () => {
  await hook(compra("PURCHASE_APPROVED", { email: "apr@test.cl", offer: "oferta-apr" }));
  await adm("plan-map", { code: "oferta-apr", plan: "basico" });
  await run(account, { method: "POST", url: "/api/account?action=signup", body: { nombre: "Apr", email: "apr@test.cl", password: "clave-larga-1" } });
  const uid = idOf("apr@test.cl");
  for (let i = 0; i < 3; i++) assert.equal((await acc(uid, "message", { body: "pregunta " + i })).status, 201);
  const cuarta = await acc(uid, "message", { body: "pregunta 4" });
  assert.equal(cuarta.status, 403);
  assert.equal(cuarta.body.code, "quota");

  await hook({ ...compra("PURCHASE_APPROVED", { email: "prem@test.cl", offer: "oferta-prem" }), id: "p1" });
  await adm("plan-map", { code: "oferta-prem", plan: "premium" });
  await run(account, { method: "POST", url: "/api/account?action=signup", body: { nombre: "Prem", email: "prem@test.cl", password: "clave-larga-1" } });
  const pid = idOf("prem@test.cl");
  const mp = (await acc(pid, "me")).body;
  assert.equal(mp.features.videollamada, true);
  assert.equal(mp.features.ver_preguntas_otros, true);
  assert.equal((await acc(pid, "community")).status, 200);
  assert.equal((await acc(uid, "community")).status, 403);
});

test("compra con un correo distinto al de la cuenta: la cuenta queda sin plan y el equipo lo ve en el Resumen", async () => {
  await hook(compra("PURCHASE_APPROVED", { email: "compra@test.cl" }));
  await adm("plan-map", { code: "073qzzgo", plan: "pro" });
  await run(account, { method: "POST", url: "/api/account?action=signup", body: { nombre: "Otro Correo", email: "otro@test.cl", password: "clave-larga-1" } });
  const uid = idOf("otro@test.cl");
  assert.equal((await acc(uid, "me")).body.canAsk, false);
  const s = (await adm("summary")).body;
  assert.equal(s.subscribers.withoutPlan, 1, "una cuenta sin plan");
  assert.equal(s.subscribers.withoutAccount, 1, "una compra sin cuenta con ese correo");
});
