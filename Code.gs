/**
 * Álbum de la boda — Backend (Google Apps Script)
 * Pega este archivo completo en script.google.com.
 * NO es parte de la página web: GitHub Pages no lo ejecuta.
 */

// 👇 Pega aquí el ID de tu carpeta "Boda" de Google Drive
const FOLDER_ID = "PEGAR_AQUI_ID_DE_LA_CARPETA";

const NOMBRE_REGISTRO = "Boda - Registro de fotos y mensajes";
const MAX_BYTES = 25 * 1024 * 1024; // 25 MB por foto
const MAX_VIDEO_BYTES = 600 * 1024 * 1024; // 600 MB por video (≈ 2 minutos)
const MINUTOS_CAMBIO = 10; // minutos que tiene un invitado para cambiar la foto de un reto

// 👇 Clave de los novios para borrar y restaurar fotos desde la galería (cámbiala si quieres)
const CLAVE_NOVIOS = "PEGAR_AQUI_CLAVE";

// Páginas que pueden subir videos directo a Drive
const ORIGENES = ["https://sistemasocialpro.github.io", "http://localhost:8765"];

/* =========================================================
 *  POST: recibe una foto { nombre, mensaje, reto, archivo (base64), tipo }
 * ========================================================= */
function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) throw new Error("No llegaron datos");
    const datos = JSON.parse(e.postData.contents);
    if (datos.accion === "iniciarVideo") return responder(iniciarVideo_(datos));
    if (datos.accion === "finalizarVideo") return responder(finalizarVideo_(datos));
    if (datos.accion === "verificarClave") { revisarClave_(datos.clave); return responder({ ok: true }); }
    if (datos.accion === "ocultar") return responder(ocultar_(datos));
    if (datos.accion === "reemplazar") return responder(reemplazar_(datos));
    if (!datos.archivo) throw new Error("Falta la foto");

    const invitado = limpiar(datos.nombre, 60) || "Invitado";
    const reto = limpiar(datos.reto, 60);
    const mensaje = limpiar(datos.mensaje, 1000);
    const tipo = /^image\/(jpeg|png|webp|gif|heic|heif)$/i.test(datos.tipo || "") ? datos.tipo.toLowerCase() : "image/jpeg";
    const ext = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "image/heic": "heic", "image/heif": "heif" }[tipo];

    // Quitar prefijo "data:image/...;base64," si viniera incluido
    const base64 = String(datos.archivo).replace(/^data:[^,]*,/, "");
    const bytes = Utilities.base64Decode(base64);
    if (bytes.length > MAX_BYTES) throw new Error("La foto es demasiado grande");

    const ahora = new Date();
    const tz = Session.getScriptTimeZone();
    const sello = Utilities.formatDate(ahora, tz, "yyyy-MM-dd_HH-mm-ss");
    const partes = [nombreSeguro(invitado), sello];
    if (reto) partes.push(nombreSeguro(reto));
    const nombreArchivo = partes.join("_") + "." + ext;

    const carpeta = DriveApp.getFolderById(FOLDER_ID);
    const archivo = carpeta.createFile(Utilities.newBlob(bytes, tipo, nombreArchivo));

    // Descripción visible en Drive
    let descripcion = "Invitado: " + invitado;
    if (reto) descripcion += "\nReto: " + reto;
    if (mensaje) descripcion += "\nMensaje: " + mensaje;
    archivo.setDescription(descripcion);

    // Compartir: cualquiera con el enlace puede ver (necesario para el proyector)
    try {
      archivo.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    } catch (errCompartir) {
      console.warn("No se pudo compartir el archivo: " + errCompartir);
    }

    // Registro en la hoja de cálculo (fotos + mensajes)
    const token = Utilities.getUuid(); // permite al invitado cambiar esta foto durante unos minutos
    const lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      const libro = obtenerRegistro_(carpeta);
      libro.getSheetByName("Fotos").appendRow([ahora, invitado, reto, archivo.getId(), archivo.getUrl(), mensaje, "foto", "", token]);
      if (mensaje) {
        libro.getSheetByName("Mensajes").appendRow([ahora, invitado, mensaje, archivo.getUrl()]);
      }
    } finally {
      lock.releaseLock();
    }
    CacheService.getScriptCache().removeAll(["lista", "lista_todas"]);

    return responder({ ok: true, id: archivo.getId(), token: token });
  } catch (err) {
    console.error(err);
    return responder({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

/* =========================================================
 *  GET ?accion=listar → { ok, fotos: [{ id, nombre, reto, tipo, fecha }] } (más nueva primero)
 *  Sin las fotos borradas. Con &todas=1 incluye las borradas, marcadas con oculta: true.
 * ========================================================= */
function doGet(e) {
  try {
    const accion = e && e.parameter ? e.parameter.accion : "";
    if (accion !== "listar") {
      return responder({ ok: true, mensaje: "El álbum de la boda está funcionando 💍" });
    }

    const todas = e.parameter.todas === "1";
    const claveCache = todas ? "lista_todas" : "lista";
    const cache = CacheService.getScriptCache();
    const guardado = cache.get(claveCache);
    if (guardado) return ContentService.createTextOutput(guardado).setMimeType(ContentService.MimeType.JSON);

    const carpeta = DriveApp.getFolderById(FOLDER_ID);
    const hoja = obtenerRegistro_(carpeta).getSheetByName("Fotos");
    const filas = hoja.getLastRow() > 1 ? hoja.getRange(2, 1, hoja.getLastRow() - 1, 8).getValues() : [];

    const fotos = filas
      .filter(function (f) { return f[3] && (todas || f[7] !== "borrada"); })
      .map(function (f) {
        return {
          id: String(f[3]),
          nombre: String(f[1] || "Invitado"),
          reto: String(f[2] || ""),
          tipo: f[6] === "video" ? "video" : "foto",
          oculta: f[7] === "borrada",
          fecha: f[0] instanceof Date ? f[0].toISOString() : String(f[0])
        };
      })
      .sort(function (a, b) { return a.fecha < b.fecha ? 1 : a.fecha > b.fecha ? -1 : 0; });

    const json = JSON.stringify({ ok: true, total: fotos.length, fotos: fotos });
    try { cache.put(claveCache, json, 15); } catch (errCache) { /* lista muy grande para la caché */ }
    return ContentService.createTextOutput(json).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    console.error(err);
    return responder({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

/* =========================================================
 *  VIDEOS: el navegador sube el video en partes directo a Drive.
 *  1) iniciarVideo: crea la subida y devuelve una URL de un solo uso.
 *  2) finalizarVideo: comparte el video y lo anota en el registro.
 * ========================================================= */
function iniciarVideo_(datos) {
  const invitado = limpiar(datos.nombre, 60) || "Invitado";
  const reto = limpiar(datos.reto, 60);
  const mensaje = limpiar(datos.mensaje, 1000);
  const tamano = Number(datos.tamano);
  if (!(tamano > 0)) throw new Error("Tamaño de video inválido");
  if (tamano > MAX_VIDEO_BYTES) throw new Error("El video es demasiado pesado");

  const tipos = { "video/mp4": "mp4", "video/quicktime": "mov", "video/webm": "webm", "video/3gpp": "3gp", "video/x-matroska": "mkv", "video/x-m4v": "m4v" };
  let tipo = String(datos.tipo || "").toLowerCase();
  if (!tipos[tipo]) {
    const porExt = { mp4: "video/mp4", mov: "video/quicktime", m4v: "video/x-m4v", webm: "video/webm", "3gp": "video/3gpp", mkv: "video/x-matroska" };
    tipo = porExt[String(datos.extension || "").toLowerCase()] || "video/mp4";
  }
  const origen = ORIGENES.indexOf(datos.origen) >= 0 ? datos.origen : ORIGENES[0];

  const sello = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyy-MM-dd_HH-mm-ss");
  const partes = [nombreSeguro(invitado), sello];
  if (reto) partes.push(nombreSeguro(reto));
  let descripcion = "Invitado: " + invitado;
  if (reto) descripcion += "\nReto: " + reto;
  if (mensaje) descripcion += "\nMensaje: " + mensaje;

  const res = UrlFetchApp.fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id&supportsAllDrives=true", {
    method: "post",
    contentType: "application/json; charset=UTF-8",
    headers: {
      Authorization: "Bearer " + ScriptApp.getOAuthToken(),
      "X-Upload-Content-Type": tipo,
      "X-Upload-Content-Length": String(tamano),
      Origin: origen
    },
    payload: JSON.stringify({ name: partes.join("_") + "." + tipos[tipo], parents: [FOLDER_ID], mimeType: tipo, description: descripcion }),
    muteHttpExceptions: true
  });
  if (res.getResponseCode() !== 200) throw new Error("Drive no aceptó el video (" + res.getResponseCode() + ")");
  const h = res.getAllHeaders();
  const url = h.Location || h.location;
  if (!url) throw new Error("Drive no devolvió la URL de subida");
  return { ok: true, uploadUrl: url };
}

function finalizarVideo_(datos) {
  const id = String(datos.id || "");
  if (!/^[\w-]{10,}$/.test(id)) throw new Error("ID de video inválido");
  const props = PropertiesService.getScriptProperties();
  const yaRegistrado = props.getProperty("video_" + id);
  if (yaRegistrado) return { ok: true, id: id, token: yaRegistrado.length > 1 ? yaRegistrado : "" };

  const archivo = DriveApp.getFileById(id);
  let enCarpeta = false;
  const padres = archivo.getParents();
  while (padres.hasNext()) if (padres.next().getId() === FOLDER_ID) enCarpeta = true;
  if (!enCarpeta) throw new Error("El video no está en la carpeta del álbum");
  if (!/^video\//.test(archivo.getMimeType())) throw new Error("El archivo no es un video");

  try {
    archivo.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  } catch (errCompartir) {
    console.warn("No se pudo compartir el video: " + errCompartir);
  }

  const invitado = limpiar(datos.nombre, 60) || "Invitado";
  const reto = limpiar(datos.reto, 60);
  const mensaje = limpiar(datos.mensaje, 1000);
  const ahora = new Date();
  const token = Utilities.getUuid();
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const libro = obtenerRegistro_(DriveApp.getFolderById(FOLDER_ID));
    libro.getSheetByName("Fotos").appendRow([ahora, invitado, reto, id, archivo.getUrl(), mensaje, "video", "", token]);
    if (mensaje) libro.getSheetByName("Mensajes").appendRow([ahora, invitado, mensaje, archivo.getUrl()]);
    props.setProperty("video_" + id, token);
  } finally {
    lock.releaseLock();
  }
  CacheService.getScriptCache().removeAll(["lista", "lista_todas"]);
  return { ok: true, id: id, token: token };
}

/* =========================================================
 *  BORRAR / RESTAURAR desde la galería de los novios.
 *  No borra nada de Drive: solo marca la foto como "borrada" en el registro,
 *  así deja de verse en la galería y en el proyector.
 * ========================================================= */
function revisarClave_(clave) {
  if (!CLAVE_NOVIOS || CLAVE_NOVIOS === "PEGAR_AQUI_CLAVE") throw new Error("Falta configurar CLAVE_NOVIOS en Code.gs");
  if (String(clave || "") !== CLAVE_NOVIOS) throw new Error("Clave incorrecta");
}

function ocultar_(datos) {
  revisarClave_(datos.clave);
  const ids = (Array.isArray(datos.ids) ? datos.ids : []).map(String).filter(function (id) { return /^[\w-]{10,}$/.test(id); });
  if (!ids.length) throw new Error("No se eligió ninguna foto");
  const valor = datos.ocultar === false ? "" : "borrada";
  const buscar = {};
  ids.forEach(function (id) { buscar[id] = true; });

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  let cambiadas = 0;
  try {
    const hoja = obtenerRegistro_(DriveApp.getFolderById(FOLDER_ID)).getSheetByName("Fotos");
    const n = hoja.getLastRow() - 1;
    if (n > 0) {
      const idsHoja = hoja.getRange(2, 4, n, 1).getValues();
      const estados = hoja.getRange(2, 8, n, 1).getValues();
      for (let i = 0; i < n; i++) {
        if (buscar[String(idsHoja[i][0])]) { estados[i][0] = valor; cambiadas++; }
      }
      hoja.getRange(2, 8, n, 1).setValues(estados);
    }
  } finally {
    lock.releaseLock();
  }
  CacheService.getScriptCache().removeAll(["lista", "lista_todas"]);
  return { ok: true, cambiadas: cambiadas };
}

/* =========================================================
 *  CAMBIAR FOTO de un reto: el invitado subió una foto nueva y la anterior
 *  pasa a "Eliminadas". Solo con el código de esa foto y dentro de MINUTOS_CAMBIO.
 * ========================================================= */
function reemplazar_(datos) {
  const id = String(datos.id || "");
  const token = String(datos.token || "");
  if (!/^[\w-]{10,}$/.test(id) || token.length < 10) throw new Error("Datos inválidos");
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const hoja = obtenerRegistro_(DriveApp.getFolderById(FOLDER_ID)).getSheetByName("Fotos");
    const n = hoja.getLastRow() - 1;
    if (n < 1) throw new Error("Foto no encontrada");
    const filas = hoja.getRange(2, 1, n, 9).getValues();
    for (let i = 0; i < n; i++) {
      if (String(filas[i][3]) !== id) continue;
      if (String(filas[i][8]) !== token) throw new Error("No autorizado");
      const minutos = (Date.now() - new Date(filas[i][0]).getTime()) / 60000;
      if (minutos > MINUTOS_CAMBIO + 2) throw new Error("Ya pasaron los " + MINUTOS_CAMBIO + " minutos para cambiarla");
      hoja.getRange(i + 2, 8).setValue("borrada");
      CacheService.getScriptCache().removeAll(["lista", "lista_todas"]);
      return { ok: true };
    }
    throw new Error("Foto no encontrada");
  } finally {
    lock.releaseLock();
  }
}

/* =========================================================
 *  Ejecuta esta función UNA VEZ desde el editor (botón ▶ Ejecutar)
 *  para dar permisos y comprobar que el FOLDER_ID es correcto.
 * ========================================================= */
function probarConfiguracion() {
  const carpeta = DriveApp.getFolderById(FOLDER_ID);
  const libro = obtenerRegistro_(carpeta);
  console.log("✅ Carpeta encontrada: " + carpeta.getName());
  console.log("✅ Registro listo: " + libro.getUrl());
  const prueba = UrlFetchApp.fetch("https://www.googleapis.com/drive/v3/about?fields=user", {
    headers: { Authorization: "Bearer " + ScriptApp.getOAuthToken() },
    muteHttpExceptions: true
  });
  if (prueba.getResponseCode() === 200) console.log("✅ Permiso para subir videos listo");
  else console.log("⚠️ Videos: Drive respondió " + prueba.getResponseCode() + " → " + prueba.getContentText().slice(0, 300));
}

/* ---------------- utilidades ---------------- */

function obtenerRegistro_(carpeta) {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty("REGISTRO_ID");
  if (id) {
    try {
      const existente = SpreadsheetApp.openById(id);
      const hojaFotos = existente.getSheetByName("Fotos");
      if (hojaFotos.getRange(1, 9).getValue() !== "Token") hojaFotos.getRange(1, 7, 1, 3).setValues([["Tipo", "Estado", "Token"]]);
      return existente;
    } catch (e) { /* fue borrado: se crea otro */ }
  }
  const libro = SpreadsheetApp.create(NOMBRE_REGISTRO);
  const fotos = libro.getSheets()[0];
  fotos.setName("Fotos");
  fotos.appendRow(["Fecha", "Invitado", "Reto", "ID archivo", "Enlace", "Mensaje", "Tipo", "Estado", "Token"]);
  fotos.setFrozenRows(1);
  const mensajes = libro.insertSheet("Mensajes");
  mensajes.appendRow(["Fecha", "Invitado", "Mensaje", "Foto"]);
  mensajes.setFrozenRows(1);
  DriveApp.getFileById(libro.getId()).moveTo(carpeta);
  props.setProperty("REGISTRO_ID", libro.getId());
  return libro;
}

function limpiar(texto, max) {
  return String(texto || "").replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

function nombreSeguro(texto) {
  return String(texto).replace(/[\\\/:*?"<>|#%]/g, "").replace(/\s+/g, " ").trim().slice(0, 40) || "Invitado";
}

function responder(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
