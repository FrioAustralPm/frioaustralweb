/* Compilación de producción: `npm run build` deja en dist/ el sitio estático con JS ofuscado.
   Las fuentes de assets/ no se tocan. Las funciones de /api siguen leyendo esas fuentes. */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.join(__dirname, "..");
const dist = path.join(root, "dist");
const read = (f) => fs.readFileSync(f, "utf8");
const listFiles = (dir, pred) => fs.readdirSync(dir, { recursive: true })
  .map((f) => path.join(dir, f))
  .filter((f) => fs.statSync(f).isFile() && (!pred || pred(f)));

function sourceJs() {
  return listFiles(path.join(root, "assets"), (f) => f.endsWith(".js"));
}

function commentsOf(src) {
  const out = [];
  const re = /\/\*[\s\S]*?\*\/|\/\/[^\n]*/g;
  let m;
  while ((m = re.exec(src))) {
    if (m[0].startsWith("//") && m.index > 0 && src[m.index - 1] === ":") continue;
    const text = m[0].replace(/^\/\*|\*\/$/g, "").replace(/^\/\//, "").trim();
    if (text.length >= 12) out.push(text);
  }
  return out;
}

function htmlJsRefs(html) {
  return [...html.matchAll(/<script[^>]+src="(assets\/[^"]+\.js)"/g)].map((m) => m[1]);
}

function stripComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/[^\n]*/g, "$1");
}

function apiPathsOf(src) {
  return [...new Set([...stripComments(src).matchAll(/\/api\/[A-Za-z0-9_./?=&-]+/g)].map((m) => m[0]))];
}

test("vercel.json publica dist/ y el build no pisa las fuentes", () => {
  const v = JSON.parse(read(path.join(root, "vercel.json")));
  assert.equal(v.buildCommand, "npm run build");
  assert.equal(v.outputDirectory, "dist");
  const pkg = JSON.parse(read(path.join(root, "package.json")));
  assert.equal(pkg.scripts.build, "node scripts/build.js");
  const ignore = read(path.join(root, ".gitignore"));
  assert.match(ignore, /^dist\/?$/m);
  const vercelIgnore = read(path.join(root, ".vercelignore")).split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
  for (const keep of ["/package.json", "/package-lock.json", "/scripts", "package.json", "scripts"]) {
    assert.ok(!vercelIgnore.includes(keep), `${keep} debe estar disponible durante el build de Vercel`);
  }
});

