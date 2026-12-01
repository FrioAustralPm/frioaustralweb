/* Textos, horario y contacto: se editan en el panel (Páginas del sitio) y se ven en la página pública.
   API simulada con la MISMA validación del servidor (api/_lib/textos.js). No toca datos reales. */
const { test, expect } = require("./lib/test");
const AxeBuilder = require("@axe-core/playwright").default;
const { instalar } = require("./lib/mock");
const T = require("../assets/fa-textos.js");

const PUBLICAS = ["index.html", "taller.html", "cursos.html", "tienda.html", "gratis.html", "comunidad.html", "planes.html"];
const campo = (page, id) => page.locator(`#t-${id.replace(/\./g, "\\.")}`);

test("sin cambios guardados, ninguna página pública cambia ni un texto", async ({ page }) => {
  await instalar(page);
  for (const f of PUBLICAS) {
    await page.goto("/" + f);
    await page.evaluate(() => window.FA_TEXTOS_READY);
    await page.waitForTimeout(1800); /* deja terminar la animación de la cifra de seguidores (ya existía) */
    const r = await page.evaluate(async (f) => {
      const src = new DOMParser().parseFromString(await (await fetch("/" + f)).text(), "text/html");
      const q = (d) => [...d.querySelectorAll("[data-fa-t],[data-fa-hora]")].map((e) => (e.getAttribute("data-fa-t") || e.getAttribute("data-fa-hora")) + " = " + e.innerHTML);
      /* los botones que el sitio ya pasaba a «Próximamente» (cursos sin link de pago) quedan fuera: es comportamiento previo */
      const fuera = [...document.querySelectorAll("[data-fa-t],[data-fa-hora]")].map((e) => !!e.closest(".is-soon"));
      return { antes: q(src).filter((_, i) => !fuera[i]), despues: q(document).filter((_, i) => !fuera[i]) };
    }, f);
    const antes = r.antes, despues = r.despues;
    expect(despues, f).toEqual(antes);
    expect(await page.locator("[data-fa-cambiado]").count(), f).toBe(0);
  }
});

