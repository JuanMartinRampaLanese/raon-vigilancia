# Vigilancia mensual RAON

Vigilamos tu dominio todos los días y te avisamos solo cuando algo cambia.

[![CI](https://github.com/JuanMartinRampaLanese/raon-vigilancia/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/JuanMartinRampaLanese/raon-vigilancia/actions/workflows/ci.yml)

[Ver la demo de Vigilancia RAON](https://raon-vigilancia.vercel.app)

![Panel de vigilancia y simulación con datos inventados](docs/demo.gif)

## El problema

- Un certificado puede vencer o un registro de correo puede quedar mal configurado entre dos chequeos.
- Una falla pasajera puede parecer un problema real si solo se mide una vez.
- Un dominio con un nombre parecido puede aparecer sin que el equipo que administra el correo se entere.

## Qué hace

- Revisa SPF, DKIM y DMARC todos los días. Si encuentra una web, revisa HTTPS, certificado, encabezados de seguridad y versiones visibles del servidor.
- Avisa al cliente por correo cuando la segunda revisión confirma un empeoramiento y le indica qué puede hacer.
- Informa a RAON de cambios de configuración que no alteran el estado, como una edición del registro SPF.
- Busca dominios parecidos por DNS. Si aparece uno nuevo, deriva el aviso según su riesgo y conserva la lista de los que ya existían.
- Envía un informe mensual con el estado de cada dominio, los cambios para revisar y las mejoras.
- Muestra en el panel interno una línea de tiempo de 30 días por dominio, con marcas donde hubo alertas.

La demo trae tres clientes y cinco dominios inventados. En **Simular**, podés repetir el mes, avanzar un día y ver los correos que se generarían. El navegador guarda los cambios de la demo.

## Cómo funciona

### Corrida diaria

```mermaid
flowchart TD
    Tarea["Tarea horaria en Netlify"] --> Dominios["Elegir los dominios que toca revisar"]
    Dominios --> Motor["Consultar con el motor del chequeo"]
    Motor --> Informe{"¿Se obtuvo un informe?"}
    Informe -->|Sí| Decidir["Guardar la revisión y comparar con la referencia"]
    Informe -->|No| Incidencia["Aplicar la regla de reintento o aviso a RAON"]
    Decidir --> Confirmar["Confirmar empeoramientos en una segunda revisión"]
    Decidir --> Interno["Derivar los cambios internos a RAON"]
    Decidir --> Mensual["Registrar mejoras y renovaciones para el informe mensual"]
    Confirmar -->|Confirmado| Avisar["Encolar el aviso al cliente"]
    Avisar --> Horario["Enviar dentro del horario de Montevideo"]
```

### Confirmación en dos pasos

```mermaid
flowchart TD
    Primera["Primera revisión detecta un empeoramiento"] --> Pendiente["Guardar alerta pendiente y conservar la referencia del control"]
    Pendiente --> Segunda["Hacer otra revisión después de al menos 30 minutos"]
    Segunda --> Coincide{"¿Se repitió el empeoramiento con el mismo código?"}
    Coincide -->|Sí| Confirmada["Confirmar la alerta y preparar el correo"]
    Coincide -->|No| Descartada["Descartar esa alerta pendiente"]
```

Si una revisión completa falla, la tarea la vuelve a intentar en una corrida posterior. Un control sin datos no genera un aviso al cliente.

## Decisiones técnicas

- **Motor compartido.** Vigilancia usa el mismo motor del [chequeo de dominio de RAON](https://raon-chequeo-dominio.vercel.app), copiado con un script que registra su origen.
- **Decisión pura.** `decidir` compara informes sin consultar la red ni la base de datos. Los tests inyectan el reloj, el almacén y el envío.
- **Referencia por control.** Un control sin datos conserva el último valor conocido. Durante la confirmación también se mantiene la referencia del control pendiente.
- **Confirmación en dos pasos.** Una segunda medición debe repetir el empeoramiento antes de avisar al cliente.
- **Idempotencia.** Postgres exige una clave única por envío y Resend recibe la misma clave en cada intento.
- **Horario de envío.** Los avisos al cliente se despachan de 08:00 a 20:00 en `America/Montevideo`. Los avisos internos a RAON pueden salir a cualquier hora.
- **Corridas cortas.** La tarea trabaja en lotes y reserva margen para guardar resultados dentro del límite de 30 segundos de las funciones programadas.

## Correr localmente

Usá Node.js 24 y ejecutá `npm ci`. Corré `npm run dev`, abrí la dirección local que muestra Next.js y elegí **Ver la demo**.

### Simular un mes desde la consola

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

1. Revisá las migraciones de `supabase/migrations/`. RAON aplica las pendientes mediante el conector de Supabase. La migración inicial ya está aplicada en `raon-seguridad` de São Paulo (`sa-east-1`). Cargá los correos autorizados en minúscula en `public.administradores` con un rol propietario. Por ejemplo, `insert into public.administradores (email) values ('admin@raon.example');`.
2. En **Authentication → URL Configuration** de Supabase, configurá **Site URL** con la URL pública de Netlify o tu dominio propio. Permití la URL exacta de esa aplicación con el sufijo `/auth/confirmar`. Usá `<a href="{{ .SiteURL }}/auth/confirmar?token_hash={{ .TokenHash }}">Entrar a Vigilancia</a>` en **Magic Link** y en **Confirm signup** para el primer acceso. [Autenticación del lado del servidor en Supabase](https://supabase.com/docs/guides/auth/server-side)
3. Verificá el dominio del remitente en Resend y creá una clave con permiso de envío. Configurá `EMAIL_FROM` con una dirección de ese dominio. [Dominios en Resend](https://resend.com/docs/dashboard/domains/introduction)
4. Importá el repositorio en Netlify con el preset de Next.js. Usá el build y el directorio de funciones de `netlify.toml`. Dejá que Netlify detecte su adaptador de Next.js. [Next.js en Netlify](https://docs.netlify.com/build/frameworks/framework-setup-guides/nextjs/overview/)

### Variables de producción

| Variables                                                   | Configuración                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_DEMO_MODE`                                     | `false` en el sitio de producción.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | URL del proyecto y clave pública. Configuralas para Builds y Functions.                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `SECRETS_SCAN_OMIT_KEYS`                                    | Lista de todas las variables que no son secretas, para que el escáner de Netlify no frene el build: `NEXT_PUBLIC_DEMO_MODE,URL_APP,NEXT_PUBLIC_SUPABASE_URL,NEXT_PUBLIC_SUPABASE_ANON_KEY,EMAIL_FROM,EMAIL_RAON,CHEQUEO_URL_PUBLICA,MODO_PRUEBA,EMAIL_PRUEBA,DOMINIOS_POR_CORRIDA,NEXT_PUBLIC_WHATSAPP`. Netlify puede guardar todas las variables como secretas al importarlas, y sus valores aparecen a propósito en el build o en el repo. Dejá `SUPABASE_SERVICE_ROLE_KEY` y `RESEND_API_KEY` fuera de la lista. |
| `SUPABASE_SERVICE_ROLE_KEY`, `RESEND_API_KEY`               | Secretos con alcance Functions. Usá la clave de servicio del proyecto y una clave de envío de Resend.                                                                                                                                                                                                                                                                                                                                                                                                                |
| `URL_APP`                                                   | URL pública canónica sin ruta. Si falta, se usa la variable `URL` de Netlify. Debe coincidir con Site URL en Supabase.                                                                                                                                                                                                                                                                                                                                                                                               |
| `EMAIL_FROM`, `EMAIL_RAON`, `CHEQUEO_URL_PUBLICA`           | Remitente verificado, buzón interno y URL pública del chequeo.                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `MODO_PRUEBA`, `EMAIL_PRUEBA`                               | Empezá con `true` y un buzón de prueba válido. El modo prueba redirige todos los envíos de vigilancia y elimina las copias ocultas originales. Los enlaces de acceso los entrega Supabase Auth a los administradores autorizados.                                                                                                                                                                                                                                                                                    |
| `DOMINIOS_POR_CORRIDA`                                      | Entre 1 y 6. El valor por defecto es 4.                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |

Configurá los valores de servidor para Functions en el deploy de producción. Al publicar, aparecen `revisar`, `parecidos` e `informe-mensual` como funciones programadas `@hourly`. En **Configuración** podés ver la fecha, los dominios y los errores de la última corrida de cada tarea. Netlify interpreta el cron en UTC. La app evalúa las ventanas de revisión y envío en Montevideo. [Funciones programadas de Netlify](https://docs.netlify.com/build/functions/scheduled-functions/)

La lista de exclusión del escáner contiene nombres de variables separados por comas. `SUPABASE_SERVICE_ROLE_KEY` y `RESEND_API_KEY` siguen protegidas. [Escaneo de secretos en Netlify](https://docs.netlify.com/build/environment-variables/secrets-controller/)

### SMTP de Resend para Supabase Auth

En Supabase, abrí **Authentication → Email → SMTP Settings** y activá el SMTP personalizado. Configurá el host `smtp.resend.com`, el puerto `465` con TLS implícito y el usuario `resend`. Usá una clave de envío de Resend como contraseña. Poné `RAON` como nombre de remitente y una dirección del dominio verificado. Guardá la clave en Supabase Auth. Los avisos y los informes de vigilancia usan por separado la API de Resend desde las funciones de Netlify. [Configurar Resend SMTP en Supabase](https://resend.com/docs/send-with-supabase-smtp)

### Comprobar el acceso y los envíos

- En una ventana privada, abrí `/panel` y comprobá que redirija a `/entrar`. Pedí un enlace con un correo autorizado y confirmá que abre el panel. Probá un correo fuera de `administradores` y verificá que no recibe enlace de acceso desde la app. Quitá temporalmente un administrador de prueba de la lista y comprobá que su sesión pierde acceso al panel.
- Para verificar RLS, corré `npm test -- tests/supabase.test.ts`. La prueba ejecuta la migración en PostgreSQL en memoria y simula los roles de Supabase y los correos del JWT. En una instancia de revisión, verificá también que un usuario de Auth fuera de la lista no pueda leer ni modificar tablas por la API, y que un administrador sí pueda operar con los datos de vigilancia. La lista de administradores se mantiene con un rol propietario.
- Con `MODO_PRUEBA=true`, creá un cliente de prueba con un dominio propio autorizado y usá **Revisar ahora**. Abrí **Mandar el informe del mes**, revisá el destinatario y confirmá. Si está fuera del horario de Montevideo, el envío queda en espera. Repetí la acción y verificá que haya una sola fila para la clave del informe. Los intentos usan esa misma clave en Resend. Si vence la vigencia de la clave, el envío queda fallido para revisión interna. [Claves de idempotencia de Resend](https://resend.com/docs/dashboard/emails/idempotency-keys)

## Uso responsable

Pedí autorización escrita para vigilar el dominio de un cliente. Usá sus datos de contacto para prestar el servicio y eliminá sus datos al darlo de baja. El diseño toma en cuenta el principio de finalidad de la Ley 18.331 de Uruguay. [Texto de la Ley 18.331](https://www.impo.com.uy/bases/leyes/18331-2008)

El servicio hace chequeos pasivos y los dominios parecidos se verifican solo por DNS. El panel requiere una sesión de administrador, las tablas de Supabase tienen RLS y la clave `service_role` queda en el servidor. Los logs operativos usan identificadores. Los datos de prueba usan nombres inventados y el sufijo reservado `.example`. Si encontrás una falla, seguí el canal indicado en [SECURITY.md](SECURITY.md).

## Roadmap

- Contraseñas filtradas con verificación de propiedad y vencimiento del dominio por RDAP.
- Consultas a listas negras de correo.
- Panel para clientes y cobro automático del abono.
- Baja de empleados, verificación de backups y vigilancia de cuentas.
- Avisos por WhatsApp cuando los pida un cliente con abono.

## Autor

**RAON** — Juan Martín Rampa Lanese (JuanMa) · [contacto@raon.uy](mailto:contacto@raon.uy) · [WhatsApp](https://wa.me/59891203644) · [LinkedIn](https://www.linkedin.com/in/juanmartinrampa)

## Licencia

© 2026 RAON. Todos los derechos reservados. El código se publica para mostrar el trabajo; para usarlo en tu negocio, contactanos.
