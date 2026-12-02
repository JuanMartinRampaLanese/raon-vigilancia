# AGENTS.md — Instrucciones para Codex

Proyecto: **Vigilancia mensual RAON**. Es un repositorio **público** que funciona como portfolio y como producto que se vende (el abono mensual de ciberseguridad).
La especificación completa está en `SPEC.md`. Leela entera antes de tocar código.

## Cómo trabajar
- Implementá **solo la fase que pide la tarea**. No adelantes trabajo de otras fases.
- El motor del chequeo vive en `../raon-chequeo-dominio`. Se trae con `npm run sync:chequeo` a `lib/chequeo/`. **No edites `lib/chequeo/` a mano**: si el motor necesita un cambio, anotalo en el registro como pendiente para el repo del chequeo.
- Si el repo ya tiene código de una versión anterior, no lo tires: comparalo con la SPEC, reutilizá lo que sirva y anotá en el registro qué cambiaste y por qué.
- Al terminar una fase tienen que pasar: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` y `npm run format:check`.
- Marcá con `[x]` en `SPEC.md` los ítems terminados y escribí una entrada en «Registro de avances»: qué hiciste, qué decidiste y qué hay que probar a mano.
- Si algo es ambiguo, elegí la opción más simple y segura y anotala en el registro.

## Comandos
| Acción | Comando |
|---|---|
| Instalar | `npm ci` |
| Traer el motor del chequeo | `npm run sync:chequeo` |
| Desarrollo | `npm run dev` |
| Lint | `npm run lint` |
| Tipos | `npm run typecheck` |
| Tests | `npm test` |
| Build | `npm run build` |
| Formato | `npm run format:check` |
| Simular un mes | `npm run simular -- --escenario test-data/escenarios/noviembre.json` |
| Ver dominios parecidos | `npm run parecidos -- empresa.com.uy --sin-red` |

## Idioma y estilo
- Interfaz, mails a clientes, README, comentarios y commits en **español** (rioplatense, «vos»).
- Nombres del dominio en español: `cliente`, `dominio`, `revision`, `alerta`, `parecido`, `envio`, `corrida`.
- Commits con Conventional Commits en español: `feat: decidir alertas`, `fix: horario de envío`.
- TypeScript en modo `strict`. Sin `any` salvo que esté justificado en un comentario.

## Reglas que no se negocian
1. **Repo público:** nunca commitear secretos, `.env`, ni datos de clientes reales. En `test-data/`, en los tests y en las capturas solo van dominios `.example` y personas inventadas.
2. Variables de entorno documentadas en `.env.example` con valores falsos.
3. `lib/vigilancia/`, `lib/parecidos/generar` y `lib/correos/` son **funciones puras**: reciben `ahora` como parámetro, sin red, sin base de datos, sin leer el reloj del sistema. Todo cambio ahí lleva test.
4. **Los tests nunca usan internet.** Red, almacén, envío y reloj se inyectan.
5. La fecha y la hora se calculan siempre en `America/Montevideo`, nunca con la hora del servidor.
6. **Nunca mandar dos veces el mismo aviso.** La base lo garantiza con el índice único de `envios.clave`, no solo el código.
7. **Un empeoramiento se confirma con una segunda revisión antes de avisar al cliente.** Un `sin_datos` nunca dispara un aviso.
8. Mails al cliente solo entre las 08:00 y las 20:00 de Montevideo. Con `MODO_PRUEBA=true`, todo va a las direcciones de prueba.
9. **Nunca conectarse a un dominio parecido**: solo consultas DNS (NS, A/AAAA, MX). Pueden ser sitios de phishing.
10. La vigilancia hace solo consultas pasivas, las mismas del chequeo. Nada de escanear puertos, probar contraseñas ni buscar subdominios.
11. La `service_role` de Supabase solo en el servidor (funciones programadas y acciones del servidor). RLS en todas las tablas.
12. Textos a clientes sin alarmismo, sin prometer «100 % seguro» y con el estado siempre con ícono **y** texto.
13. No usar `next/font/google`. Validar con Zod toda entrada que llegue al servidor. Dependencias mínimas, mantenidas y conocidas.
