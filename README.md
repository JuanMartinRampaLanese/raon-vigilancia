# Vigilancia mensual RAON

Vigilamos tu dominio todos los días y te avisamos solo cuando algo cambia.

La Fase 1 incluye el motor de vigilancia, el almacén en memoria y la simulación por consola. La simulación usa dominios inventados y muestra los correos que se generarían.

## Correr localmente

Usá Node.js 24 y ejecutá `npm ci`. Con `npm run dev` podés arrancar la base de Next.js.

```sh
npm run simular -- --escenario test-data/escenarios/noviembre.json
npm run parecidos -- empresa.com.uy --sin-red
```

El listado con `--sin-red` imprime las variantes. Sin esa opción, consulta únicamente DNS (NS, A, AAAA y MX).

## Sincronizar el motor

Ubicá el repositorio `raon-chequeo-dominio` junto a este proyecto y ejecutá `npm run sync:chequeo`. La copia registra el commit y la fecha en `lib/chequeo/ORIGEN.md`. Si hay que cambiar el motor, hacelo en el repositorio original.

## Uso responsable

Pedí autorización escrita para vigilar el dominio de un cliente. Usá sus datos de contacto para prestar el servicio y eliminá sus datos al darlo de baja. El diseño toma en cuenta el principio de finalidad de la Ley 18.331 de Uruguay. [Texto de la Ley 18.331](https://www.impo.com.uy/bases/leyes/18331-2008)

Los dominios parecidos se verifican solo por DNS. Los datos de prueba usan nombres inventados y el sufijo reservado `.example`.

## Próximas fases

- Fase 2. Panel y demo.
- Fase 3. Supabase, envío de correos y tareas programadas.
- Fase 4. WhatsApp opcional y documentación de portfolio.

**RAON** — Juan Martín Rampa Lanese (JuanMa).

© 2026 RAON. Todos los derechos reservados. El código se publica para mostrar el trabajo. Para usarlo en tu negocio, contactanos.
