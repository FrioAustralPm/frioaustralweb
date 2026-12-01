# Textos, horario y contacto editables (panel del equipo)

**Dónde:** equipo.html › Páginas del sitio › (página) › pestaña **Textos**; **Horario y contacto**; **Menú y pie de página**.

**Editor visual (pestaña Textos, `#/paginas/<página>/textos`):** se ve la página real del sitio dentro del panel (iframe del mismo sitio con `?fa-editar=1`) y cada texto del catálogo se cambia escribiendo encima (`contenteditable="plaintext-only"`, borde celeste; el que se edita, amarillo). Una burbuja dice qué texto es, su original, **Deshacer** y **Volver al texto original**. Un solo **Guardar cambios** (barra fija abajo y botón al final de la página) guarda todo junto con `text-save`. Los enlaces de la página no se abren mientras se edita; salir con cambios sin guardar pide confirmación. «Ver como: Celular» muestra el diseño de celular. La lista con buscador sigue en `#/paginas/<página>/lista`.
- `?fa-editar=1` solo se activa dentro de un iframe del mismo sitio (el panel): ahí la página no pide la lista pública, no envía Analytics ni anima la cifra de seguidores. Abierta sola, la página se comporta igual que siempre.
- Lo escrito se lee con `FA_TEXTOS_APLICAR.leer()` (texto plano; `*así*` = parte resaltada) y se valida en el servidor igual que antes. Pegar solo pega texto.
- **Al instante:** `/api/account?action=site-texts` responde con `Cache-Control: no-store`, así que lo guardado se ve al recargar la página pública (antes podía tardar hasta 1 minuto por la caché de la CDN).

**Cómo funciona**
- Cada texto visible de las 7 páginas públicas lleva `data-fa-t="<pagina>.<n>"` (o `comun.*` para menú/pie, que se comparten). El horario lleva `data-fa-hora="<estilo>"`.
- `assets/fa-textos.js` es el catálogo (página, sección, etiqueta y **texto original**). Se genera con `node tests/herramientas/marcar-textos.js` (idempotente; `--check` solo revisa). Si cambias el HTML de una página, vuelve a correrlo: la prueba `tests/textos.test.js` falla si el catálogo quedó viejo.
- Lo guardado vive en la tabla `site_texts` (solo filas cambiadas; volver al original borra la fila). El sitio la lee de `/api/account?action=site-texts` y la aplica con `assets/fa-textos-aplicar.js` solo con `textContent` (nunca HTML). Sin filas, o si la API falla, el sitio queda exactamente como el HTML.
- `*así*` en un texto marca la parte resaltada (color) cuando el original la tenía.
- Horario: `ajustes.horario` (JSON por día, hasta 2 tramos). `assets/fa-horario.js` arma los textos y el aviso «Abierto ahora / Cerrado…» (America/Santiago). Contacto: `ajustes.contacto` (teléfono y WhatsApp del taller, WhatsApp de cursos, dirección y ciudad) cambia los enlaces tel:, wa.me, Maps y el mapa.
- Escritura: solo `/api/admin` (admin verificado) con service role; RLS además exige fila en `admins`.

**No editable a propósito:** precios y nombres de planes (fa-config.js), productos de la Tienda y recursos gratis (tienen su propia sección), datos estructurados para Google (JSON-LD) y descripciones meta, página 404.

**Migración:** `supabase/migrations/20261126180000_textos_del_sitio.sql` (aditiva). Mientras no se aplique, el sitio público se ve igual y la pestaña Textos del panel muestra un error de carga.
