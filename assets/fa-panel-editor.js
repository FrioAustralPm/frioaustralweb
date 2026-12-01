/* Panel del equipo · «Páginas del sitio» › Textos: EDITOR VISUAL.
   Muestra la página real del sitio (mismo diseño, dentro de un iframe del mismo sitio con ?fa-editar=1) y cada texto
   que se puede cambiar queda editable ahí mismo, con un borde que lo marca. Al final hay un solo «Guardar cambios».
   - Los textos son los mismos del catálogo (assets/fa-textos.js, atributo data-fa-t). Se guardan con /api/admin
     (text-save), que valida y solo deja escribir a cuentas del equipo.
   - Seguridad: se edita como TEXTO (contenteditable="plaintext-only"; al pegar solo entra texto). Se lee con
     FA_TEXTOS_APLICAR.leer() (texto plano, *así* = resaltado) y el sitio lo pinta con textContent. Nunca HTML.
   - Los enlaces de la página no se abren mientras se edita (para no salir del editor).
   - Volver al texto original: en la burbuja de cada texto; queda listo para guardar junto con lo demás. */
(function () {
  const FAP = window.FAP, { $, $$, esc, ico } = FAP, T = window.FA_TEXTOS;
  if (!FAP || !T) return;
  const err = (e) => e.friendly || FAP.friendly(e);
  const plano = (s) => String(s || "").replace(/\*/g, "").replace(/\n/g, " ");
  const recorta = (s, n) => { s = plano(s); return s.length > n ? s.slice(0, n - 1) + "…" : s; };
  const ESTILO = `
[data-fa-ed]{outline:2px dashed rgba(79,208,245,.85)!important;outline-offset:3px!important;cursor:text!important;border-radius:3px;-webkit-user-select:text!important;user-select:text!important;transition:none!important}
[data-fa-ed]:hover{outline-style:solid!important;outline-color:#4fd0f5!important;background-color:rgba(79,208,245,.16)!important}
[data-fa-ed]:focus{outline:3px solid #ffd166!important;outline-offset:3px!important;background-color:rgba(255,209,102,.16)!important}
[data-fa-ed].fa-ed-sucio{outline:3px solid #ffd166!important;background-color:rgba(255,209,102,.22)!important}
[data-fa-ed].fa-ed-mal{outline:3px solid #ff7b75!important;background-color:rgba(255,123,117,.2)!important}
:focus-within,.ticker-track:hover{animation-play-state:paused!important}
#fa-ed-pop{position:fixed;z-index:2147483646;max-width:min(420px,calc(100vw - 16px));box-sizing:border-box;padding:10px 12px;border-radius:12px;background:#0a0f16;color:#eef4f8;border:1.5px solid #4fd0f5;box-shadow:0 10px 30px rgba(0,0,0,.55);pointer-events:none;font:600 14px/1.35 Manrope,system-ui,sans-serif;text-align:left;letter-spacing:0;text-transform:none}
#fa-ed-pop[hidden]{display:none!important}
#fa-ed-pop .k{display:block;color:#a6e6ff;font-weight:800;font-size:13px;margin:0 0 2px}
#fa-ed-pop .n{display:block;color:#9aabbb;font-weight:600;font-size:12.5px;margin:0 0 8px}
#fa-ed-pop .b{display:flex;flex-wrap:wrap;gap:8px}
#fa-ed-pop button,#fa-ed-fin button{all:unset;box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;min-height:40px;padding:0 14px;border-radius:999px;font:800 14px/1 Manrope,system-ui,sans-serif;cursor:pointer;border:1.5px solid #2a3440;color:#eef4f8;background:#101823}
#fa-ed-pop button{pointer-events:auto}
#fa-ed-pop button:focus-visible,#fa-ed-fin button:focus-visible{outline:3px solid #ffd166;outline-offset:2px}
#fa-ed-pop button[hidden]{display:none}
#fa-ed-fin{box-sizing:border-box;margin:0;padding:28px 16px 40px;background:#05070b;border-top:2px dashed #4fd0f5;text-align:center;color:#eef4f8;font:600 16px/1.4 Manrope,system-ui,sans-serif}
#fa-ed-fin p{margin:0 auto 14px;max-width:560px}
#fa-ed-fin button{min-height:54px;padding:0 30px;font-size:17px;background:#e0191f;border-color:#e0191f;color:#fff}
#fa-ed-fin button[disabled]{opacity:.45;cursor:not-allowed}`;

  const paginaDe = (slug) => T.PAGINAS.find((p) => p.slug === slug);
  const hrefDe = (pg) => pg.href || "index.html";
  const destino = (s) => "#/paginas/" + s + (s !== "horario" && FAP.textos.tieneFotos(s) ? "/textos" : "");
  const editable = (slug, t) => !!t && (t.p === slug || (slug !== "comun" && t.p === "comun"));

  async function render(main, slug) {
    const pg = paginaDe(slug);
    if (!pg) { FAP.go("#/paginas"); return; }
    FAP.setTitle("Textos · " + pg.nombre);
    let alive = true, items = null, W = null, D = null, AP = null;
    const ed = new Map();            /* id -> { t, els:[], base } */
    let sucios = new Set(), guardando = false, actual = null, popTimer = null;

    main.innerHTML = `<div class="fap-page fap-txtpage fap-ed">
      <div class="fap-head"><div>${FAP.textosTabs(slug, "textos")}</div></div>
      <div class="fap-field fap-ed-sel"><label for="edPg">Página que estás cambiando</label><select id="edPg">${FAP.textos.paginas().map((p) => `<option value="${esc(destino(p.slug))}" ${p.slug === slug ? "selected" : ""}>${esc(p.nombre)}</option>`).join("")}</select></div>
      <div class="fap-strip info fap-ed-help"><p><b>Toca el texto que quieres cambiar y escribe encima.</b> Los que se pueden cambiar tienen <b>borde celeste</b>. Al terminar, toca <b>Guardar cambios</b>: el sitio se actualiza al instante. ${pg.nota ? esc(pg.nota) + " " : ""}${slug === "comun" ? "" : "El menú y el pie de página cambian en todas las páginas."}</p></div>
      <div class="fap-ed-tools">
        <div class="fap-ed-modo" role="group" aria-label="Ver la página como"><span class="fap-help">Ver como:</span><button type="button" class="fap-btn sec sm" data-modo="pc" aria-pressed="true">Computador</button><button type="button" class="fap-btn sec sm" data-modo="cel" aria-pressed="false">Celular</button></div>
        <p class="fap-help" id="edInfo" role="status" aria-live="polite">Cargando la página…</p>
      </div>
      <div class="fap-ed-frame" data-modo="pc"><iframe id="edFrame" title="Página «${esc(pg.nombre)}» del sitio, con sus textos editables" src="${esc(hrefDe(pg))}?fa-editar=1"></iframe><div class="fap-ed-cargando" id="edLoad"><div class="fap-skel"></div></div></div>
      <div class="fap-ed-bar" role="region" aria-label="Guardar los cambios de esta página">
        <p id="edN" role="status" aria-live="polite">No hay cambios sin guardar.</p>
        <div class="fap-ed-btns"><button type="button" class="fap-btn sec" id="edUndo" disabled>Deshacer cambios</button><button type="button" class="fap-btn" id="edSave" disabled>Guardar cambios</button></div>
      </div>
      <p class="fap-help fap-ed-nota">Algunos textos solo se ven en el celular o al abrir un menú o una pestaña: ábrelos dentro de la página, usa «Ver como: Celular» o la lista.</p>
      <div class="fap-ed-links"><a class="fap-btn sec sm" href="#/paginas/${esc(slug)}/lista">Ver los textos en lista (con buscador)</a><a class="fap-btn sec sm" href="${esc(hrefDe(pg))}" target="_blank" rel="noopener">Ver esta página en el sitio ${ico("ext")}</a></div></div>`;
    const frame = $("#edFrame", main), info = $("#edInfo", main), nTxt = $("#edN", main), bSave = $("#edSave", main), bUndo = $("#edUndo", main);

    /* ---------- modo computador / celular ---------- */
    $$(".fap-ed-modo [data-modo]", main).forEach((b) => b.addEventListener("click", () => {
      $(".fap-ed-frame", main).dataset.modo = b.dataset.modo;
      $$(".fap-ed-modo [data-modo]", main).forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    }));

    /* ---------- estado ---------- */
    const leer = (id) => AP.leer(ed.get(id).els[0]);
    function pintarEstado() {
      const n = sucios.size;
      nTxt.innerHTML = n ? `<b>${n} ${n === 1 ? "texto cambiado" : "textos cambiados"} sin guardar.</b> Toca «Guardar cambios» para publicarlos.` : "No hay cambios sin guardar.";
      bSave.disabled = !n || guardando; bUndo.disabled = !n || guardando;
      const fin = D && D.getElementById("fa-ed-fin");
      if (fin) { $("button", fin).disabled = !n || guardando; $("p", fin).textContent = n ? `Tienes ${n} ${n === 1 ? "texto cambiado" : "textos cambiados"} sin guardar.` : "¿Terminaste? Cuando cambies un texto, guárdalo aquí."; }
    }
    function marcar(id) {
      const e = ed.get(id), v = leer(id), sucio = v !== e.base;
      if (sucio) sucios.add(id); else sucios.delete(id);
      e.els.forEach((el) => { el.classList.toggle("fa-ed-sucio", sucio); el.classList.remove("fa-ed-mal"); });
      pintarEstado();
      if (actual && actual.id === id) pop(actual.el);
    }
    function poner(id, valor) { ed.get(id).els.forEach((el) => AP.aplicar(el, valor, D)); marcar(id); }

    /* ---------- burbuja de ayuda sobre el texto que se está cambiando ---------- */
    function pop(el) {
      const p = D.getElementById("fa-ed-pop"), id = el.getAttribute("data-fa-t"), e = ed.get(id), t = e.t, v = leer(id);
      actual = { id, el };
      $(".k", p).textContent = t.e + (t.p === "comun" && slug !== "comun" ? " · menú o pie (se cambia en todas las páginas)" : "");
      $(".n", p).textContent = v === t.d ? "Este es el texto original del sitio." : `Texto original: «${recorta(t.d, 120)}»`;
      $("[data-undo]", p).hidden = v === e.base;
      $("[data-orig]", p).hidden = v === t.d;
      const r = el.getBoundingClientRect();
      if (r.bottom < 0 || r.top > W.innerHeight) { p.hidden = true; return; }   /* el texto salió de la pantalla */
      p.hidden = false;
      const vw = D.documentElement.clientWidth, h = p.offsetHeight, w = p.offsetWidth;
      const alto = (y) => Math.max(6, Math.min(y, W.innerHeight - h - 6)) + "px";
      /* en computador va al costado del texto (si cabe), para no tapar el título ni los textos de arriba o abajo */
      if (vw >= 900 && r.right + 12 + w <= vw - 8) { p.style.top = alto(r.top); p.style.left = (r.right + 12) + "px"; return; }
      if (vw >= 900 && r.left - 12 - w >= 8) { p.style.top = alto(r.top); p.style.left = (r.left - 12 - w) + "px"; return; }
      let top = r.top - h - 10; if (top < 6) top = Math.min(r.bottom + 10, W.innerHeight - h - 6);
      p.style.top = Math.max(6, top) + "px";
      p.style.left = Math.max(8, Math.min(r.left, vw - w - 8)) + "px";
    }
    const ocultarPop = () => { const p = D && D.getElementById("fa-ed-pop"); if (p) p.hidden = true; actual = null; };

    /* ---------- preparar la página dentro del iframe ---------- */
    function preparar() {
      W = frame.contentWindow; D = frame.contentDocument; AP = W && W.FA_TEXTOS_APLICAR;
      if (!D || !AP || !W.FA_EDITAR) { info.textContent = "No se pudo abrir la página para editarla. Recarga el panel."; return; }
      ed.clear(); sucios = new Set();
      const guardados = {}; (items || []).forEach((it) => { guardados[it.id] = it.body; });
      /* plantillas (íconos y partes resaltadas) antes de tocar nada; luego lo guardado, igual que en el sitio */
      $$("[data-fa-t]", D).forEach((el) => AP.plantilla(el));
      AP.aplicarTodo(D, guardados);
      const st = D.createElement("style"); st.id = "fa-ed-estilo"; st.textContent = ESTILO; D.head.appendChild(st);
      $$("[data-fa-t]", D).forEach((el) => {
        const id = el.getAttribute("data-fa-t"), t = T.por(id);
        if (!editable(slug, t) || el.classList.contains("is-soon") || el.closest(".is-soon")) return;
        if (!ed.has(id)) ed.set(id, { t, els: [], base: null });
        ed.get(id).els.push(el);
        el.setAttribute("data-fa-ed", "");
        el.contentEditable = "plaintext-only";
        if (el.contentEditable !== "plaintext-only") el.contentEditable = "true";
        el.spellcheck = true;
        Array.prototype.forEach.call(el.children, (c) => { if (c.tagName !== "BR" && c.getAttribute("aria-hidden") === "true") c.contentEditable = "false"; });
        const oculto = el.closest('[aria-hidden="true"]'); if (oculto) oculto.removeAttribute("aria-hidden");
      });
      ed.forEach((e, id) => { e.base = AP.leer(e.els[0]); });
      /* burbuja y botón final */
      const p = D.createElement("div"); p.id = "fa-ed-pop"; p.hidden = true; p.setAttribute("role", "status");
      p.innerHTML = `<span class="k"></span><span class="n"></span><span class="b"><button type="button" data-undo>Deshacer</button><button type="button" data-orig>Volver al texto original</button></span>`;
      D.body.appendChild(p);
      const fin = D.createElement("section"); fin.id = "fa-ed-fin"; fin.setAttribute("aria-label", "Guardar los cambios");
      fin.innerHTML = `<p></p><button type="button" data-save>Guardar cambios</button>`;
      D.body.appendChild(fin);
      p.addEventListener("mousedown", (ev) => ev.preventDefault());   /* que el texto no pierda el foco */
      $("[data-undo]", p).addEventListener("click", () => { if (!actual) return; const id = actual.id; poner(id, ed.get(id).base); actual && actual.el.focus(); });
      $("[data-orig]", p).addEventListener("click", () => { if (!actual) return; const id = actual.id; poner(id, ed.get(id).t.d); actual && actual.el.focus(); });
      $("button", fin).addEventListener("click", guardar);

      /* eventos de la página: escribir, pegar solo texto, no abrir enlaces */
      D.addEventListener("click", (ev) => {
        const a = ev.target.closest && ev.target.closest("a[href]");
        const enTexto = ev.target.closest && ev.target.closest("[data-fa-ed]");
        if (a || (enTexto && enTexto.closest("summary,label"))) ev.preventDefault();
      }, true);
      D.addEventListener("submit", (ev) => ev.preventDefault(), true);
      D.addEventListener("input", (ev) => { const el = ev.target.closest && ev.target.closest("[data-fa-ed]"); if (!el) return; const id = el.getAttribute("data-fa-t"), e = ed.get(id), v = AP.leer(el);
        if (v.length > T.MAX) { info.textContent = `Ese texto es muy largo (máximo ${T.MAX} letras).`; el.classList.add("fa-ed-mal"); }
        e.els.forEach((x) => { if (x !== el) AP.aplicar(x, v, D); });   /* el mismo texto repetido en la página */
        marcar(id); }, true);
      D.addEventListener("paste", (ev) => { const el = ev.target.closest && ev.target.closest("[data-fa-ed]"); if (!el) return; ev.preventDefault();
        let s = (ev.clipboardData && ev.clipboardData.getData("text/plain")) || "";
        if (!ed.get(el.getAttribute("data-fa-t")).t.l) s = s.replace(/\s*\n\s*/g, " ");
        D.execCommand("insertText", false, s); }, true);
      D.addEventListener("drop", (ev) => { if (ev.target.closest && ev.target.closest("[data-fa-ed]")) ev.preventDefault(); }, true);
      D.addEventListener("keydown", (ev) => { const el = ev.target.closest && ev.target.closest("[data-fa-ed]"); if (!el) return; ev.stopPropagation();
        if (ev.key === "Escape") { el.blur(); return; }
        if (ev.key === "Enter") { ev.preventDefault(); if (ed.get(el.getAttribute("data-fa-t")).t.l) D.execCommand("insertLineBreak"); else el.blur(); }
        if ((ev.ctrlKey || ev.metaKey) && /^[bius]$/i.test(ev.key)) ev.preventDefault();   /* sin negritas ni formatos */
      }, true);
      D.addEventListener("focusin", (ev) => { const el = ev.target.closest && ev.target.closest("[data-fa-ed]"); if (!el) return; clearTimeout(popTimer); pop(el); });
      D.addEventListener("focusout", () => { clearTimeout(popTimer); popTimer = setTimeout(() => { const a = D.activeElement; if (!a || !a.closest || !a.closest("[data-fa-ed],#fa-ed-pop")) ocultarPop(); }, 150); });
      W.addEventListener("scroll", () => { if (actual) pop(actual.el); }, { passive: true });
      W.addEventListener("resize", () => { if (actual) pop(actual.el); });
      /* abre preguntas frecuentes y desplegables para que sus textos se vean */
      $$("details", D).forEach((d) => { if ($("[data-fa-ed]", d)) d.open = true; });

      $("#edLoad", main).hidden = true;
      info.textContent = `${ed.size} ${ed.size === 1 ? "texto se puede" : "textos se pueden"} cambiar en esta página.`;
      pintarEstado();
    }

    /* ---------- guardar todo junto ---------- */
    async function guardar() {
      if (guardando || !sucios.size) return;
      const ids = [...sucios];
      const vacio = ids.find((id) => !leer(id));
      if (vacio) {
        const e = ed.get(vacio); e.els.forEach((x) => x.classList.add("fa-ed-mal")); e.els[0].scrollIntoView({ block: "center" }); e.els[0].focus();
        FAP.aviso(`El texto «${e.t.e}» quedó vacío. Escribe algo o usa «Volver al texto original».`, "bad"); return;
      }
      guardando = true; pintarEstado(); bSave.classList.add("spin"); nTxt.textContent = "Guardando…";
      const malos = [];
      for (const id of ids) {
        const v = leer(id);
        try {
          const r = await FAP.api("text-save", { body: { id, body: v } });
          items = (items || []).filter((x) => x.id !== id);
          if (!r.original) items.push({ id, body: r.body, updatedAt: r.updatedAt });
          ed.get(id).base = v;
        } catch (e) {
          if (e.handled) { guardando = false; bSave.classList.remove("spin"); pintarEstado(); return; }
          malos.push({ id, msg: err(e) });
        }
      }
      FAP.cache.texts = { ok: true, items };
      guardando = false; bSave.classList.remove("spin");
      ids.forEach((id) => marcar(id));
      malos.forEach((m) => ed.get(m.id).els.forEach((x) => x.classList.add("fa-ed-mal")));
      const ok = ids.length - malos.length;
      if (malos.length) FAP.aviso(`${ok ? `Se guardaron ${ok}, pero ` : ""}${malos.length === 1 ? "un texto no se pudo guardar" : malos.length + " textos no se pudieron guardar"} (marcados en rojo): ${malos[0].msg}`, "bad");
      else FAP.aviso(`Listo: ${ok === 1 ? "el cambio quedó guardado" : `los ${ok} cambios quedaron guardados`} y ya se ve${ok === 1 ? "" : "n"} en el sitio. Si tienes la página abierta, recárgala.`, "ok");
      pintarEstado();
    }
    bSave.addEventListener("click", guardar);
    bUndo.addEventListener("click", () => { [...sucios].forEach((id) => poner(id, ed.get(id).base)); ocultarPop(); });

    /* ---------- no perder cambios sin guardar ---------- */
    const antesDeSalir = (ev) => { if (sucios.size) { ev.preventDefault(); ev.returnValue = ""; } };
    window.addEventListener("beforeunload", antesDeSalir);
    async function salir(href) {
      const r = await FAP.confirmar({ titulo: "¿Salir sin guardar?", cuerpo: `<p>Cambiaste ${sucios.size} ${sucios.size === 1 ? "texto" : "textos"} y todavía no ${sucios.size === 1 ? "lo" : "los"} guardas.</p>`, ok: "Guardar y salir", extra: "Salir sin guardar" });
      if (r === "ok") { await guardar(); if (sucios.size) return false; }
      else if (r !== "extra") return false;
      sucios = new Set(); FAP.go(href); return true;
    }
    const alNavegar = (ev) => {
      const a = ev.target.closest && ev.target.closest('a[href^="#"]');
      if (!a || !sucios.size) return;
      ev.preventDefault(); ev.stopPropagation();
      salir(a.getAttribute("href"));
    };
    const sel = $("#edPg", main);
    sel.addEventListener("change", async () => {
      const h = sel.value;
      if (!sucios.size) return FAP.go(h);
      if (!(await salir(h))) sel.value = destino(slug);
    });
    document.addEventListener("click", alNavegar, true);

    /* ---------- cargar ---------- */
    let listo = 0;
    const intentar = () => { if (alive && items && frame.contentDocument && frame.contentDocument.readyState === "complete" && frame.contentWindow.FA_TEXTOS_APLICAR) preparar(); };
    frame.addEventListener("load", () => { listo++; intentar(); });
    try { items = (await FAP.get("texts", true)).items || []; }
    catch (e) {
      if (!alive || e.handled) return () => {};
      $(".fap-ed-frame", main).innerHTML = `<div class="fap-card"><p><b>No se pudieron cargar los textos.</b></p><p class="fap-help">${esc(err(e))}</p><p style="margin-top:12px"><button type="button" class="fap-btn" id="edRe">Reintentar</button></p></div>`;
      $("#edRe", main).onclick = () => FAP.go(location.hash) ; info.textContent = "";
    }
    if (listo) intentar();
    return () => { alive = false; window.removeEventListener("beforeunload", antesDeSalir); document.removeEventListener("click", alNavegar, true); };
  }

  FAP.editor = { render };
})();
