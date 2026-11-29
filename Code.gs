/**
 * Álbum de la boda — Backend (Google Apps Script)
 * Pega este archivo completo en script.google.com.
 * NO es parte de la página web: GitHub Pages no lo ejecuta.
 */

// 👇 Pega aquí el ID de tu carpeta "Boda" de Google Drive
const FOLDER_ID = "PEGAR_AQUI_ID_DE_LA_CARPETA";

const NOMBRE_REGISTRO = "Boda - Registro de fotos y mensajes";
const MAX_BYTES = 25 * 1024 * 1024; // 25 MB por foto

/* =========================================================
 *  POST: recibe una foto { nombre, mensaje, reto, archivo (base64), tipo }
 * ========================================================= */
function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) throw new Error("No llegaron datos");
    const datos = JSON.parse(e.postData.contents);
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
    const lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      const libro = obtenerRegistro_(carpeta);
      libro.getSheetByName("Fotos").appendRow([ahora, invitado, reto, archivo.getId(), archivo.getUrl(), mensaje]);
      if (mensaje) {
        libro.getSheetByName("Mensajes").appendRow([ahora, invitado, mensaje, archivo.getUrl()]);
      }
    } finally {
      lock.releaseLock();
    }
    CacheService.getScriptCache().remove("lista");

    return responder({ ok: true, id: archivo.getId() });
  } catch (err) {
    console.error(err);
    return responder({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

/* =========================================================
 *  GET ?accion=listar → { ok, fotos: [{ id, nombre, reto, fecha }] } (más nueva primero)
 * ========================================================= */
function doGet(e) {
  try {
    const accion = e && e.parameter ? e.parameter.accion : "";
    if (accion !== "listar") {
      return responder({ ok: true, mensaje: "El álbum de la boda está funcionando 💍" });
    }

    const cache = CacheService.getScriptCache();
    const guardado = cache.get("lista");
    if (guardado) return ContentService.createTextOutput(guardado).setMimeType(ContentService.MimeType.JSON);

    const carpeta = DriveApp.getFolderById(FOLDER_ID);
    const hoja = obtenerRegistro_(carpeta).getSheetByName("Fotos");
    const filas = hoja.getLastRow() > 1 ? hoja.getRange(2, 1, hoja.getLastRow() - 1, 4).getValues() : [];

    const fotos = filas
      .filter(function (f) { return f[3]; })
      .map(function (f) {
        return {
          id: String(f[3]),
          nombre: String(f[1] || "Invitado"),
          reto: String(f[2] || ""),
          fecha: f[0] instanceof Date ? f[0].toISOString() : String(f[0])
        };
      })
      .sort(function (a, b) { return a.fecha < b.fecha ? 1 : a.fecha > b.fecha ? -1 : 0; });

    const json = JSON.stringify({ ok: true, total: fotos.length, fotos: fotos });
    try { cache.put("lista", json, 15); } catch (errCache) { /* lista muy grande para la caché */ }
    return ContentService.createTextOutput(json).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    console.error(err);
    return responder({ ok: false, error: String(err && err.message ? err.message : err) });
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
}

/* ---------------- utilidades ---------------- */

function obtenerRegistro_(carpeta) {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty("REGISTRO_ID");
  if (id) {
    try { return SpreadsheetApp.openById(id); } catch (e) { /* fue borrado: se crea otro */ }
  }
  const libro = SpreadsheetApp.create(NOMBRE_REGISTRO);
  const fotos = libro.getSheets()[0];
  fotos.setName("Fotos");
  fotos.appendRow(["Fecha", "Invitado", "Reto", "ID archivo", "Enlace", "Mensaje"]);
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
