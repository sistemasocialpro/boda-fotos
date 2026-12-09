# 💍 Álbum de fotos de la boda

Los invitados escanean un QR, toman o eligen fotos y videos (hasta 2 minutos) desde el celular (sin app ni registro) y las fotos llegan solas a una carpeta de tu Google Drive.

| Página | Para qué sirve |
|---|---|
| `index.html` | La página de los invitados: https://sistemasocialpro.github.io/boda-fotos/ |
| `proyector.html` | Presentación de fotos para la pantalla del salón: https://sistemasocialpro.github.io/boda-fotos/proyector.html |
| `qr.html` | El QR listo para imprimir: https://sistemasocialpro.github.io/boda-fotos/qr.html |
| `galeria.html` | **Página principal de los novios**: álbum con filtros (retos, videos, invitado) y menú ☰ con el QR, compartir por WhatsApp y el proyector: https://sistemasocialpro.github.io/boda-fotos/galeria.html |
| `config.js` | **El único archivo que tienes que editar** (URL del script, nombres, fecha) |
| `Code.gs` | El "servidor". Se pega en Google Apps Script (la web no lo usa directamente) |

---

## Paso 1 · Crear la carpeta en Google Drive

1. Entra a https://drive.google.com
2. **Nuevo → Carpeta nueva** → llámala `Boda`.
3. Abre la carpeta. Mira la barra de direcciones, se ve así:
   `https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOpQrStUvWxYz`
4. Copia **lo que va después de `folders/`** (ej. `1AbCdEfGhIjKlMnOpQrStUvWxYz`). Ese es el **ID de la carpeta**.

## Paso 2 · Crear el Apps Script

1. Entra a https://script.google.com con la **misma cuenta de Google** → **Nuevo proyecto**.
2. Arriba a la izquierda cambia el nombre a `Boda fotos`.
3. Borra todo lo que aparece en `Código.gs` y **pega todo el contenido de `Code.gs`**.
4. En la línea `const FOLDER_ID = "PEGAR_AQUI_ID_DE_LA_CARPETA";` pega tu ID entre las comillas.
5. Guarda (💾 o Ctrl+S).
6. En el menú de funciones (arriba) elige **`probarConfiguracion`** y pulsa **▶ Ejecutar**.
   - Google pedirá permisos: **Revisar permisos → elige tu cuenta → Configuración avanzada → Ir a Boda fotos (no seguro) → Permitir**. (Sale "no seguro" porque el script es tuyo y no está verificado por Google; es normal.)
   - Abajo debe decir `✅ Carpeta encontrada: Boda`. Además se crea en la carpeta una hoja **"Boda - Registro de fotos y mensajes"** donde quedan los mensajes para los novios.

## Paso 3 · Publicar como aplicación web

1. Arriba a la derecha: **Implementar → Nueva implementación**.
2. En el engranaje ⚙️ "Seleccionar tipo" elige **Aplicación web**.
3. Configura:
   - **Ejecutar como:** Yo
   - **Quién tiene acceso:** Cualquier persona
4. **Implementar** → copia la **URL de la aplicación web** (termina en `/exec`).

> ⚠️ Si después cambias algo en `Code.gs`, ve a **Implementar → Gestionar implementaciones → ✏️ Editar → Versión: Nueva versión → Implementar**. Así la URL sigue siendo la misma.

## Paso 4 · Pegar la URL en `config.js` y subir a GitHub

1. En GitHub abre https://github.com/sistemasocialpro/boda-fotos → archivo `config.js` → ✏️ (lápiz).
2. Reemplaza `PEGAR_AQUI_URL_EXEC` por tu URL `/exec` (deja las comillas).
3. Cambia también `[NOMBRE NOVIA]`, `[NOMBRE NOVIO]` y `[FECHA]`.
4. **Commit changes**. En 1–2 minutos la página se actualiza sola.

## Paso 5 · Probar desde el celular

1. Abre https://sistemasocialpro.github.io/boda-fotos/qr.html en la computadora y escanea el QR con el celular (o abre la URL directo).
2. Escribe tu nombre, toca **📸 Tomar foto**, toma una foto y espera a que diga **¡Subida! ✓**.
3. Revisa tu carpeta `Boda` en Drive: ahí debe estar la foto, con un nombre como `Ana_2026-12-12_21-30-05_El brindis.jpg`.
4. Abre `proyector.html` en la computadora del salón: haz clic (o presiona **F**) para pantalla completa. Las fotos nuevas aparecen en menos de 30 segundos.
5. Para imprimir el QR: abre `qr.html` → **🖨️ Imprimir** (activa "Gráficos de fondo").

## Problemas comunes

- **Dice "No se pudo subir"**: revisa que la URL de `config.js` termine en `/exec` y que el acceso sea "Cualquier persona". Abre esa URL en el navegador: debe mostrar `"El álbum de la boda está funcionando 💍"`.
- **El proyector no muestra fotos**: las fotos deben estar compartidas como "cualquiera con el enlace" (el script lo hace solo). Si tu cuenta es de empresa/escuela y no permite compartir públicamente, usa una cuenta Gmail personal.
- **Quitar una foto del álbum y del proyector**: en la galería de los novios toca **Seleccionar**, elige las fotos y toca **Borrar** (pide la clave `CLAVE_NOVIOS` de Code.gs). Quedan en la pestaña **Eliminadas**, desde donde se pueden **Restaurar**. Nada se borra de Drive.
- **Cambié el código y no se nota**: crea una *Nueva versión* de la implementación (ver Paso 3).
