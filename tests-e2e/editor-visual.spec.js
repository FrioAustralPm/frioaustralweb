/* Editor visual de textos: la página real del sitio dentro del panel, con sus textos editables en el lugar
   y un «Guardar cambios» al final. API simulada con la MISMA validación del servidor (api/_lib/textos.js).
   No toca datos reales. Capturas en EDITOR_SHOTS (si se define). */
const { test, expect } = require("./lib/test");
const AxeBuilder = require("@axe-core/playwright").default;
const { instalar } = require("./lib/mock");
const T = require("../assets/fa-textos.js");

const SHOTS = process.env.EDITOR_SHOTS || "";
const shot = async (page, n) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${n}.png` }); };
const sel = (id) => `[data-fa-t="${id}"]`;
const frame = (page) => page.frameLocator("#edFrame");
const titulo = T.TEXTOS.find((x) => x.p === "taller" && x.e === "Título principal");
const parrafo = T.TEXTOS.find((x) => x.p === "taller" && x.l && !x.r);

async function abrir(page, slug, vp) {
  if (vp) await page.setViewportSize(vp);
  await page.goto(`/equipo.html#/paginas/${slug}/textos`);
  await expect(page.locator("#edInfo")).toHaveText(/se pueden? cambiar en esta página/);
}
/* escribe encima de todo el texto del elemento, como lo haría una persona (clic, seleccionar todo, escribir) */
async function escribir(page, id, texto) {
  const el = frame(page).locator(sel(id)).first();
  await el.scrollIntoViewIfNeeded();
  await el.click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type(texto);
  return el;
}

test("cada página se ve con su diseño y TODOS sus textos editables leen igual a su original (sin cambios falsos)", async ({ page }) => {
  test.setTimeout(120000);
  await instalar(page);
  for (const p of T.PAGINAS) {
    await abrir(page, p.slug, { width: 1440, height: 900 });
    const src = p.href || "index.html";
    await expect(page.locator("#edFrame")).toHaveAttribute("src", `${src}?fa-editar=1`);
    const f = page.frames().find((x) => x.url().includes("fa-editar=1"));
    const r = await f.evaluate(() => [...document.querySelectorAll("[data-fa-ed]")].map((el) => [el.getAttribute("data-fa-t"), window.FA_TEXTOS_APLICAR.leer(el), el.isContentEditable]));
    const propios = new Set(r.map(([id]) => id).filter((id) => T.por(id).p === p.slug));
    expect(propios.size, p.slug).toBeGreaterThanOrEqual(Math.min(10, T.dePagina(p.slug).length - 1));
    expect(r.filter(([id, v]) => v !== T.por(id).d).map(([id]) => id), p.slug).toEqual([]);
    expect(r.every(([, , ce]) => ce), p.slug).toBe(true);
    /* en «Menú y pie» solo se editan el menú y el pie */
    if (p.slug === "comun") expect(r.every(([id]) => id.startsWith("comun."))).toBe(true);
    await expect(page.locator("#edN")).toHaveText("No hay cambios sin guardar.");
    await expect(page.locator("#edSave")).toBeDisabled();
  }
});

test("computador: cambiar dos textos en el lugar, Guardar cambios una sola vez y verlos en la página pública", async ({ page }) => {
  const S = await instalar(page);
  await abrir(page, "taller", { width: 1440, height: 900 });
  await shot(page, "01-computador-editor");
  await escribir(page, parrafo.id, "Atendemos de lunes a viernes, sin hora previa.");
  /* burbuja: dice qué texto es y cuál era el original */
  const pop = frame(page).locator("#fa-ed-pop");
  await expect(pop).toBeVisible();
  await expect(pop).toContainText(parrafo.e);
  await expect(pop).toContainText("Texto original:");
  await expect(frame(page).locator(sel(parrafo.id)).first()).toHaveClass(/fa-ed-sucio/);
  await shot(page, "02-computador-editando");
  /* título con parte resaltada: se escribe al final, dentro de lo resaltado */
  const h1 = frame(page).locator(sel(titulo.id));
  await frame(page).locator("body").evaluate(() => window.scrollTo(0, 0));
  await h1.click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type(" Hoy");
  await expect(page.locator("#edN")).toContainText("2 textos cambiados sin guardar");
  expect(S.calls.filter((c) => c.action === "text-save")).toEqual([]);   /* nada se guarda hasta tocar Guardar */
  await page.locator("#edSave").click();
  await expect(page.getByText("Listo: los 2 cambios quedaron guardados y ya se ven en el sitio.")).toBeVisible();
  await expect(page.locator("#edN")).toHaveText("No hay cambios sin guardar.");
  await shot(page, "03-computador-guardado");
  const guardados = Object.fromEntries(S.texts.map((r) => [r.id, r.body]));
  expect(guardados[parrafo.id]).toBe("Atendemos de lunes a viernes, sin hora previa.");
  expect(guardados[titulo.id]).toMatch(/\*[^*]+ Hoy\*$/);
  /* el sitio público lo muestra al recargar (sin esperar caché) */
  await page.goto("/taller.html");
  await page.evaluate(() => window.FA_TEXTOS_READY);
  await expect(page.locator(sel(parrafo.id))).toHaveText("Atendemos de lunes a viernes, sin hora previa.");
  await expect(page.locator(sel(titulo.id)).locator("span.hot-text")).toHaveText(/ Hoy$/);
  expect(await page.locator("[contenteditable]").count()).toBe(0);
});

