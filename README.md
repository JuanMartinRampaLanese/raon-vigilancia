# Vigilancia mensual RAON

Vigilamos tu dominio todos los días y te avisamos solo cuando algo cambia.

La demo incluye el panel de vigilancia, tres clientes inventados y 30 días de historial. Podés probar una revisión, avanzar el escenario y ver los correos simulados. Los cambios de la demo se guardan en el navegador.

## Correr localmente

Usá Node.js 24 y ejecutá `npm ci`. Corré `npm run dev`, abrí la dirección local que muestra Next.js y elegí **Ver la demo**.

```sh
npm run simular -- --escenario test-data/escenarios/noviembre.json
npm run parecidos -- empresa.com.uy --sin-red
```

El listado con `--sin-red` imprime las variantes. Sin esa opción, consulta únicamente DNS (NS, A, AAAA y MX).

## Publicar la demo en Vercel

1. Importá el repositorio como proyecto de Next.js en Vercel.
2. En la configuración del proyecto, agregá `NEXT_PUBLIC_DEMO_MODE=true` en Production y Preview. La demo funciona con datos inventados y el motor incluido en el repositorio. [Variables de entorno en Vercel](https://vercel.com/docs/environment-variables)
3. Desplegá el proyecto y verificá que **Ver la demo** abra el panel con tres clientes y cinco dominios. En **Simular**, elegí «Repetir el mes desde el día 1», avanzá un día y recargá la pantalla para comprobar que el navegador conserva el avance.

## Sincronizar el motor

Ubicá el repositorio `raon-chequeo-dominio` junto a este proyecto y ejecutá `npm run sync:chequeo`. La copia registra el commit y la fecha en `lib/chequeo/ORIGEN.md`. Si hay que cambiar el motor, hacelo en el repositorio original.

## Publicar el panel en Netlify

1. Revisá y aplicá manualmente los archivos de `supabase/migrations/` en orden en el proyecto `raon-seguridad` de São Paulo (`sa-east-1`). Cargá los correos autorizados en minúscula en `public.administradores` desde el editor SQL con un rol propietario. Por ejemplo, `insert into public.administradores (email) values ('admin@raon.example');`.
2. En **Authentication → URL Configuration** de Supabase, configurá **Site URL** con la URL pública de Netlify o tu dominio propio. Permití la URL exacta de esa aplicación con el sufijo `/auth/confirmar`. Usá `<a href="{{ .SiteURL }}/auth/confirmar?token_hash={{ .TokenHash }}">Entrar a Vigilancia</a>` en **Magic Link** y en **Confirm signup** para el primer acceso. Configurá SMTP para Auth si necesitás entregar enlaces a correos ajenos al equipo del proyecto. [Autenticación del lado del servidor en Supabase](https://supabase.com/docs/guides/auth/server-side)
3. Verificá el dominio del remitente en Resend y creá una clave con permiso de envío. Configurá `EMAIL_FROM` con una dirección de ese dominio. [Dominios en Resend](https://resend.com/docs/dashboard/domains/introduction)
4. Importá el repositorio en Netlify con el preset de Next.js. Usá el build y el directorio de funciones de `netlify.toml`. Dejá que Netlify detecte su adaptador de Next.js. [Next.js en Netlify](https://docs.netlify.com/build/frameworks/framework-setup-guides/nextjs/overview/)

### Variables de producción

| Variables                                                   | Configuración                                                                                                                                                                                                                     |
| ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_DEMO_MODE`                                     | `false` en el sitio de producción.                                                                                                                                                                                                |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | URL del proyecto y clave pública. Configuralas para Builds y Functions.                                                                                                                                                           |
| `SUPABASE_SERVICE_ROLE_KEY`, `RESEND_API_KEY`               | Secretos con alcance Functions. Usá la clave de servicio del proyecto y una clave de envío de Resend.                                                                                                                             |
| `URL_APP`                                                   | URL pública canónica sin ruta. Si falta, se usa la variable `URL` de Netlify. Debe coincidir con Site URL en Supabase.                                                                                                            |
| `EMAIL_FROM`, `EMAIL_RAON`, `CHEQUEO_URL_PUBLICA`           | Remitente verificado, buzón interno y URL pública del chequeo.                                                                                                                                                                    |
| `MODO_PRUEBA`, `EMAIL_PRUEBA`                               | Empezá con `true` y un buzón de prueba válido. El modo prueba redirige todos los envíos de vigilancia y elimina las copias ocultas originales. Los enlaces de acceso los entrega Supabase Auth a los administradores autorizados. |
| `DOMINIOS_POR_CORRIDA`                                      | Entre 1 y 6. El valor por defecto es 4.                                                                                                                                                                                           |

Configurá los valores de servidor para Functions en el deploy de producción. Al publicar, aparecen `revisar`, `parecidos` e `informe-mensual` como funciones programadas `@hourly`. En **Configuración** podés ver la fecha, los dominios y los errores de la última corrida de cada tarea. Netlify interpreta el cron en UTC. La app evalúa las ventanas de revisión y envío en Montevideo. [Funciones programadas de Netlify](https://docs.netlify.com/build/functions/scheduled-functions/)

### Comprobar el acceso y los envíos

- En una ventana privada, abrí `/panel` y comprobá que redirija a `/entrar`. Pedí un enlace con un correo autorizado y confirmá que abre el panel. Probá un correo fuera de `administradores` y verificá que no recibe enlace de acceso desde la app. Quitá temporalmente un administrador de prueba de la lista y comprobá que su sesión pierde acceso al panel.
- Para verificar RLS, corré `npm test -- tests/supabase.test.ts`. La prueba ejecuta la migración en PostgreSQL en memoria y simula los roles de Supabase y los correos del JWT. En una instancia de revisión, verificá también que un usuario de Auth fuera de la lista no pueda leer ni modificar tablas por la API, y que un administrador sí pueda operar con los datos de vigilancia. La lista de administradores se mantiene con un rol propietario.
- Con `MODO_PRUEBA=true`, creá un cliente de prueba con un dominio propio autorizado y usá **Revisar ahora**. Abrí **Mandar el informe del mes**, revisá el destinatario y confirmá. Si está fuera del horario de Montevideo, el envío queda en espera. Repetí la acción y verificá que haya una sola fila para la clave del informe. Los intentos usan esa misma clave en Resend. Si vence la vigencia de la clave, el envío queda fallido para revisión interna. [Claves de idempotencia de Resend](https://resend.com/docs/dashboard/emails/idempotency-keys)

## Uso responsable

Pedí autorización escrita para vigilar el dominio de un cliente. Usá sus datos de contacto para prestar el servicio y eliminá sus datos al darlo de baja. El diseño toma en cuenta el principio de finalidad de la Ley 18.331 de Uruguay. [Texto de la Ley 18.331](https://www.impo.com.uy/bases/leyes/18331-2008)

Los dominios parecidos se verifican solo por DNS. Los datos de prueba usan nombres inventados y el sufijo reservado `.example`.

## Próximas fases

- Fase 4. WhatsApp opcional y documentación de portfolio.

**RAON** — Juan Martín Rampa Lanese (JuanMa).

© 2026 RAON. Todos los derechos reservados. El código se publica para mostrar el trabajo. Para usarlo en tu negocio, contactanos.
