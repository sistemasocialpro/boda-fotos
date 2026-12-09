(function () {
  "use strict";

  const LADO_MAX = 2000;
  const CALIDAD = 0.8;
  const REINTENTOS = 5; // Google a veces falla unos segundos; se reintenta con calma
  const VIDEO_MAX_SEG = 120;                 // 2 minutos
  const VIDEO_MAX_BYTES = 600 * 1024 * 1024; // 600 MB
  const TROZO = 8 * 1024 * 1024;             // los videos se suben en partes de 8 MB

  const RETOS = [
    { id: "con-los-novios", txt: "Foto con los novios" },
    { id: "alguien-nuevo", txt: "Con alguien que no conocías" },
    { id: "baile-loco", txt: "El baile más loco", video: true },
    { id: "tu-mesa", txt: "Foto de tu mesa" },
    { id: "selfie-grupal", txt: "Selfie grupal" },
    { id: "el-brindis", txt: "El brindis" },
    { id: "emotivo-divertido", txt: "Lo más emotivo o divertido", video: true }
  ];

  const $ = (id) => document.getElementById(id);
  const LS = {
    get: (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} }
  };

  // ---------- Portada ----------
  // Si config.js no cargó, se usan estos valores (los nombres también están escritos en el HTML)
  const B = Object.assign({ novia: "Noemí", novio: "Eliyah", fecha: "20 de marzo de 2027", fechaCorta: "20 · 03 · 2027" },
    typeof BODA === "object" && BODA ? BODA : {});
  const parejas = B.novia + " & " + B.novio;
  const parejasNb = B.novia + " & " + B.novio; // sin salto de línea
  $("novia").textContent = B.novia;
  $("novio").textContent = B.novio;
  $("fechaCorta").textContent = B.fechaCorta;
  $("pieNombres").textContent = parejas;
  $("pieFecha").textContent = B.fecha;
  document.title = parejas + " · Álbum de la boda";

  const configurado = typeof SCRIPT_URL === "string" && /^https:\/\/script\.google\.com\//.test(SCRIPT_URL);
  if (!configurado) $("avisoConfig").hidden = false;

  // ---------- Nombre ----------
  function pintarNombre() {
    const n = LS.get("boda_nombre", "");
    if (n) {
      $("nombreGuardado").textContent = n;
      $("bloqueNombre").hidden = true;
      $("bloqueSaludo").hidden = false;
    } else {
      $("bloqueNombre").hidden = false;
      $("bloqueSaludo").hidden = true;
    }
  }
  $("nombre").addEventListener("change", () => {
    const n = $("nombre").value.trim();
    if (n) { LS.set("boda_nombre", n); pintarNombre(); }
  });
  $("nombre").addEventListener("keydown", (e) => { if (e.key === "Enter") $("nombre").blur(); });
  $("cambiarNombre").addEventListener("click", () => {
    $("nombre").value = LS.get("boda_nombre", "");
    LS.set("boda_nombre", "");
    pintarNombre();
    $("nombre").focus();
  });
  pintarNombre();

  function obtenerNombre() {
    let n = LS.get("boda_nombre", "") || $("nombre").value.trim();
    if (!n) return "";
    LS.set("boda_nombre", n);
    pintarNombre();
    return n;
  }

  // ---------- Contador ----------
  function pintarContador() {
    const c = parseInt(LS.get("boda_contador", "0"), 10) || 0;
    $("contador").textContent = c;
    $("contadorTxt").textContent = c === 1 ? "recuerdo" : "recuerdos";
  }
  function sumarContador() {
    LS.set("boda_contador", String((parseInt(LS.get("boda_contador", "0"), 10) || 0) + 1));
    pintarContador();
  }
  pintarContador();

  // ---------- Retos ----------
  // Cada reto se completa una vez. Durante 10 minutos se puede cambiar la foto;
  // después queda cerrado. 10 minutos después del primer reto aparece el aviso de cierre.
  const MIN_CAMBIO = 10;
  const MS_CAMBIO = MIN_CAMBIO * 60 * 1000;
  let retoActual = null;
  let reemplazo = null; // { retoId, id, token } mientras el invitado cambia la foto de un reto
  let estadoRetos = {}; // { retoId: { id, token, ts } }
  try { estadoRetos = JSON.parse(LS.get("boda_retos_estado", "{}")) || {}; } catch (e) { estadoRetos = {}; }
  try { // retos completados con la versión anterior de la página: quedan cerrados
    JSON.parse(LS.get("boda_retos", "[]")).forEach((id) => { if (!estadoRetos[id]) estadoRetos[id] = { ts: 0 }; });
  } catch (e) {}
  const guardarEstado = () => LS.set("boda_retos_estado", JSON.stringify(estadoRetos));
  function restante(id) {
    const e = estadoRetos[id];
    return e && e.token ? Math.max(0, e.ts + MS_CAMBIO - Date.now()) : 0;
  }

  function pintarRetos() {
    const cont = $("retos");
    cont.innerHTML = "";
    RETOS.forEach((r) => {
      const hecho = !!estadoRetos[r.id];
      const queda = restante(r.id);
      const b = document.createElement("button");
      b.type = "button";
      b.className = "reto" + (r.video ? " reto-video" : "") + (retoActual && retoActual.id === r.id ? " seleccionado" : "") +
        (hecho ? " hecho" : "") + (hecho && !queda ? " cerrado" : "");
      let extra = r.video ? '<span class="tipo-reto">Video</span>' : "";
      if (hecho) {
        extra = '<span class="estado-reto">' + (r.video ? "Video subido" : "Foto subida") + '</span>' +
          (queda ? '<span class="cambiar">' + (r.video ? "Cambiar video" : "Cambiar foto") + " · " + Math.ceil(queda / 60000) + " min</span>" : "");
      }
      b.innerHTML = '<span class="num">' + String(RETOS.indexOf(r) + 1).padStart(2, "0") + '</span><span class="txt"></span>' + extra;
      b.querySelector(".txt").textContent = r.txt;
      b.addEventListener("click", () => {
        if (!hecho) return elegirReto(r);
        if (restante(r.id)) return cambiarReto(r);
        // reto cerrado: no se puede cambiar
      });
      cont.appendChild(b);
    });
    if (retoActual) {
      $("retoActivoTxt").textContent = (reemplazo ? "Cambiando: " : "") + retoActual.txt + (retoActual.video ? " · graba un video" : "");
      $("retoActivo").hidden = false;
    } else {
      $("retoActivo").hidden = true;
    }
    // En los retos de video, el botón principal pasa a ser "Grabar video"
    const modoVideo = !!(retoActual && retoActual.video);
    $("btnCamara").className = "btn " + (modoVideo ? "btn-borde" : "btn-negro");
    $("btnVideo").className = "btn " + (modoVideo ? "btn-negro" : "btn-borde");
    $("btnVideo").style.order = modoVideo ? "-1" : "";
  }
  function elegirReto(r) {
    reemplazo = null;
    retoActual = (retoActual && retoActual.id === r.id) ? null : r;
    pintarRetos();
    if (retoActual) $("subir").scrollIntoView({ behavior: "smooth", block: "start" });
  }
  function cambiarReto(r) {
    if (!pedirNombreSiFalta()) return;
    const e = estadoRetos[r.id];
    reemplazo = { retoId: r.id, id: e.id, token: e.token };
    retoActual = r;
    pintarRetos();
    $(r.video ? "inputVideo" : "inputCamara").click();
  }
  $("quitarReto").addEventListener("click", () => { retoActual = null; reemplazo = null; pintarRetos(); });

  function completarReto(t, r) {
    if (!t.retoId) return;
    const previo = estadoRetos[t.retoId];
    // Al cambiar la foto, el plazo de 10 minutos sigue contando desde la primera
    const ts = t.reemplaza && previo && previo.ts ? previo.ts : Date.now();
    estadoRetos[t.retoId] = { id: r && r.id, token: r && r.token, ts: ts };
    guardarEstado();
    if (t.reemplaza && t.reemplaza.id && t.reemplaza.token) {
      llamarScript({ accion: "reemplazar", id: t.reemplaza.id, token: t.reemplaza.token })
        .catch((err) => console.warn("No se pudo retirar la foto anterior:", err));
    }
    if (!LS.get("boda_ronda", "")) LS.set("boda_ronda", String(Date.now()));
    pintarRetos();
  }

  // Aviso de cierre: 10 minutos después del primer reto de esta ronda
  function revisarCierre() {
    const inicio = parseInt(LS.get("boda_ronda", "0"), 10) || 0;
    if (inicio && Date.now() - inicio >= MS_CAMBIO && !procesando && !cola.length) {
      LS.set("boda_ronda", "");
      mostrarCierre();
    }
    pintarRetos(); // actualiza los minutos que quedan
  }
  function mostrarCierre() {
    $("exito").classList.remove("visible");
    const faltan = RETOS.filter((r) => !estadoRetos[r.id]).length;
    $("cierreFaltan").textContent = faltan
      ? (faltan === 1 ? "Te falta 1 reto. Puedes seguir completándolo." : "Te faltan " + faltan + " retos. Puedes seguir completándolos.")
      : "Completaste todos los retos.";
    $("cierre").classList.add("visible");
  }
  $("cerrarCierre").addEventListener("click", () => {
    $("cierre").classList.remove("visible");
    if (RETOS.some((r) => !estadoRetos[r.id])) $("retosSeccion").scrollIntoView({ behavior: "smooth", block: "start" });
  });
  pintarRetos();

  // ---------- Selección de fotos ----------
  function pedirNombreSiFalta() {
    if (obtenerNombre()) return true;
    $("nombre").focus();
    $("nombre").style.borderColor = "#9B2C2C";
    setTimeout(() => { $("nombre").style.borderColor = ""; }, 2000);
    alert("Antes de compartir, escribe tu nombre.");
    return false;
  }
  $("btnCamara").addEventListener("click", () => { if (pedirNombreSiFalta()) $("inputCamara").click(); });
  $("btnVideo").addEventListener("click", () => { if (pedirNombreSiFalta()) $("inputVideo").click(); });
  $("btnGaleria").addEventListener("click", () => { if (pedirNombreSiFalta()) $("inputGaleria").click(); });

  function alElegir(e) {
    const archivos = Array.from(e.target.files || []).filter((f) => esVideo(f) || /^image\//.test(f.type) || /\.(jpe?g|png|heic|heif|webp)$/i.test(f.name));
    e.target.value = "";
    if (!archivos.length) return;
    const nombre = obtenerNombre();
    const mensaje = $("mensaje").value.trim();
    const reto = retoActual ? retoActual.txt : "";
    const retoId = retoActual ? retoActual.id : "";
    const reemplaza = reemplazo;
    archivos.forEach((f, i) => {
      // El mensaje y el reto se adjuntan solo a la primera foto del lote
      encolar({ archivo: f, nombre, mensaje: i === 0 ? mensaje : "", reto: i === 0 ? reto : "", retoId: i === 0 ? retoId : "", reemplaza: i === 0 ? reemplaza : null });
    });
    retoActual = null;
    reemplazo = null;
    pintarRetos();
    procesarCola();
  }
  $("inputCamara").addEventListener("change", alElegir);
  $("inputVideo").addEventListener("change", alElegir);
  $("inputGaleria").addEventListener("change", alElegir);

  function esVideo(f) { return /^video\//.test(f.type) || /\.(mp4|mov|m4v|webm|3gp|mkv)$/i.test(f.name); }

  // ---------- Cola ----------
  const cola = [];
  let procesando = false;
  let exitosLote = 0;
  let videosLote = 0;
  let mensajeEnviado = false;

  function encolar(datos) {
    const li = document.createElement("li");
    li.className = "item";
    const video = esVideo(datos.archivo);
    li.innerHTML =
      (video ? '<video muted playsinline preload="metadata"></video>' : '<img alt="">') +
      '<div class="info"><div class="estado">En espera…</div><div class="barra"><span></span></div></div>';
    const url = URL.createObjectURL(datos.archivo);
    if (video) {
      const v = li.querySelector("video");
      v.src = url + "#t=0.1"; // primer cuadro como miniatura
    } else {
      const img = li.querySelector("img");
      img.onload = () => URL.revokeObjectURL(url);
      img.onerror = () => { URL.revokeObjectURL(url); img.style.visibility = "hidden"; };
      img.src = url;
    }
    $("cola").prepend(li);
    const tarea = Object.assign({ li, intentos: 0, base64: null, esVideo: video }, datos);
    cola.push(tarea);
    return tarea;
  }

  function estado(t, texto, pct, clase) {
    t.li.querySelector(".estado").textContent = texto;
    t.li.querySelector(".barra > span").style.width = pct + "%";
    t.li.classList.remove("ok", "error");
    if (clase) t.li.classList.add(clase);
  }

  async function procesarCola() {
    if (procesando) return;
    procesando = true;
    while (cola.length) {
      const t = cola.shift();
      const ok = t.esVideo ? await subirVideoConReintentos(t) : await subirConReintentos(t);
      if (ok) { exitosLote++; if (t.esVideo) videosLote++; }
    }
    procesando = false;
    if (exitosLote > 0) {
      mostrarExito(exitosLote, videosLote);
      exitosLote = 0;
      videosLote = 0;
    }
  }

  async function subirConReintentos(t) {
    // Comprimir (solo una vez)
    if (!t.base64) {
      estado(t, "Preparando foto…", 10);
      try {
        t.base64 = await comprimir(t.archivo);
      } catch (err) {
        estado(t, "No se pudo leer esta imagen", 100, "error");
        return false;
      }
    }
    for (let intento = 0; intento <= REINTENTOS; intento++) {
      try {
        estado(t, intento === 0 ? "Subiendo…" : "Reintentando (" + intento + "/" + REINTENTOS + ")…", 25);
        const anim = animarBarra(t);
        const resp = await enviar(t);
        clearInterval(anim);
        estado(t, "Subida", 100, "ok");
        sumarContador();
        completarReto(t, resp);
        if (t.mensaje) { mensajeEnviado = true; $("mensaje").value = ""; }
        t.base64 = null;
        return true;
      } catch (err) {
        clearAllAnim(t);
        console.warn("Error al subir:", err);
        if (intento < REINTENTOS) await esperar(2000 * (intento + 1));
      }
    }
    estado(t, "No se pudo subir. Revisa tu conexión.", 100, "error");
    agregarBotonReintentar(t);
    return false;
  }

  function animarBarra(t) {
    let pct = 25;
    t._anim = setInterval(() => {
      pct = Math.min(92, pct + (92 - pct) * 0.12);
      t.li.querySelector(".barra > span").style.width = pct + "%";
    }, 300);
    return t._anim;
  }
  function clearAllAnim(t) { if (t._anim) clearInterval(t._anim); }

  function agregarBotonReintentar(t) {
    const info = t.li.querySelector(".info");
    if (info.querySelector(".btn")) return;
    const b = document.createElement("button");
    b.type = "button";
    b.className = "btn btn-borde btn-chico";
    b.textContent = "Reintentar";
    b.addEventListener("click", () => {
      b.remove();
      cola.push(t);
      procesarCola();
    });
    info.appendChild(b);
  }

  async function enviar(t) {
    if (!configurado) throw new Error("SCRIPT_URL no configurada");
    const cuerpo = JSON.stringify({
      nombre: t.nombre,
      mensaje: t.mensaje,
      reto: t.reto,
      archivo: t.base64,
      tipo: "image/jpeg"
    });
    const ctrl = new AbortController();
    const timeout = setTimeout(() => ctrl.abort(), 90000);
    try {
      const res = await fetch(SCRIPT_URL, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" }, // evita preflight CORS
        body: cuerpo,
        redirect: "follow",
        signal: ctrl.signal
      });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const texto = await res.text();
      let json;
      try { json = JSON.parse(texto); } catch (e) { throw new Error("Respuesta inválida del servidor"); }
      if (!json.ok) throw new Error(json.error || "Error del servidor");
      return json;
    } finally {
      clearTimeout(timeout);
    }
  }

  function esperar(ms) { return new Promise((r) => setTimeout(r, ms)); }

  // ---------- Videos (subida por partes, directo a Drive) ----------
  function duracionVideo(archivo) {
    return new Promise((resolve) => {
      const v = document.createElement("video");
      const url = URL.createObjectURL(archivo);
      const listo = (d) => { URL.revokeObjectURL(url); resolve(d); };
      v.preload = "metadata";
      v.muted = true;
      v.onloadedmetadata = () => listo(isFinite(v.duration) ? v.duration : null);
      v.onerror = () => listo(null); // formato que el navegador no lee: no se puede medir
      setTimeout(() => listo(null), 8000);
      v.src = url;
    });
  }

  async function subirVideoConReintentos(t) {
    if (!t.validado) {
      estado(t, "Revisando video…", 3);
      if (t.archivo.size > VIDEO_MAX_BYTES) {
        estado(t, "El video es demasiado pesado (máx. 600 MB)", 100, "error");
        return false;
      }
      const d = await duracionVideo(t.archivo);
      if (d !== null && d > VIDEO_MAX_SEG + 2) {
        estado(t, "El video dura más de 2 minutos", 100, "error");
        return false;
      }
      t.validado = true;
    }
    for (let intento = 0; intento <= REINTENTOS; intento++) {
      try {
        if (intento > 0) estado(t, "Reintentando (" + intento + "/" + REINTENTOS + ")…", progresoVideo(t));
        const resp = await enviarVideo(t);
        estado(t, "Subido", 100, "ok");
        sumarContador();
        completarReto(t, resp);
        if (t.mensaje) { mensajeEnviado = true; $("mensaje").value = ""; }
        return true;
      } catch (err) {
        console.warn("Error al subir video:", err);
        if (intento < REINTENTOS) await esperar(2000 * (intento + 1));
      }
    }
    estado(t, "No se pudo subir. Revisa tu conexión.", progresoVideo(t), "error");
    agregarBotonReintentar(t);
    return false;
  }

  function progresoVideo(t) {
    return Math.max(3, Math.round(((t.enviado || 0) / t.archivo.size) * 97));
  }

  async function llamarScript(datos) {
    const res = await fetch(SCRIPT_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(datos),
      redirect: "follow"
    });
    if (!res.ok) throw new Error("HTTP " + res.status);
    const json = JSON.parse(await res.text());
    if (!json.ok) throw new Error(json.error || "Error del servidor");
    return json;
  }

  // Lee hasta dónde llegó el video según la respuesta de Drive
  function leerRango(res, porDefecto) {
    const r = res.headers.get("Range");
    if (!r) return porDefecto;
    const m = /bytes=0-(\d+)/.exec(r);
    return m ? parseInt(m[1], 10) + 1 : porDefecto;
  }

  async function enviarVideo(t) {
    if (!configurado) throw new Error("SCRIPT_URL no configurada");
    const f = t.archivo;
    const total = f.size;

    if (!t.uploadUrl) {
      estado(t, "Preparando video…", 3);
      const r = await llamarScript({
        accion: "iniciarVideo",
        nombre: t.nombre, mensaje: t.mensaje, reto: t.reto,
        tipo: f.type || "video/mp4", tamano: total,
        extension: (/\.([a-z0-9]+)$/i.exec(f.name) || [])[1] || "",
        origen: location.origin
      });
      t.uploadUrl = r.uploadUrl;
      t.enviado = 0;
    } else if (!t.fileId) {
      // Retomar: preguntar a Drive cuánto llegó
      const res = await fetch(t.uploadUrl, { method: "PUT", headers: { "Content-Range": "bytes */" + total } });
      if (res.status === 308) t.enviado = leerRango(res, 0);
      else if (res.ok) { t.fileId = (await res.json()).id; t.enviado = total; }
      else if (res.status === 404 || res.status === 410) { t.uploadUrl = null; t.enviado = 0; throw new Error("La subida expiró"); }
      else throw new Error("HTTP " + res.status);
    }

    while (!t.fileId && t.enviado < total) {
      const fin = Math.min(t.enviado + TROZO, total);
      estado(t, "Subiendo video… " + progresoVideo(t) + "% · no cierres esta página", progresoVideo(t));
      const res = await fetch(t.uploadUrl, {
        method: "PUT",
        headers: { "Content-Range": "bytes " + t.enviado + "-" + (fin - 1) + "/" + total },
        body: f.slice(t.enviado, fin)
      });
      if (res.status === 308) {
        t.enviado = leerRango(res, fin);
      } else if (res.ok) {
        t.fileId = (await res.json()).id;
        t.enviado = total;
      } else if (res.status === 404 || res.status === 410) {
        t.uploadUrl = null; t.enviado = 0;
        throw new Error("La subida expiró");
      } else {
        throw new Error("HTTP " + res.status);
      }
    }
    if (!t.fileId) throw new Error("Drive no confirmó el video");

    estado(t, "Guardando en el álbum…", 99);
    return await llamarScript({ accion: "finalizarVideo", id: t.fileId, nombre: t.nombre, mensaje: t.mensaje, reto: t.reto });
  }

  // ---------- Compresión con canvas ----------
  function cargarImagen(archivo) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(archivo);
      const img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("imagen inválida")); };
      img.src = url;
    });
  }

  async function comprimir(archivo) {
    const img = await cargarImagen(archivo); // los navegadores modernos respetan la orientación EXIF
    let w = img.naturalWidth, h = img.naturalHeight;
    const escala = Math.min(1, LADO_MAX / Math.max(w, h));
    w = Math.round(w * escala);
    h = Math.round(h * escala);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    const dataUrl = canvas.toDataURL("image/jpeg", CALIDAD);
    canvas.width = canvas.height = 0; // libera memoria (iOS)
    return dataUrl.split(",")[1];
  }

  // ---------- Éxito ----------
  function mostrarExito(n, videos) {
    let txt;
    if (n === 1) txt = (videos ? "Tu video" : "Tu foto") + " ya está en el álbum de " + parejasNb;
    else if (videos === n) txt = "Tus " + n + " videos ya están en el álbum de " + parejasNb;
    else if (videos) txt = "Tus fotos y videos ya están en el álbum de " + parejasNb;
    else txt = "Tus " + n + " fotos ya están en el álbum de " + parejasNb;
    if (mensajeEnviado) { txt += ". Tu mensaje también les llegó."; mensajeEnviado = false; }
    $("exitoTxt").textContent = txt;
    $("exito").classList.add("visible");
    if (navigator.vibrate) navigator.vibrate(60);
  }
  $("cerrarExito").addEventListener("click", () => $("exito").classList.remove("visible"));
  setInterval(revisarCierre, 15000);
  revisarCierre();
  $("exito").addEventListener("click", (e) => { if (e.target === $("exito")) $("exito").classList.remove("visible"); });
})();
