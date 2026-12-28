# Petdawg Ventas

Registro de ventas: sitio estático (HTML, CSS y JS sin compilación) con Supabase como base de datos.

- `app.js` contiene solo la clave pública de Supabase. Las tablas no están expuestas: todo pasa por funciones que validan la sesión y el rol.
- Las claves se guardan cifradas con bcrypt y hay bloqueo por intentos fallidos.
- Para probar en el computador: `python3 -m http.server 4173`