test("el botón «Guardar cambios» del final de la página guarda todo", async ({ page }) => {
  const S = await instalar(page);
  await abrir(page, "inicio", { width: 1280, height: 800 });
  const t = T.TEXTOS.find((x) => x.p === "inicio" && x.e === "Texto bajo el título");
  await escribir(page, t.id, "Cursos grabados en un taller real del sur de Chile.");
  const fin = frame(page).locator("#fa-ed-fin");
  await fin.scrollIntoViewIfNeeded();
  await expect(fin).toContainText("Tienes 1 texto cambiado sin guardar.");
  await shot(page, "04-computador-boton-final");
  await fin.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(page.getByText("Listo: el cambio quedó guardado y ya se ve en el sitio.")).toBeVisible();
  expect(S.texts).toEqual([expect.objectContaining({ id: t.id, body: "Cursos grabados en un taller real del sur de Chile." })]);
  await expect(fin.getByRole("button", { name: "Guardar cambios" })).toBeDisabled();
});

test("volver al texto original desde la burbuja y guardar: el sitio vuelve a decir lo de siempre", async ({ page }) => {
  const S = await instalar(page);
  S.texts.push({ id: titulo.id, body: "Título cambiado *antes*", updated_at: new Date().toISOString() });
  await abrir(page, "taller", { width: 1440, height: 900 });
  const h1 = frame(page).locator(sel(titulo.id));
  await expect(h1).toHaveText("Título cambiado antes");
  await frame(page).locator("body").evaluate(() => window.scrollTo(0, 0));            /* el editor muestra lo guardado, no la caché */
  await h1.click();
  const pop = frame(page).locator("#fa-ed-pop");
  await expect(pop).toContainText(`Texto original: «${titulo.d.replace(/\*/g, "")}»`);
  await pop.getByRole("button", { name: "Volver al texto original" }).click();
  await expect(h1).toHaveText(titulo.d.replace(/\*/g, ""));
  await expect(pop).toContainText("Este es el texto original del sitio.");
  await shot(page, "05-computador-volver-original");
  await page.locator("#edSave").click();
  await expect(page.getByText("Listo: el cambio quedó guardado")).toBeVisible();
  expect(S.texts).toEqual([]);                                       /* igual al original = se borra el cambio */
  await page.goto("/taller.html");
  await page.evaluate(() => window.FA_TEXTOS_READY);
  await expect(page.locator(sel(titulo.id))).toHaveText(titulo.d.replace(/\*/g, ""));
});

test("Deshacer cambios deja todo como estaba y un texto vacío no se guarda", async ({ page }) => {
  const S = await instalar(page);
  await abrir(page, "taller", { width: 1440, height: 900 });
  const el = await escribir(page, parrafo.id, "Algo distinto");
  await page.locator("#edUndo").click();
  await expect(el).toHaveText(parrafo.d.replace(/\*/g, ""));
  await expect(page.locator("#edN")).toHaveText("No hay cambios sin guardar.");
  await escribir(page, parrafo.id, "x");
  await page.keyboard.press("Backspace");
  await page.locator("#edSave").click();
  await expect(page.getByText(/quedó vacío/)).toBeVisible();
  await expect(el).toHaveClass(/fa-ed-mal/);
  expect(S.calls.filter((c) => c.action === "text-save")).toEqual([]);
});

