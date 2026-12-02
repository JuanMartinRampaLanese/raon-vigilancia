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

## Uso responsable

Pedí autorización escrita para vigilar el dominio de un cliente. Usá sus datos de contacto para prestar el servicio y eliminá sus datos al darlo de baja. El diseño toma en cuenta el principio de finalidad de la Ley 18.331 de Uruguay. [Texto de la Ley 18.331](https://www.impo.com.uy/bases/leyes/18331-2008)

Los dominios parecidos se verifican solo por DNS. Los datos de prueba usan nombres inventados y el sufijo reservado `.example`.

## Próximas fases

- Fase 3. Supabase, envío de correos y tareas programadas.
- Fase 4. WhatsApp opcional y documentación de portfolio.

**RAON** — Juan Martín Rampa Lanese (JuanMa).

© 2026 RAON. Todos los derechos reservados. El código se publica para mostrar el trabajo. Para usarlo en tu negocio, contactanos.
