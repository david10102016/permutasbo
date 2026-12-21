# Permutas BO: puesta en marcha
1. **Base de datos.** En Supabase, proyecto PERMUTAS-BO: SQL Editor, pega `supabase/migrations/20261219000000_init.sql` y ejecútalo una sola vez (o `supabase db push`, pero no ambos). Si da error, copia el mensaje exacto.
2. **Login con Google.** Authentication, Providers, Google: actívalo con tu Client ID y Secret de Google Cloud. En Authentication, URL Configuration agrega `http://localhost:3000` y tu dominio de Vercel como Site URL y Redirect URLs.
3. **Primer superadmin.** Entra una vez a la app con Google, luego en SQL Editor: `update profiles set role='superadmin' where id = '<tu uuid de Authentication, Users>';`
4. **Local.** `npx serve .` y abre http://localhost:3000 (usa 3000 para que coincida con el paso 2).
5. **Fuente.** Descarga Atkinson Hyperlegible en formato woff2 y guárdala como `fonts/atkinson.woff2` (sin ella usa la del sistema).
6. **Despliegue.** `git push` a GitHub, importa el repositorio en Vercel (sitio estático, sin build).
Después, borra de Supabase el token `cli-permutas` si ya no lo usas.
