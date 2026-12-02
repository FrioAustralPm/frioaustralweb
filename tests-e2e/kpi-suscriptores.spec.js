/* KPI reales, quién ha escrito y compras de Hotmart por asignar (API simulada; no toca datos reales). */
const { test, expect } = require("./lib/test");
const { instalar } = require("./lib/mock");
const fs = require("fs");

const SHOTS = process.env.FA_SHOTS || "";
const foto = async (page, n) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: `${SHOTS}/${n}.png`, fullPage: true }); } };

for (const vp of [{ n: "escritorio", width: 1440, height: 900 }, { n: "celular", width: 390, height: 844 }]) {
  test(`Resumen (${vp.n}): total de suscriptores, quién escribió y compras por asignar`, async ({ page }) => {
    await page.setViewportSize(vp);
    await instalar(page);
    await page.goto("/equipo.html#/resumen");
    const kp = page.locator(".fap-kpi");
    await expect(kp.filter({ hasText: "Suscriptores activos" }).locator(".big").first()).toHaveText("3");
    await expect(kp.filter({ hasText: "Suscriptores activos" })).toContainText("3 cuentas creadas");
    await expect(kp.filter({ hasText: "Suscriptores activos" })).toContainText("1 pagó y aún no crea su cuenta");
    await expect(kp.filter({ hasText: "Personas esperando respuesta" })).toContainText("2 personas han escrito en total");
    await expect(kp.filter({ hasText: "Compras en línea" })).toContainText("1 compra espera que le asignes un plan");
    await expect(kp.filter({ hasText: "Compras en línea" }).getByRole("link", { name: "Asignar plan" })).toBeVisible();
    await foto(page, `resumen-${vp.n}`);
  });

  test(`Accesos (${vp.n}): asignar el plan a una compra desconocida la activa`, async ({ page }) => {
    await page.setViewportSize(vp);
    const S = await instalar(page);
    await page.goto("/equipo.html#/accesos");
    const sec = page.getByRole("region", { name: "Compras por asignar" });
    await expect(sec).toContainText("Suscripción Frío Austral");
    await expect(sec).toContainText("compra@correo.cl");
    await expect(sec).toContainText("073qzzgo");
    await foto(page, `accesos-${vp.n}`);
    await sec.getByRole("button", { name: "Plan Técnico" }).click();
    await expect(page.getByRole("dialog")).toContainText("073qzzgo");
    await page.getByRole("dialog").getByRole("button", { name: "Sí, asignar plan" }).click();
    await expect(page.getByText("Listo: el plan quedó asignado y la compra ya se aplicó.").first()).toBeVisible();
    await expect(page.getByRole("region", { name: "Compras por asignar" })).toHaveCount(0);
    expect(S.api("plan-map")[0].body).toEqual({ code: "073qzzgo", plan: "pro" });
    await expect(page.locator("#aList")).toContainText("compra@correo.cl");
  });

  test(`Mensajes (${vp.n}): cada persona muestra si ha escrito y el filtro «Han escrito»`, async ({ page }) => {
    await page.setViewportSize(vp);
    await instalar(page);
    await page.goto("/equipo.html#/mensajes");
    await expect(page.locator("#mList")).toContainText("Ha escrito 1 vez");
    await page.getByRole("button", { name: "Han escrito" }).click();
    await expect(page.locator("#mList li")).toHaveCount(2);
    await page.getByRole("button", { name: "Todos" }).click();
    await expect(page.locator("#mList")).toContainText("Aún no ha escrito");
    await foto(page, `mensajes-${vp.n}`);
  });
}
