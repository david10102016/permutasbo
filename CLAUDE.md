# Permutas BO: reglas del proyecto
Plataforma de permutas del magisterio boliviano. JS vanilla (módulos ES), Supabase, Vercel. Sin frameworks.
## Reglas de seguridad (no negociables)
- Nunca pedir ni guardar nombre, CI, teléfono o correo en permutas. Formularios solo con listas, chips y números.
- La vista pública usa solo `swaps_public` (sin user_id ni contactos). Los contactos viven en `request_contacts`, sin políticas RLS: solo se leen con `get_contact()` cuando ambos aceptaron.
- Toda regla vive en la base (RLS, triggers, funciones SECURITY DEFINER), nunca solo en el frontend.
- Usar `h()` o `textContent`. Prohibido `innerHTML` con datos de usuarios.
- La clave `secret`/`service_role` y la contraseña de la base nunca van en el código, en Git ni en el chat.
- Cambios de esquema: solo con nuevas migraciones en `supabase/migrations/`, nunca editando la inicial.
## Diseño
Una familia tipográfica (Atkinson Hyperlegible), paleta sobria, íconos SVG (nada de emojis), móvil primero, movimiento solo como respuesta a una acción, textos cortos en voz activa.
## Sectores
Solo `magisterio` está activo. Para sumar uno: filas en `sectors` y `sector_fields`, sin tocar código. Policía y militares requieren revisión legal antes de activarse.
