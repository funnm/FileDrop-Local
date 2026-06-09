# FileDrop Local 🚀

Una aplicación web local para compartir archivos desde tu PC a tu celular (o cualquier dispositivo en la misma red WiFi).

## Características
- 📂 Comparte una carpeta específica de tu escritorio.
- 📱 Interfaz responsive optimizada para celulares.
- 🔑 Protección con contraseña.
- 🔍 Buscador y filtros por tipo de archivo.
- ⏬ Soporte para descarga de archivos grandes (videos, etc.).
- 📱 Código QR en consola para acceso rápido.

## Requisitos
- Node.js instalado en tu computadora.

## Instalación y Uso

1. **Instalar dependencias:**
   ```bash
   npm install
   ```

2. **Configuración (opcional):**
   Abre `server.js` y modifica las siguientes variables si lo deseas:
   - `SHARED_DIR`: La ruta de la carpeta que quieres compartir.
   - `PASSWORD`: La contraseña para acceder.
   - `PORT`: El puerto del servidor (por defecto 3000).

3. **Ejecutar el servidor:**
   ```bash
   npm start
   ```

4. **Acceder desde el celular:**
   - Asegúrate de que tu celular esté conectado a la misma red WiFi que tu PC.
   - Escanea el código QR que aparece en la consola o escribe la URL indicada (ej. `http://192.168.1.25:3000`).
   - Ingresa la contraseña y ¡listo!

## Estructura del Proyecto
- `server.js`: Servidor Express y lógica de archivos.
- `public/`: Archivos del frontend.
  - `index.html`: Estructura de la web.
  - `styles.css`: Diseño y estilos.
  - `app.js`: Lógica del cliente.