test("lo que parece código o se pega con formato se guarda como texto (sin ejecutar nada ni guardar HTML)", async ({ page }) => {
  const S = await instalar(page);
  let alerta = false; page.on("dialog", (d) => { alerta = true; d.dismiss(); });
  await abrir(page, "taller", { width: 1440, height: 900 });
  const malo = '<img src=x onerror="alert(1)"> <script>alert(2)</script>';
  const el = await escribir(page, parrafo.id, malo);
  expect(await el.locator("img,script").count()).toBe(0);
  /* pegar HTML: solo entra el texto */
  const t2 = T.TEXTOS.find((x) => x.p === "taller" && x.l && !x.r && x.id !== parrafo.id);
  const el2 = frame(page).locator(sel(t2.id)).first();
  await el2.click();
  await page.keyboard.press("ControlOrMeta+a");
  await el2.evaluate((e) => { const dt = new DataTransfer(); dt.setData("text/html", '<b onclick="alert(3)">negrita</b><img src=x onerror="alert(4)">'); dt.setData("text/plain", "negrita pegada"); e.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true })); });
  await expect(el2).toHaveText("negrita pegada");
  expect(await el2.locator("b,img").count()).toBe(0);
  await page.locator("#edSave").click();
  await expect(page.getByText("Listo: los 2 cambios quedaron guardados")).toBeVisible();
  const g = Object.fromEntries(S.texts.map((r) => [r.id, r.body]));
  expect(g[parrafo.id]).toBe(malo);
  expect(g[t2.id]).toBe("negrita pegada");
  await page.goto("/taller.html");
  await page.evaluate(() => window.FA_TEXTOS_READY);
  await expect(page.locator(sel(parrafo.id))).toHaveText(malo);
  expect(await page.locator(`${sel(parrafo.id)} img, ${sel(parrafo.id)} script`).count()).toBe(0);
  await page.waitForTimeout(300);
  expect(alerta).toBe(false);
});

test("los enlaces de la página no se abren mientras se edita y salir sin guardar pide confirmación", async ({ page }) => {
  await instalar(page);
  await abrir(page, "taller", { width: 1440, height: 900 });
  await frame(page).locator('header a[href="cursos.html"]').first().click();
  await page.waitForTimeout(400);
  expect(page.frames().find((x) => x.url().includes("fa-editar=1")).url()).toContain("taller.html?fa-editar=1");
  await escribir(page, parrafo.id, "Cambio sin guardar");
  await page.locator(".fap-pgtabs").getByRole("link", { name: "Inicio", exact: true }).click();
  const dlg = page.getByRole("dialog");
  await expect(dlg).toContainText("¿Salir sin guardar?");
  await dlg.getByRole("button", { name: "Cancelar" }).click();
  await expect(page).toHaveURL(/#\/paginas\/taller\/textos$/);
  await page.locator(".fap-pgtabs").getByRole("link", { name: "Inicio", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Salir sin guardar" }).click();
  await expect(page).toHaveURL(/#\/paginas\/inicio/);
});

test("fuera del panel, ?fa-editar=1 no activa nada: la página pública se ve y se comporta igual", async ({ page }) => {
  const S = await instalar(page);
  S.texts.push({ id: parrafo.id, body: "Texto guardado", updated_at: new Date().toISOString() });
  await page.goto("/taller.html?fa-editar=1");
  await page.evaluate(() => window.FA_TEXTOS_READY);
  expect(await page.evaluate(() => window.FA_EDITAR)).toBe(false);
  await expect(page.locator(sel(parrafo.id))).toHaveText("Texto guardado");
  expect(await page.locator("[contenteditable],[data-fa-ed],#fa-ed-fin").count()).toBe(0);
});

test("una cuenta que no es del equipo no ve el editor ni puede guardar", async ({ page }) => {
  const S = await instalar(page);
  S.admin = false;
  await page.goto("/equipo.html#/paginas/taller/textos");
  await page.waitForTimeout(1500);
  expect(await page.locator("#edFrame").count()).toBe(0);
  expect(S.texts).toEqual([]);
});

test("celular: la página se ve como en el celular, se edita con el dedo y Guardar queda a la vista", async ({ page, browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: "es-CL", timezoneId: "America/Santiago" });
  const p = await ctx.newPage();
  const errs = []; p.on("pageerror", (e) => errs.push(e.message));
  const S = await instalar(p);
  await abrir(p, "taller");
  const d = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth }));
  expect(d.sw).toBeLessThanOrEqual(d.iw);
  /* el sitio dentro del editor usa su diseño de celular */
  const anchoSitio = await p.frames().find((x) => x.url().includes("fa-editar=1")).evaluate(() => innerWidth);
  expect(anchoSitio).toBeLessThan(420);
  await shot(p, "06-celular-editor");
  const el = frame(p).locator(sel(titulo.id));
  await el.tap();
  await p.keyboard.press("ControlOrMeta+a");
  await p.keyboard.type("Ven cuando quieras. *Te atendemos.*");
  await expect(frame(p).locator("#fa-ed-pop")).toBeVisible();
  await shot(p, "07-celular-editando");
  /* la barra de Guardar está sobre la barra inferior del panel y dentro de la pantalla */
  const bar = await p.locator(".fap-ed-bar").boundingBox(), nav = await p.locator(".fap-bnav").boundingBox();
  expect(bar.y + bar.height).toBeLessThanOrEqual(nav.y + 1);
  expect(bar.y).toBeGreaterThan(0);
  const save = p.locator("#edSave");
  const bs = await save.boundingBox(); expect(bs.height).toBeGreaterThanOrEqual(44);
  await save.tap();
  await expect(p.getByText("Listo: el cambio quedó guardado y ya se ve en el sitio.")).toBeVisible();
  await shot(p, "08-celular-guardado");
  expect(S.texts).toEqual([expect.objectContaining({ id: titulo.id, body: "Ven cuando quieras. *Te atendemos.*" })]);
  await p.goto("/taller.html");
  await p.evaluate(() => window.FA_TEXTOS_READY);
  await expect(p.locator(sel(titulo.id))).toHaveText("Ven cuando quieras. Te atendemos.");
  await expect(p.locator(sel(titulo.id)).locator("span.hot-text")).toHaveText("Te atendemos.");
  expect(errs).toEqual([]);
  await ctx.close();
});