test("npm run build genera el sitio estático y ofusca assets/*.js", () => {
  const before = Object.fromEntries(sourceJs().map((f) => [f, read(f)]));
  const r = spawnSync("npm", ["run", "build"], { cwd: root, encoding: "utf8" });
  assert.equal(r.status, 0, r.stdout + "\n" + r.stderr);

  for (const f of fs.readdirSync(root).filter((x) => x.endsWith(".html"))) {
    assert.ok(fs.existsSync(path.join(dist, f)), `falta ${f} en dist`);
    assert.equal(read(path.join(dist, f)), read(path.join(root, f)), `${f} debe copiarse igual`);
    for (const src of htmlJsRefs(read(path.join(dist, f)))) {
      assert.ok(fs.existsSync(path.join(dist, src)), `${f} referencia ${src} y no está en dist`);
    }
  }
  for (const f of ["robots.txt", "sitemap.xml"]) {
    assert.equal(read(path.join(dist, f)), read(path.join(root, f)), f);
  }

  const srcCss = listFiles(path.join(root, "assets"), (f) => f.endsWith(".css"));
  for (const f of srcCss) {
    const rel = path.relative(root, f);
    assert.equal(read(path.join(dist, rel)), read(f), rel);
  }

  const srcMedia = listFiles(path.join(root, "media"));
  assert.ok(srcMedia.length > 0);
  for (const f of srcMedia) {
    const rel = path.relative(root, f);
    assert.ok(fs.existsSync(path.join(dist, rel)), `falta ${rel}`);
  }

  const compiled = listFiles(path.join(dist, "assets"), (f) => f.endsWith(".js"));
  assert.equal(compiled.length, sourceJs().length);
  assert.equal(listFiles(dist, (f) => f.endsWith(".map")).length, 0, "no se publican source maps");
  assert.ok(!fs.existsSync(path.join(dist, "api")), "api/ no va al output estático");
  assert.ok(!fs.existsSync(path.join(dist, "package.json")));

  for (const srcPath of sourceJs()) {
    const rel = path.relative(root, srcPath);
    const src = before[srcPath];
    const outPath = path.join(dist, rel);
    assert.ok(fs.existsSync(outPath), `falta ${rel} compilado`);
    const out = read(outPath);
    assert.equal(read(srcPath), src, `${rel} fuente no debe cambiar`);
    assert.notEqual(out, src, `${rel} debe salir transformado`);
    assert.doesNotMatch(out, /sourceMappingURL/);
    assert.doesNotMatch(out, /\beval\s*\(|\bnew Function\b/);
    new vm.Script(out, { filename: rel });
    for (const c of commentsOf(src)) {
      assert.ok(!out.includes(c), `${rel} todavía contiene el comentario: ${c.slice(0, 80)}`);
    }
    const srcSize = Buffer.byteLength(src);
    const outSize = Buffer.byteLength(out);
    assert.ok(outSize <= Math.max(srcSize * 4, srcSize + 12 * 1024), `${rel} creció demasiado: ${srcSize} → ${outSize}`);
  }
});

test("el JS compilado conserva FA_CONFIG, las rutas /api y las funciones de /api siguen leyendo las fuentes", async () => {
  const compiled = read(path.join(dist, "assets/fa-config.js"));
  const win = {};
  win.window = win;
  vm.runInNewContext(compiled, { window: win, globalThis: win, module: undefined });
  assert.equal(win.FA_CONFIG.ACADEMIA_ENABLED, false);
  assert.equal(win.FA_CONFIG.PLANS.basico.amount, 5000);
  assert.equal(win.FA_CONFIG.PLANS.premium.videollamada, true);
  assert.equal(typeof win.FA_CONFIG.COURSES["aire-acondicionado-automotriz"].hotmartCheckoutUrl, "string");

  const fetches = [];
  const sandbox = {
    window: {},
    document: {
      createElement: () => ({ set src(v) {}, set async(v) {}, set crossOrigin(v) {}, set integrity(v) {}, set onload(v) {}, set onerror(v) {} }),
      head: { appendChild() {} },
    },
    fetch: async (url) => {
      fetches.push(String(url));
      return { ok: false, json: async () => ({ ready: false }) };
    },
    Headers: function () {},
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.runInNewContext(read(path.join(dist, "assets/fa-auth.js")), sandbox);
  assert.equal(typeof sandbox.FAAuth.api, "function");
  await sandbox.FAAuth.client().catch(() => {});
  assert.deepEqual(fetches, ["/api/public-config"]);

  for (const srcPath of sourceJs()) {
    const rel = path.relative(root, srcPath);
    const src = read(srcPath);
    const out = read(path.join(dist, rel));
    for (const p of apiPathsOf(src)) {
      assert.ok(src.includes(p), `${rel} fuente debe conservar ${p}`);
      assert.ok(out.includes(p) || out.includes(p.replace(/\//g, "\\/")), `${rel} compilado perdió la ruta ${p}`);
    }
  }

  const srcCfg = require("../assets/fa-config.js");
  const srcSlots = require("../assets/fa-slots.js");
  assert.equal(srcCfg.PLANS.pro.amount, 10000);
  assert.ok(Array.isArray(srcSlots.SLOTS) && srcSlots.SLOTS.length > 0);
  assert.match(read(path.join(root, "assets/fa-config.js")), /Configuración pública de Frío Austral/);
  assert.match(read(path.join(root, "api/_lib/plans.js")), /require\("\.\.\/\.\.\/assets\/fa-config\.js"\)/);
  assert.match(read(path.join(root, "api/_lib/hotmart.js")), /require\("\.\.\/\.\.\/assets\/fa-config\.js"\)/);
  assert.match(read(path.join(root, "api/admin.js")), /require\("\.\.\/assets\/fa-slots\.js"\)/);
  assert.match(read(path.join(root, "api/public-config.js")), /module\.exports/);
  assert.doesNotMatch(read(path.join(root, "api/account.js")), /_0x[0-9a-f]{4,}/);
  const vercel = JSON.parse(read(path.join(root, "vercel.json")));
  assert.equal(vercel.headers.find((h) => h.source === "/api/(.*)").headers.find((h) => h.key === "Cache-Control").value, "no-store");
});