test("editar un título del Taller en el panel y verlo en la página pública (con su parte resaltada)", async ({ page }) => {
  const S = await instalar(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/equipo.html#/paginas/taller");
  await page.getByRole("link", { name: "Textos", exact: true }).click();
  await expect(page).toHaveURL(/#\/paginas\/taller\/textos$/);   /* editor visual (editor-visual.spec.js) */
  await page.getByRole("link", { name: "Ver los textos en lista (con buscador)" }).click();
  await expect(page).toHaveURL(/#\/paginas\/taller\/lista$/);
  const t = T.TEXTOS.find((x) => x.p === "taller" && x.e === "Título principal");
  const c = campo(page, t.id);
  await expect(c.getByLabel("Título principal")).toHaveValue(t.d);
  await expect(c.getByText("Original del sitio")).toBeVisible();
  await expect(c.getByRole("button", { name: "Guardar" })).toBeDisabled();
  await c.getByLabel("Título principal").fill("Llega cuando quieras. *Te atendemos al tiro.*");
  await expect(c.getByText("Sin guardar")).toBeVisible();
  await c.getByRole("button", { name: "Guardar" }).click();
  await expect(page.getByText("Listo: el texto ya está guardado y ya se ve en el sitio.")).toBeVisible();
  await expect(campo(page, t.id).getByText(/^Cambiado el/)).toBeVisible();
  await expect(campo(page, t.id).getByText(`Texto original: «${t.d.replace(/\*/g, "")}»`)).toBeVisible();
  expect(S.texts).toEqual([expect.objectContaining({ id: t.id, body: "Llega cuando quieras. *Te atendemos al tiro.*" })]);

  await page.goto("/taller.html");
  const h1 = page.locator(`[data-fa-t="${t.id}"]`);
  await expect(h1).toHaveText("Llega cuando quieras. Te atendemos al tiro.");
  await expect(h1.locator("span.hot-text")).toHaveText("Te atendemos al tiro.");

  /* buscar y volver al original */
  await page.goto("/equipo.html#/paginas/taller/lista");
  await page.getByLabel("Buscar un texto en esta página").fill("atendemos");
  await expect(page.locator(".fap-txt:visible")).toHaveCount(1);
  await campo(page, t.id).getByRole("button", { name: "Volver al texto original" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Volver al texto original" }).click();
  await expect(page.getByText("Listo: volvió el texto original del sitio.")).toBeVisible();
  expect(S.texts).toEqual([]);
  await page.goto("/taller.html");
  await expect(page.locator(`[data-fa-t="${t.id}"]`)).toHaveText(t.d.replace(/\*/g, ""));
});

test("el pie de página se cambia una vez y se ve en todas las páginas", async ({ page }) => {
  const S = await instalar(page);
  await page.goto("/equipo.html#/paginas/comun/lista");
  const id = "comun.pie-span-cursos-disponibles-con-pago";
  await campo(page, id).locator("[data-in]").fill("Cursos con pago seguro y garantía de 7 días.");
  await campo(page, id).getByRole("button", { name: "Guardar" }).click();
  await expect(page.getByText("Listo: el texto ya está guardado y ya se ve en el sitio.")).toBeVisible();
  expect(S.texts.map((r) => r.id)).toEqual([id]);
  for (const f of ["index.html", "cursos.html", "planes.html"]) {
    await page.goto("/" + f);
    await expect(page.locator(`footer [data-fa-t="${id}"]`), f).toHaveText("Cursos con pago seguro y garantía de 7 días.");
  }
});

test("horario: abrir el sábado medio día y verlo en Taller e Inicio (y el aviso Abierto/Cerrado usa el horario nuevo)", async ({ page }) => {
  const S = await instalar(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/equipo.html#/paginas/horario");
  const sab = page.locator('.fap-hr-dia[data-d="6"]');
  await expect(sab.getByText("Cerrado")).toBeVisible();
  await sab.getByText("Cerrado").click();
  await sab.getByLabel("Sábado: abre a las").fill("10:00");
  await sab.getByLabel("Sábado: cierra a las").fill("13:00");
  await expect(page.locator("#hrPrev")).toHaveText("Lunes a viernes, 9:00 a 18:00 · Sábado, 10:00 a 13:00");
  /* horas al revés: no deja guardar y explica */
  await sab.getByLabel("Sábado: cierra a las").fill("09:00");
  await expect(page.getByText("El sábado: la hora de cierre debe ser después de la de apertura.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Guardar horario" })).toBeDisabled();
  await sab.getByLabel("Sábado: cierra a las").fill("13:00");
  await page.getByRole("button", { name: "Guardar horario" }).click();
  await expect(page.getByText("Listo: el horario quedó guardado y ya se ve en el sitio.")).toBeVisible();
  expect(JSON.parse(S.texts.find((r) => r.id === "ajustes.horario").body).dias["6"]).toEqual([["10:00", "13:00"]]);

  await page.goto("/taller.html");
  await expect(page.locator('[data-fa-hora="largo"]')).toHaveText("Lunes a viernes, 9:00 a 18:00 · Sábado, 10:00 a 13:00");
  await expect(page.locator('[data-fa-hora="ficha"]')).toHaveText("Lunes a Viernes · 9:00 – 18:00 · Sábado · 10:00 – 13:00");
  const estado = await page.evaluate(() => window.FA_HORARIO.estado(window.FA_HORARIO.actual(), { d: 6, min: 11 * 60 }).texto);
  expect(estado).toBe("Abierto ahora · por orden de llegada");
  await page.goto("/index.html");
  const b = page.locator('[data-fa-hora="corto-b"]');
  await expect(b).toHaveText("Lun a Vie · 9:00 a 18:00 · Sáb · 10:00 a 13:00");
  await expect(b.locator("b")).toHaveText(["Lun a Vie", "Sáb"]);
  await expect(page.locator('[data-fa-hora="corto"]')).toHaveText("Lun a Vie · 9:00 a 18:00 · Sáb · 10:00 a 13:00");
});

test("contacto: cambiar el WhatsApp del taller cambia todos sus botones y el número escrito", async ({ page }) => {
  const S = await instalar(page);
  await page.goto("/equipo.html#/paginas/horario");
  await page.getByLabel("WhatsApp del taller").fill("+56 9 1234 5678");
  await page.getByRole("button", { name: "Guardar contacto" }).click();
  await expect(page.getByText("Listo: los datos de contacto quedaron guardados y ya se ven en el sitio.")).toBeVisible();
  expect(JSON.parse(S.texts.find((r) => r.id === "ajustes.contacto").body).waTaller).toBe("+56 9 1234 5678");
  await page.goto("/index.html");
  await page.evaluate(() => window.FA_TEXTOS_READY);
  const hrefs = await page.evaluate(() => [...document.querySelectorAll('a[href*="wa.me/"]')].map((a) => a.getAttribute("href")));
  expect(hrefs.length).toBeGreaterThan(2);
  expect(hrefs.filter((h) => h.includes("wa.me/56987785601"))).toEqual([]);
  expect(hrefs.filter((h) => h.includes("wa.me/56912345678")).length).toBeGreaterThan(2);
  expect(await page.evaluate(() => [...document.querySelectorAll('a[href^="tel:"]')].map((a) => a.getAttribute("href")))).toContain("tel:+56987785601");
  /* número mal escrito: no se guarda */
  await page.goto("/equipo.html#/paginas/horario");
  await page.getByLabel("Teléfono del taller").fill("llamar");
  await page.getByRole("button", { name: "Guardar contacto" }).click();
  await expect(page.getByText(/Revisa «Teléfono del taller»/)).toBeVisible();
});

test("lo que parece código se guarda y se ve como texto (sin ejecutar nada)", async ({ page }) => {
  const S = await instalar(page);
  let alerta = false; page.on("dialog", (d) => { alerta = true; d.dismiss(); });
  const id = "taller.012";
  await page.goto("/equipo.html#/paginas/taller/lista");
  const malo = '<img src=x onerror="alert(1)"> <script>alert(2)</script>';
  await campo(page, id).locator("[data-in]").fill(malo);
  await campo(page, id).getByRole("button", { name: "Guardar" }).click();
  await expect(page.getByText("Listo: el texto ya está guardado y ya se ve en el sitio.")).toBeVisible();
  await page.goto("/taller.html");
  const el = page.locator(`[data-fa-t="${id}"]`);
  await expect(el).toHaveText(malo);
  expect(await el.locator("img,script").count()).toBe(0);
  await page.waitForTimeout(300);
  expect(alerta).toBe(false);
  expect(S.texts[0].body).toBe(malo);
});

test("si la lista de textos no responde, el sitio se ve con sus textos de siempre", async ({ page }) => {
  const S = await instalar(page);
  S.texts.push({ id: "taller.012", body: "No debería verse", updated_at: new Date().toISOString() });
  S.publicFail = true;
  await page.goto("/taller.html");
  await page.evaluate(() => window.FA_TEXTOS_READY);
  await expect(page.locator('[data-fa-t="taller.012"]')).toHaveText(T.por("taller.012").d.replace(/\*/g, ""));
});

for (const vp of [{ n: "celular", width: 390, height: 844 }, { n: "zoom 200 %", width: 720, height: 450 }, { n: "escritorio", width: 1440, height: 900 }]) {
  test(`${vp.n}: Textos y Horario sin desborde horizontal y axe sin problemas graves`, async ({ page }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await instalar(page);
    for (const h of ["#/paginas", "#/paginas/inicio/lista", "#/paginas/cursos/lista", "#/paginas/horario", "#/paginas/comun/lista", "#/paginas/inicio/textos", "#/paginas/comun"]) {
      await page.goto("/equipo.html" + h);
      await page.waitForTimeout(800);
      const d = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth }));
      expect(d.sw, `${h} desborda`).toBeLessThanOrEqual(d.iw);
      const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"]).disableRules(["region"]).exclude("#edFrame").analyze();   /* el iframe del editor visual es la página pública (se revisa aparte) */
      expect(r.violations.filter((x) => ["serious", "critical"].includes(x.impact)).map((x) => x.id + ": " + x.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")), h).toEqual([]);
    }
  });
}
