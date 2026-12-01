/* Panel del equipo · «Páginas del sitio» › Textos, y «Horario y contacto».
   Cada texto del sitio (catálogo assets/fa-textos.js) aparece con su valor actual ya escrito, ordenado por página y sección.
   Guardar · Deshacer · Volver al texto original. Lo que no se cambia queda igual que siempre en el sitio.
   Seguridad: los textos se muestran y se envían como texto; el sitio los pinta con textContent (nunca HTML). */
(function () {
  const FAP = window.FAP, { $, $$, esc, ico } = FAP, T = window.FA_TEXTOS, HOR = window.FA_HORARIO, M = window.FA_PANEL_MAPA;
  const err = (e) => e.friendly || FAP.friendly(e);
  const CONT = { telTaller: "+56 9 8778 5601", waTaller: "+56 9 8778 5601", waCursos: "+56 9 6102 9188", direccion: "Augusto Goecke 296", ciudad: "Puerto Montt" };
  const CONT_CAMPOS = [
    ["telTaller", "Teléfono del taller", "Se usa en los enlaces para llamar y donde aparece el número escrito.", "tel"],
    ["waTaller", "WhatsApp del taller", "Todos los botones «WhatsApp taller» abren este número.", "tel"],
    ["waCursos", "WhatsApp de cursos y suministros", "El número para consultas de cursos y de la tienda.", "tel"],
    ["direccion", "Dirección del taller", "Cambia la dirección escrita en el sitio, el mapa y los botones «Cómo llegar».", "text"],
    ["ciudad", "Ciudad (para el mapa)", "Solo se usa para ubicar el mapa.", "text"],
  ];
  const DIAS = HOR.ORDEN.map((d) => ({ d, nombre: HOR.LARGO[d].charAt(0).toUpperCase() + HOR.LARGO[d].slice(1) }));

  const paginas = () => T.PAGINAS.concat([{ slug: "horario", nombre: "Horario y contacto" }]);
  const nombreDe = (slug) => (paginas().find((p) => p.slug === slug) || {}).nombre || slug;
  const tieneFotos = (slug) => !!(M && M.pagina(slug));
  const hrefDe = (slug) => (T.PAGINAS.find((p) => p.slug === slug) || {}).href || "index.html";
  const byId = (items) => Object.fromEntries((items || []).map((i) => [i.id, i]));
  const plano = (s) => String(s || "").replace(/\*/g, "").replace(/\n/g, " ");
  const norm = (s) => String(s || "").replace(/\r\n?/g, "\n").split("\n").map((l) => l.replace(/[ \t\u00a0]+/g, " ").trim()).join("\n").trim();
  const sinTilde = (s) => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

  function tabs(slug, modo) {
    const pg = paginas().map((p) => `<a href="#/paginas/${p.slug}${p.slug === "horario" || !tieneFotos(p.slug) ? "" : "/textos"}" ${p.slug === slug ? 'aria-current="page"' : ""}>${esc(p.nombre)}</a>`).join("");
    const modos = slug !== "horario" && tieneFotos(slug)
      ? `<div class="fap-tabs chips" role="group" aria-label="Qué cambiar en esta página" style="margin-top:12px"><a class="fap-btn sec sm" href="#/paginas/${slug}" ${modo === "fotos" ? 'aria-current="page"' : ""}>Fotos y videos</a><a class="fap-btn sec sm" href="#/paginas/${slug}/textos" ${modo === "textos" ? 'aria-current="page"' : ""}>Textos</a></div>` : "";
    return `<nav class="fap-pgtabs" aria-label="Páginas del sitio">${pg}</nav>${modos}`;
  }
  FAP.textosTabs = tabs;

  /* ---------- textos de una página ---------- */
  async function textos(main, slug) {
    const pg = T.PAGINAS.find((p) => p.slug === slug);
    if (!pg) { FAP.go("#/paginas"); return; }
    FAP.setTitle("Textos · " + pg.nombre);
    let alive = true, items = null;
    const lista = T.dePagina(slug);
    main.innerHTML = `<div class="fap-page fap-txtpage"><div class="fap-head"><div>${tabs(slug, "textos")}</div><div class="fap-ed-links"><a class="fap-btn sec sm" href="#/paginas/${esc(slug)}/textos">Cambiar los textos sobre la página</a>${pg.href ? `<a class="fap-btn sec sm" href="${esc(pg.href)}" target="_blank" rel="noopener">Ver esta página en el sitio ${ico("ext")}</a>` : ""}</div></div>
      <div class="fap-strip info" style="margin:16px 0"><p>Cambia cualquier texto y toca <b>Guardar</b>. El cambio se ve en el sitio apenas guardas (si tienes la página abierta, recárgala). ${pg.nota ? esc(pg.nota) + " " : ""}Si algo no queda bien, usa <b>Volver al texto original</b>.</p></div>
      <div class="fap-field fap-txtfind"><label for="txQ">Buscar un texto en esta página</label><input id="txQ" type="search" autocomplete="off" placeholder="Por ejemplo: horario, WhatsApp, garantía…"></div>
      <p class="fap-help" id="txN" role="status" aria-live="polite"></p>
      <div class="fap-secs" id="txSecs"><div class="fap-skel" style="height:260px"></div></div></div>`;
    const secs = $("#txSecs", main), q = $("#txQ", main);

    function campo(t, it) {
      const cur = it ? it.body : t.d, largo = t.l || cur.includes("\n") || cur.length > 70;
      const input = largo
        ? `<textarea id="tx-${esc(t.id)}" rows="${Math.min(8, Math.max(3, Math.ceil(cur.length / 70) + (cur.match(/\n/g) || []).length))}" maxlength="${T.MAX}" data-in>${esc(cur)}</textarea>`
        : `<input id="tx-${esc(t.id)}" type="text" maxlength="${T.MAX}" value="${esc(cur)}" data-in>`;
      return `<div class="fap-card fap-txt" id="t-${esc(t.id)}" data-t="${esc(t.id)}" data-q="${esc(sinTilde(t.e + " " + t.d + " " + cur + " " + (t.g || "")))}">
        <div class="fap-field" style="margin:0"><label for="tx-${esc(t.id)}">${esc(t.e)}</label>${input}
          ${t.r ? `<small>Lo que va entre asteriscos (<b>*así*</b>) se ve resaltado, igual que ahora en el sitio.</small>` : ""}
          ${t.en ? `<small>Se ve en ${t.en === "todas" ? "todas las páginas" : "las páginas " + esc(t.en)}.</small>` : ""}</div>
        <p class="fap-help" data-orig ${it ? "" : "hidden"}>Texto original: «${esc(plano(t.d))}»</p>
        <div class="st"><span class="fap-chip ${it ? "info" : ""}" data-chip>${it ? "Cambiado el " + esc(FAP.fechaCorta(it.updatedAt)) : "Original del sitio"}</span><span class="fap-help" data-msg role="status"></span></div>
        <div class="btns"><button type="button" class="fap-btn sm" data-save disabled>Guardar</button><button type="button" class="fap-btn sec sm" data-undo hidden>Deshacer</button>${it ? `<button type="button" class="fap-btn danger sm" data-reset>Volver al texto original</button>` : ""}</div></div>`;
    }

    function paint() {
      const by = byId(items), grupos = [];
      lista.forEach((t) => { let s = grupos.find((x) => x.s === t.s); if (!s) grupos.push((s = { s: t.s, items: [] })); s.items.push(t); });
      const muchos = lista.length > 40;
      secs.innerHTML = grupos.map((g, gi) => {
        const n = g.items.filter((t) => by[t.id]).length;
        let sub = null, html = "";
        g.items.forEach((t) => { if ((t.g || null) !== sub) { sub = t.g || null; if (sub) html += `<h3 class="fap-txtsub">${esc(sub)}</h3>`; } html += campo(t, by[t.id]); });
        return `<details class="fap-sec fap-txtsec" ${!muchos || gi === 0 ? "open" : ""}><summary><span class="fap-kick">Sección</span><span class="h">${esc(g.s)}</span><span class="fap-help">${g.items.length} ${g.items.length === 1 ? "texto" : "textos"}${n ? ` · <b>${n} ${n === 1 ? "cambiado" : "cambiados"}</b>` : ""}</span></summary><div class="fap-txts">${html}</div></details>`;
      }).join("");
      $$(".fap-txt", secs).forEach(wire);
      filtrar();
    }

    function wire(card) {
      const id = card.dataset.t, t = T.por(id), inp = $("[data-in]", card), save = $("[data-save]", card), undo = $("[data-undo]", card), msg = $("[data-msg]", card);
      const actual = () => { const it = byId(items)[id]; return it ? it.body : t.d; };
      const sync = () => { const ch = norm(inp.value) !== norm(actual()); save.disabled = !ch; undo.hidden = !ch; card.classList.toggle("dirty", ch); if (ch) msg.textContent = "Sin guardar"; else if (msg.textContent === "Sin guardar") msg.textContent = ""; };
      inp.addEventListener("input", sync);
      undo.onclick = () => { inp.value = actual(); sync(); inp.focus(); };
      save.onclick = async () => {
        const v = norm(inp.value);
        if (!v) { msg.textContent = "El texto no puede quedar vacío. Si quieres el original, usa «Volver al texto original»."; inp.focus(); return; }
        save.disabled = true; save.classList.add("spin"); msg.textContent = "Guardando…";
        try {
          const r = await FAP.api("text-save", { body: { id, body: v } });
          items = (items || []).filter((x) => x.id !== id);
          if (!r.original) items.push({ id, body: r.body, updatedAt: r.updatedAt });
          FAP.cache.texts = { ok: true, items };
          FAP.aviso(r.original ? "Listo: quedó el texto original del sitio." : "Listo: el texto ya está guardado y ya se ve en el sitio.", "ok");
          repintar(card, id, r.original ? "Quedó el texto original." : "Guardado.");
        } catch (e) { save.classList.remove("spin"); save.disabled = false; if (!e.handled) { msg.textContent = err(e); FAP.aviso(err(e), "bad"); } }
      };
      const reset = $("[data-reset]", card);
      if (reset) reset.onclick = async () => {
        const r = await FAP.confirmar({ titulo: "¿Volver al texto original?", cuerpo: `<p><b>${esc(t.e)}</b></p><p>Ahora dice: «${esc(plano(actual()))}»</p><p>Volverá a decir: «${esc(plano(t.d))}»</p>`, ok: "Volver al texto original", peligro: true });
        if (r !== "ok") return;
        try {
          await FAP.api("text-reset", { body: { id } });
          items = (items || []).filter((x) => x.id !== id); FAP.cache.texts = { ok: true, items };
          FAP.aviso("Listo: volvió el texto original del sitio.", "ok");
          repintar(card, id, "Volvió el texto original.");
        } catch (e) { if (!e.handled) FAP.aviso(err(e), "bad"); }
      };
    }
    function repintar(card, id, aviso) {
      const tmp = document.createElement("div"); tmp.innerHTML = campo(T.por(id), byId(items)[id]);
      const nuevo = tmp.firstElementChild; card.replaceWith(nuevo); wire(nuevo);
      $("[data-msg]", nuevo).textContent = aviso; $("[data-in]", nuevo).focus();
      const det = nuevo.closest("details"); if (det) { const n = $$(".fap-txt", det).filter((c) => byId(items)[c.dataset.t]).length, tot = $$(".fap-txt", det).length; $("summary .fap-help", det).innerHTML = `${tot} ${tot === 1 ? "texto" : "textos"}${n ? ` · <b>${n} ${n === 1 ? "cambiado" : "cambiados"}</b>` : ""}`; }
    }
    function filtrar() {
      const v = sinTilde(q.value.trim()), n = $("#txN", main);
      let vis = 0;
      $$(".fap-txt", secs).forEach((c) => { const ok = !v || c.dataset.q.includes(v) || sinTilde($("[data-in]", c).value).includes(v); c.hidden = !ok; if (ok) vis++; });
      $$(".fap-txtsec", secs).forEach((d) => { const any = $$(".fap-txt", d).some((c) => !c.hidden); d.hidden = !any; if (v && any) d.open = true; $$(".fap-txtsub", d).forEach((h) => { let x = h.nextElementSibling, s = false; while (x && !x.classList.contains("fap-txtsub")) { if (!x.hidden) s = true; x = x.nextElementSibling; } h.hidden = !s; }); });
      n.textContent = v ? (vis ? `${vis} ${vis === 1 ? "texto encontrado" : "textos encontrados"}.` : "No encontramos ese texto en esta página. Prueba con otra palabra o revisa otra página.") : `${lista.length} textos en esta página.`;
    }
    q.addEventListener("input", filtrar);

    async function load(force) {
      try { items = (await FAP.get("texts", force)).items; if (alive) paint(); }
      catch (e) { if (!alive || e.handled) return; secs.innerHTML = `<div class="fap-card"><p><b>No se pudieron cargar los textos.</b></p><p class="fap-help">${esc(err(e))}</p><p style="margin-top:12px"><button type="button" class="fap-btn" id="txRe">Reintentar</button></p></div>`; $("#txRe", secs).onclick = () => load(true); }
    }
    load(false);
    return () => { alive = false; };
  }

  /* ---------- horario y contacto ---------- */
  async function horario(main) {
    FAP.setTitle("Horario y contacto");
    let alive = true, items = null, h = HOR.copia(HOR.POR_DEFECTO), c = Object.assign({}, CONT);
    main.innerHTML = `<div class="fap-page fap-txtpage"><div class="fap-head"><div>${tabs("horario")}</div><a class="fap-btn sec sm" href="taller.html#ubicacion" target="_blank" rel="noopener">Ver el horario en el sitio ${ico("ext")}</a></div><div id="hrBox" style="margin-top:16px"><div class="fap-skel" style="height:320px"></div></div></div>`;
    const box = $("#hrBox", main);
    const leer = (id) => { const it = byId(items)[id]; if (!it) return null; try { return JSON.parse(it.body); } catch (e) { return null; } };

    function filaDia(x) {
      const tr = h.dias[String(x.d)] || [], abierto = tr.length > 0;
      const rango = (r, i) => `<div class="fap-hr-r" data-r="${i}"><label><span>Abre</span><input type="time" step="300" value="${esc(r[0])}" data-a aria-label="${esc(x.nombre)}: abre a las"></label><label><span>Cierra</span><input type="time" step="300" value="${esc(r[1])}" data-c aria-label="${esc(x.nombre)}: cierra a las"></label>${i === 1 ? `<button type="button" class="fap-btn text sm" data-quitar>Quitar este tramo</button>` : ""}</div>`;
      return `<fieldset class="fap-card fap-hr-dia" data-d="${x.d}"><legend class="fap-lbl">${esc(x.nombre)}</legend>
        <label class="fap-hr-sw"><input type="checkbox" data-abierto ${abierto ? "checked" : ""}> <span>${abierto ? "Abierto" : "Cerrado"}</span></label>
        <div class="fap-hr-rs" ${abierto ? "" : "hidden"}>${(abierto ? tr : [["09:00", "18:00"]]).map(rango).join("")}${tr.length < 2 ? `<button type="button" class="fap-btn text sm" data-tramo>+ Agregar otro tramo (por ejemplo, después de almuerzo)</button>` : ""}</div></fieldset>`;
    }
    function leerForm() {
      const out = { dias: {} };
      $$(".fap-hr-dia", box).forEach((f) => {
        const d = f.dataset.d;
        out.dias[d] = $("[data-abierto]", f).checked ? $$(".fap-hr-r", f).map((r) => [$("[data-a]", r).value, $("[data-c]", r).value]) : [];
      });
      return out;
    }
    function vista() {
      const n = HOR.normalizar(leerForm()), pv = $("#hrPrev", box), e = $("#hrErr", box), save = $("#hrSave", box);
      if (!n.ok) { e.hidden = false; e.textContent = n.error; pv.textContent = "—"; save.disabled = true; return null; }
      e.hidden = true; pv.textContent = HOR.texto(n.horario, "largo"); $("#hrEst", box).textContent = HOR.estado(n.horario).texto;
      const cambio = JSON.stringify(n.horario) !== JSON.stringify(h);
      save.disabled = !cambio; $("#hrUndo", box).hidden = !cambio;
      return n.horario;
    }
    function paint() {
      const hg = leer("ajustes.horario"), cg = leer("ajustes.contacto");
      const hn = hg && HOR.normalizar(hg); h = hn && hn.ok ? hn.horario : HOR.copia(HOR.POR_DEFECTO);
      c = Object.assign({}, CONT, cg || {});
      const hit = byId(items)["ajustes.horario"], cit = byId(items)["ajustes.contacto"];
      box.innerHTML = `<section class="fap-sec"><header><span class="fap-kick">Taller</span><h2>Horario de atención</h2><p class="fap-help">Marca los días que abren y a qué hora. Si un día cierran a mediodía, agrega un segundo tramo. El sitio actualiza solo todos los textos del horario y el aviso «Abierto ahora / Cerrado».</p></header>
        <div class="fap-hr-dias">${DIAS.map(filaDia).join("")}</div>
        <div class="fap-card" style="margin-top:16px"><p class="fap-help">Así se verá en el sitio:</p><p><b id="hrPrev"></b></p><p class="fap-help">Si fuera ahora, el sitio diría: <b id="hrEst"></b></p><p class="fap-err" id="hrErr" role="alert" hidden></p>
          <div class="st"><span class="fap-chip ${hit ? "info" : ""}">${hit ? "Cambiado el " + esc(FAP.fechaCorta(hit.updatedAt)) : "Horario original del sitio"}</span></div>
          <div class="btns"><button type="button" class="fap-btn" id="hrSave" disabled>Guardar horario</button><button type="button" class="fap-btn sec" id="hrUndo" hidden>Deshacer</button>${hit ? `<button type="button" class="fap-btn danger sm" id="hrReset">Volver al horario original</button>` : ""}</div></div></section>
        <section class="fap-sec" style="margin-top:32px"><header><span class="fap-kick">Contacto</span><h2>Teléfonos, WhatsApp y dirección</h2><p class="fap-help">Al guardar, cambian en todos los botones, enlaces y textos del sitio donde aparecen.</p></header>
          <form class="fap-card" id="ctForm" novalidate>${CONT_CAMPOS.map(([k, l, ayuda, tipo]) => `<div class="fap-field"><label for="ct-${k}">${esc(l)}</label><input id="ct-${k}" name="${k}" type="${tipo === "tel" ? "tel" : "text"}" ${tipo === "tel" ? 'inputmode="tel" autocomplete="off"' : ""} maxlength="120" value="${esc(c[k])}"><small>${esc(ayuda)}${c[k] !== CONT[k] ? ` Original: ${esc(CONT[k])}.` : ""}</small></div>`).join("")}
            <p class="fap-err" id="ctErr" role="alert" hidden></p>
            <div class="st"><span class="fap-chip ${cit ? "info" : ""}">${cit ? "Cambiado el " + esc(FAP.fechaCorta(cit.updatedAt)) : "Datos originales del sitio"}</span></div>
            <div class="btns"><button class="fap-btn" id="ctSave" disabled>Guardar contacto</button>${cit ? `<button type="button" class="fap-btn danger sm" id="ctReset">Volver a los datos originales</button>` : ""}</div></form></section>`;
      wireHorario(); wireContacto(); vista();
    }
    function wireHorario() {
      const dias = $(".fap-hr-dias", box);
      dias.addEventListener("input", vista);
      dias.addEventListener("change", (ev) => {
        const f = ev.target.closest(".fap-hr-dia");
        if (ev.target.matches("[data-abierto]")) { $(".fap-hr-rs", f).hidden = !ev.target.checked; $(".fap-hr-sw span", f).textContent = ev.target.checked ? "Abierto" : "Cerrado"; }
        vista();
      });
      dias.addEventListener("click", (ev) => {
        const f = ev.target.closest(".fap-hr-dia"); if (!f) return;
        if (ev.target.matches("[data-tramo]")) { const cur = leerForm(); cur.dias[f.dataset.d].push(["15:00", "18:00"]); redibujarDia(f, cur.dias[f.dataset.d]); }
        if (ev.target.matches("[data-quitar]")) { const cur = leerForm(); cur.dias[f.dataset.d] = cur.dias[f.dataset.d].slice(0, 1); redibujarDia(f, cur.dias[f.dataset.d]); }
      });
      $("#hrUndo", box).onclick = () => paint();
      $("#hrSave", box).onclick = async () => {
        const nh = vista(); if (!nh) return;
        const b = $("#hrSave", box); b.disabled = true; b.classList.add("spin");
        try { await FAP.api("text-save", { body: { id: "ajustes.horario", body: nh } }); FAP.aviso("Listo: el horario quedó guardado y ya se ve en el sitio.", "ok"); await recargar(); }
        catch (e) { b.classList.remove("spin"); b.disabled = false; if (!e.handled) FAP.aviso(err(e), "bad"); }
      };
      const r = $("#hrReset", box);
      if (r) r.onclick = async () => {
        const ok = await FAP.confirmar({ titulo: "¿Volver al horario original?", cuerpo: `<p>Volverá a decir: «${esc(HOR.texto(HOR.POR_DEFECTO, "largo"))}».</p>`, ok: "Volver al horario original", peligro: true });
        if (ok !== "ok") return;
        try { await FAP.api("text-reset", { body: { id: "ajustes.horario" } }); FAP.aviso("Listo: volvió el horario original.", "ok"); await recargar(); } catch (e) { if (!e.handled) FAP.aviso(err(e), "bad"); }
      };
    }
    function redibujarDia(f, tr) {
      const x = DIAS.find((y) => String(y.d) === f.dataset.d), viejo = h; h = { dias: Object.assign({}, viejo.dias, { [x.d]: tr }) };
      const tmp = document.createElement("div"); tmp.innerHTML = filaDia(x); h = viejo;
      f.replaceWith(tmp.firstElementChild); vista();
      const nf = $(`.fap-hr-dia[data-d="${x.d}"]`, box), last = $$("input[type=time]", nf).pop(); if (last) last.focus();
    }
    function wireContacto() {
      const f = $("#ctForm", box), e = $("#ctErr", box), b = $("#ctSave", box);
      const leerC = () => Object.fromEntries(CONT_CAMPOS.map(([k]) => [k, f[k].value.trim()]));
      f.addEventListener("input", () => { b.disabled = JSON.stringify(leerC()) === JSON.stringify(c); });
      f.onsubmit = async (ev) => {
        ev.preventDefault();
        const v = leerC();
        const malo = CONT_CAMPOS.find(([k, , , t]) => (t === "tel" ? !/^\+?[0-9][0-9 ]{7,19}$/.test(v[k]) : !v[k]));
        if (malo) { e.hidden = false; e.textContent = malo[3] === "tel" ? `Revisa «${malo[1]}»: escribe el número con código de país, por ejemplo +56 9 1234 5678.` : `Escribe «${malo[1]}».`; f[malo[0]].focus(); return; }
        e.hidden = true; b.disabled = true; b.classList.add("spin");
        try { await FAP.api("text-save", { body: { id: "ajustes.contacto", body: v } }); FAP.aviso("Listo: los datos de contacto quedaron guardados y ya se ven en el sitio.", "ok"); await recargar(); }
        catch (ex) { b.classList.remove("spin"); b.disabled = false; if (!ex.handled) { e.hidden = false; e.textContent = err(ex); } }
      };
      const r = $("#ctReset", box);
      if (r) r.onclick = async () => {
        const ok = await FAP.confirmar({ titulo: "¿Volver a los datos originales?", cuerpo: `<p>Teléfono ${esc(CONT.telTaller)} · WhatsApp ${esc(CONT.waTaller)} · Cursos ${esc(CONT.waCursos)} · ${esc(CONT.direccion)}, ${esc(CONT.ciudad)}.</p>`, ok: "Volver a los originales", peligro: true });
        if (ok !== "ok") return;
        try { await FAP.api("text-reset", { body: { id: "ajustes.contacto" } }); FAP.aviso("Listo: volvieron los datos originales.", "ok"); await recargar(); } catch (ex) { if (!ex.handled) FAP.aviso(err(ex), "bad"); }
      };
    }
    async function recargar() { FAP.drop("texts"); await load(true); }
    async function load(force) {
      try { items = (await FAP.get("texts", force)).items; if (alive) paint(); }
      catch (e) { if (!alive || e.handled) return; box.innerHTML = `<div class="fap-card"><p><b>No se pudo cargar el horario.</b></p><p class="fap-help">${esc(err(e))}</p><p style="margin-top:12px"><button type="button" class="fap-btn" id="hrRe">Reintentar</button></p></div>`; $("#hrRe", box).onclick = () => load(true); }
    }
    load(false);
    return () => { alive = false; };
  }

  FAP.textos = { render: (main, slug) => (slug === "horario" ? horario(main) : textos(main, slug)), paginas, nombreDe, tieneFotos };
})();
