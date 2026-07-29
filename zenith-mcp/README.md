# ZenithFit MCP Server

Este es un servidor Model Context Protocol (MCP) que permite a herramientas de IA (como Claude Desktop, Windsurf, Cursor) conectarse directamente a tu historial de entrenamientos de ZenithFit almacenado en Firebase.

## Requisitos Previos

1. **Node.js** instalado en tu máquina.
2. **Firebase Service Account Key**: Necesitas generar una clave privada desde la consola de Firebase.
3. **API Key de ZenithFit**: Se genera desde la propia aplicación (Sección: Ajustes -> Zenith AI Sync).

## Configuración

1. **Instalar dependencias**:
   ```bash
   npm install
   ```

2. **Obtener la clave de Firebase**:
   - Ve a [Firebase Console](https://console.firebase.google.com/).
   - Selecciona tu proyecto (`pagina-ejercicio` o el ID que tengas).
   - Ve a **Configuración del proyecto** (rueda dentada) -> **Cuentas de servicio**.
   - Haz clic en **Generar nueva clave privada**.
   - Descarga el archivo JSON y guárdalo en un lugar seguro (por ejemplo, en esta misma carpeta, PERO asegúrate de no subirlo a GitHub).

3. **Configurar en Claude Desktop** (o cualquier cliente MCP):
   - Abre la configuración de tu cliente MCP (en Claude Desktop, haz clic en tu nombre -> Settings -> Developer -> Edit Config).
   - Añade el servidor ZenithFit:

   ```json
   {
     "mcpServers": {
       "zenithfit": {
         "command": "node",
         "args": ["C:/Ruta/A/Tu/Proyecto/zenith-mcp/index.js"],
         "env": {
           "ZENITH_MCP_KEY": "zf_sk_TU_API_KEY_GENERADA_EN_LA_APP",
           "GOOGLE_APPLICATION_CREDENTIALS": "C:/Ruta/A/Tu/Proyecto/zenith-mcp/firebase-service-account.json"
         }
       }
     }
   }
   ```

## Uso

Una vez configurado y reiniciado tu cliente de IA (como Claude), simplemente pídele cosas como:
- *"Revisa mis entrenamientos de ZenithFit y dime si mi volumen de pecho está estancado."*
- *"Usa la herramienta get_fitness_history para ver mis últimos 10 entrenos y hazme una rutina para hoy."*

El servidor MCP validará tu `ZENITH_MCP_KEY` contra Firebase, encontrará tu usuario, y le pasará a la IA un resumen súper comprimido de tus entrenamientos en Markdown para ahorrar tokens.