test("computador: «Ver como Celular» muestra la página angosta sin perder lo escrito", async ({ page }) => {
  await instalar(page);
  await abrir(page, "inicio", { width: 1440, height: 900 });
  const t = T.TEXTOS.find((x) => x.p === "inicio" && x.e === "Texto bajo el título");
  await escribir(page, t.id, "Texto nuevo de prueba");
  await page.getByRole("button", { name: "Celular" }).click();
  await page.waitForTimeout(300);
  expect(await page.frames().find((x) => x.url().includes("fa-editar=1")).evaluate(() => innerWidth)).toBeLessThan(420);
  await expect(frame(page).locator(sel(t.id))).toHaveText("Texto nuevo de prueba");
  await expect(page.locator("#edN")).toContainText("1 texto cambiado");
  await shot(page, "09-computador-vista-celular");
});

test("accesibilidad: el editor no agrega problemas graves de axe a la página (comparado con la página pública)", async ({ page }) => {
  test.setTimeout(120000);
  await instalar(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  const graves = (r) => new Set(r.violations.filter((x) => ["serious", "critical"].includes(x.impact)).map((x) => x.id));
  for (const [slug, f] of [["taller", "taller.html"], ["inicio", "index.html"], ["suscripcion", "planes.html"]]) {
    await page.goto("/" + f);
    await page.waitForTimeout(1500);
    const antes = graves(await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"]).disableRules(["region", "color-contrast"]).analyze());
    await abrir(page, slug);
    await page.waitForTimeout(800);
    const panel = graves(await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"]).disableRules(["region"]).exclude("#edFrame").analyze());
    expect([...panel], slug + " (panel)").toEqual([]);
    const dentro = graves(await new AxeBuilder({ page }).include("#edFrame").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"]).disableRules(["region", "color-contrast"]).analyze());
    expect([...dentro].filter((id) => !antes.has(id)), slug + " (página en el editor)").toEqual([]);
  }
});

test("celular: se elige la página con una lista simple y avisa si hay cambios sin guardar", async ({ page }) => {
  await instalar(page);
  await abrir(page, "taller", { width: 390, height: 844 });
  await expect(page.locator(".fap-ed .fap-pgtabs")).toBeHidden();
  const sel = page.getByLabel("Página que estás cambiando");
  await expect(sel).toBeVisible();
  await escribir(page, parrafo.id, "Cambio sin guardar");
  await sel.selectOption({ label: "Cursos" });
  await page.getByRole("dialog").getByRole("button", { name: "Cancelar" }).click();
  await expect(page).toHaveURL(/#\/paginas\/taller\/textos$/);
  await expect(sel).toHaveValue("#/paginas/taller/textos");
  await page.locator("#edUndo").click();
  await sel.selectOption({ label: "Cursos" });
  await expect(page).toHaveURL(/#\/paginas\/cursos\/textos$/);
  await expect(page.locator("#edInfo")).toHaveText(/se pueden? cambiar en esta página/);
});

test("computador: la burbuja de ayuda no tapa el título ni el texto que se edita", async ({ page }) => {
  await instalar(page);
  await abrir(page, "taller", { width: 1440, height: 900 });
  await frame(page).locator("body").evaluate(() => window.scrollTo(0, 0));
  for (const id of [parrafo.id, titulo.id]) {
    await frame(page).locator(sel(id)).first().click();
    await expect(frame(page).locator("#fa-ed-pop")).toBeVisible();
    const choca = await frame(page).locator("body").evaluate((b, ids) => {
      const p = document.getElementById("fa-ed-pop").getBoundingClientRect();
      return ids.map((i) => document.querySelector(`[data-fa-t="${i}"]`).getBoundingClientRect())
        .some((r) => !(p.right <= r.left || p.left >= r.right || p.bottom <= r.top || p.top >= r.bottom));
    }, [titulo.id, parrafo.id]);
    expect(choca, id).toBe(false);
  }
  await shot(page, "02-computador-editando");
});
