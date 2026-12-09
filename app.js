(function () {
  "use strict";

  const LADO_MAX = 2000;
  const CALIDAD = 0.8;
  const REINTENTOS = 3;

  const RETOS = [
    { id: "con-los-novios", txt: "Foto con los novios" },
    { id: "alguien-nuevo", txt: "Con alguien que no conocías" },
    { id: "baile-loco", txt: "El baile más loco" },
    { id: "tu-mesa", txt: "Foto de tu mesa" },
    { id: "selfie-grupal", txt: "Selfie grupal" },
    { id: "el-brindis", txt: "El brindis" }
  ];

  const $ = (id) => document.getElementById(id);
  const LS = {
    get: (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} }
  };

  // ---------- Portada ----------
  // Si config.js no cargó, se usan estos valores (los nombres también están escritos en el HTML)
  const B = Object.assign({ novia: "Noemi", novio: "Eliyah", fecha: "20 de marzo de 2027", fechaCorta: "20 · 03 · 2027" },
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
    $("contadorTxt").textContent = c === 1 ? "foto" : "fotos";
  }
  function sumarContador() {
    LS.set("boda_contador", String((parseInt(LS.get("boda_contador", "0"), 10) || 0) + 1));
    pintarContador();
  }
  pintarContador();

  // ---------- Retos ----------
  let retoActual = null;
  const hechos = new Set(JSON.parse(LS.get("boda_retos", "[]")));

  function pintarRetos() {
    const cont = $("retos");
    cont.innerHTML = "";
    RETOS.forEach((r) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "reto" + (retoActual && retoActual.id === r.id ? " seleccionado" : "") + (hechos.has(r.id) ? " hecho" : "");
      b.innerHTML = '<span class="num">' + String(RETOS.indexOf(r) + 1).padStart(2, "0") + '</span><span class="txt"></span>';
      b.querySelector(".txt").textContent = r.txt;
      b.addEventListener("click", () => elegirReto(r));
      cont.appendChild(b);
    });
    if (retoActual) {
      $("retoActivoTxt").textContent = retoActual.txt;
      $("retoActivo").hidden = false;
    } else {
      $("retoActivo").hidden = true;
    }
  }
  function elegirReto(r) {
    retoActual = (retoActual && retoActual.id === r.id) ? null : r;
    pintarRetos();
    if (retoActual) $("subir").scrollIntoView({ behavior: "smooth", block: "start" });
  }
  $("quitarReto").addEventListener("click", () => { retoActual = null; pintarRetos(); });
  pintarRetos();

  // ---------- Selección de fotos ----------
  function pedirNombreSiFalta() {
    if (obtenerNombre()) return true;
    $("nombre").focus();
    $("nombre").style.borderColor = "var(--error)";
    setTimeout(() => { $("nombre").style.borderColor = ""; }, 2000);
    alert("Antes de compartir, escribe tu nombre.");
    return false;
  }
  $("btnCamara").addEventListener("click", () => { if (pedirNombreSiFalta()) $("inputCamara").click(); });
  $("btnGaleria").addEventListener("click", () => { if (pedirNombreSiFalta()) $("inputGaleria").click(); });

  function alElegir(e) {
    const archivos = Array.from(e.target.files || []).filter((f) => /^image\//.test(f.type) || /\.(jpe?g|png|heic|heif|webp)$/i.test(f.name));
    e.target.value = "";
    if (!archivos.length) return;
    const nombre = obtenerNombre();
    const mensaje = $("mensaje").value.trim();
    const reto = retoActual ? retoActual.txt : "";
    const retoId = retoActual ? retoActual.id : "";
    archivos.forEach((f, i) => {
      // El mensaje se adjunta solo a la primera foto del lote
      encolar({ archivo: f, nombre, mensaje: i === 0 ? mensaje : "", reto, retoId });
    });
    procesarCola();
  }
  $("inputCamara").addEventListener("change", alElegir);
  $("inputGaleria").addEventListener("change", alElegir);

  // ---------- Cola ----------
  const cola = [];
  let procesando = false;
  let exitosLote = 0;
  let mensajeEnviado = false;

  function encolar(datos) {
    const li = document.createElement("li");
    li.className = "item";
    li.innerHTML =
      '<img alt="">' +
      '<div class="info"><div class="estado">En espera…</div><div class="barra"><span></span></div></div>';
    const img = li.querySelector("img");
    const url = URL.createObjectURL(datos.archivo);
    img.onload = () => URL.revokeObjectURL(url);
    img.onerror = () => { URL.revokeObjectURL(url); img.style.visibility = "hidden"; };
    img.src = url;
    $("cola").prepend(li);
    const tarea = Object.assign({ li, intentos: 0, base64: null }, datos);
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
      const ok = await subirConReintentos(t);
      if (ok) exitosLote++;
    }
    procesando = false;
    if (exitosLote > 0) {
      mostrarExito(exitosLote);
      exitosLote = 0;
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
        await enviar(t);
        clearInterval(anim);
        estado(t, "Subida", 100, "ok");
        sumarContador();
        if (t.retoId) { hechos.add(t.retoId); LS.set("boda_retos", JSON.stringify([...hechos])); pintarRetos(); }
        if (t.mensaje) { mensajeEnviado = true; $("mensaje").value = ""; }
        t.base64 = null;
        return true;
      } catch (err) {
        clearAllAnim(t);
        console.warn("Error al subir:", err);
        if (intento < REINTENTOS) await esperar(1500 * (intento + 1));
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
  function mostrarExito(n) {
    let txt = n === 1
      ? "Tu foto ya está en el álbum de " + parejasNb
      : "Tus " + n + " fotos ya están en el álbum de " + parejasNb;
    if (mensajeEnviado) { txt += ". Tu mensaje también les llegó."; mensajeEnviado = false; }
    $("exitoTxt").textContent = txt;
    $("exito").classList.add("visible");
    if (navigator.vibrate) navigator.vibrate(60);
  }
  $("cerrarExito").addEventListener("click", () => $("exito").classList.remove("visible"));
  $("exito").addEventListener("click", (e) => { if (e.target === $("exito")) $("exito").classList.remove("visible"); });
})();
