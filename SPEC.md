# SPEC — Vigilancia mensual de dominio y correo

> Producto de **RAON** (agencia de automatización, IA y ciberseguridad para pymes, Montevideo). Es el producto 3 de la línea de ciberseguridad: el **abono mensual**. Usa el motor del chequeo de dominio (producto 1) todos los días.
> Este archivo es la fuente de verdad. Codex implementa una fase por tarea y marca los ítems al terminar.

---

## 1. Qué es

Un servicio que revisa **todos los días** los dominios de cada cliente con el chequeo de dominio y **avisa solo cuando algo cambia**:
- **empeoró algo** (por ejemplo, alguien borró el DMARC, el certificado está por vencer o la web dejó de usar HTTPS) → mail al cliente con qué pasó y qué hacer, con copia a RAON;
- **cambió un registro** sin que cambie el estado (por ejemplo, editaron el SPF) → aviso solo a RAON, para revisar si fue a propósito;
- **alguien registró un dominio parecido** (`empresa-uy.com`, `ernpresa.com.uy`) → aviso, más fuerte si ese dominio puede mandar mails;
- **una vez por mes**, un informe con el estado de cada dominio, lo que cambió, lo que se arregló y lo que conviene hacer.

Antes de avisar que algo empeoró, lo confirma con una segunda revisión: un corte de un minuto no despierta a nadie.

El panel es **solo para RAON**: el cliente no entra a ningún lado, recibe los mails y un enlace al informe público de su dominio.

Más adelante, los productos 4 a 6 (baja de empleados, verificación de backups, vigilancia de cuentas) se suman como módulos de esta misma app: comparten clientes, avisos e informe mensual.

## 2. Para quién
Pymes con dominio propio que ya pasaron por la revisión gratis o por el chequeo: estudios contables, inmobiliarias, clínicas, administradoras de edificios. Se vende como «lo vigilamos todos los días y te avisamos apenas algo cambia».

## 3. Stack
- Next.js (versión estable actual, App Router) + TypeScript `strict`
- Tailwind CSS + shadcn/ui
- Zod, Vitest
- **Motor del chequeo copiado** desde `../raon-chequeo-dominio/lib` a `lib/chequeo/` con `npm run sync:chequeo` (sección 5). Trae `tldts` e `ipaddr.js` como dependencias.
- Supabase (Auth por enlace mágico + Postgres) — **desde la Fase 3**; sin variables de Supabase la app funciona en modo demo
- Resend para mail (Fase 3); WhatsApp Cloud API de Meta (roadmap: cuando un cliente con abono lo pida)
- **Producción en Netlify** (Next.js + funciones programadas en `netlify/functions/`). **Demo en Vercel** con `NEXT_PUBLIC_DEMO_MODE=true`.

## 4. Estructura de carpetas

```
app/
  page.tsx                  landing corta + botón "Ver la demo"
  panel/                    clientes, estado de cada dominio y alertas abiertas
  clientes/nuevo/
  clientes/[id]/            dominios, contactos, línea de tiempo, alertas, envíos
  alertas/                  todas las alertas, con filtros
  simular/                  (modo demo) avanzar días y ver qué se mandaría
  configuracion/            remitente, copia a RAON, horario de envío
  entrar/                   login por enlace mágico (Fase 3)
lib/
  chequeo/                  copia del motor del chequeo (NO se edita a mano)
  vigilancia/               decidir (función pura), referencia, línea de tiempo
  parecidos/                generar variantes (pura) y evaluarlas
  correos/                  plantillas de alerta, bienvenida e informe mensual
  fechas/                   hoy y hora en Montevideo, mes anterior
  almacen/                  interfaz Almacen + local (demo) y Supabase
  envio/                    Resend con MODO_PRUEBA
  tareas/                   lo que corre cada función programada, testeable
netlify/functions/          revisar, parecidos, informe-mensual (Fase 3)
scripts/
  sync-chequeo.mjs
  simular.ts                CLI
  parecidos.ts              CLI
supabase/migrations/        (Fase 3)
test-data/                  clientes, dominios y escenarios inventados + esperados
```

## 5. Motor del chequeo (`lib/chequeo/`)
- `npm run sync:chequeo` copia desde `../raon-chequeo-dominio/lib` las carpetas `dominio`, `consultas`, `evaluar`, `informe`, `textos` y el archivo `modelo.ts` a `lib/chequeo/`, **reescribe los imports** `@/lib/` → `@/lib/chequeo/` y escribe `lib/chequeo/ORIGEN.md` con el commit de origen (`git -C ../raon-chequeo-dominio rev-parse HEAD`) y la fecha.
- Si la carpeta de origen no existe, el script termina con un mensaje claro y no toca nada.
- **Requisito:** la Fase 3 del chequeo terminada, porque trae `compararInformes` (sección 16 del SPEC del chequeo).
- `lib/chequeo/` no se edita a mano: los cambios se hacen en el repo del chequeo y se vuelve a sincronizar. Un test verifica que `ORIGEN.md` exista y que `lib/chequeo` exporte `obtenerDatos`, `armarInforme`, `compararInformes`, `normalizar` y `RedNode`.

## 6. Modelo de datos (TypeScript)

```ts
import type { Informe, IdControl, Estado } from '@/lib/chequeo/modelo';

interface Cliente {
  id: string;
  nombre: string;                    // "Estudio Pérez & Asociados"
  contacto: string;                  // nombre de la persona
  emailsAviso: string[];             // 1 a 3
  telefono?: string;                 // contacto y futuro canal WhatsApp
  whatsappConsentimiento: boolean;
  activo: boolean;
  altaEl: string;                    // 'AAAA-MM-DD'
  notas?: string;
}

interface Dominio {
  id: string;
  clienteId: string;
  dominio: string;                   // normalizado con `normalizar` del motor
  selectorDkim?: string;
  activo: boolean;
  ultimaRevisionEl?: string;         // ISO
  referencia?: Informe;              // informe de referencia, fusionado control por control (sección 8); se guarda tal cual (jsonb)
  confirmarPendiente: boolean;       // hay un empeoramiento esperando la segunda revisión
  parecidosRevisadosEl?: string;     // ISO
}

interface Revision {
  id: string;
  dominioId: string;
  fecha: string;                     // ISO
  general: Estado;
  informe: Informe;                  // el informe completo, versión 1
}

type TipoAlerta = 'empeoro' | 'cambio' | 'mejoro' | 'renovado' | 'parecido_nuevo' | 'bienvenida';
type EstadoAlerta = 'pendiente' | 'confirmada' | 'descartada' | 'enviada' | 'registrada';
type Destino = 'cliente' | 'raon' | 'informe';   // 'informe' = solo va al informe mensual

interface Alerta {
  id: string;
  dominioId: string;
  revisionId?: string;
  tipo: TipoAlerta;
  control?: IdControl;
  antes?: { estado: Estado; codigo: string };
  despues?: { estado: Estado; codigo: string };
  parecido?: string;                 // para 'parecido_nuevo'
  mensaje: string;
  destino: Destino;
  estado: EstadoAlerta;
  creadaEl: string;
  enviadaEl?: string;
}

type RiesgoParecido = 'alto' | 'medio' | 'bajo';

interface Parecido {
  id: string;
  dominioId: string;
  candidato: string;                 // 'ernpresa.com.uy'
  tecnica: string;                   // 'homoglifo', 'omision', 'otra_terminacion', …
  tieneWeb: boolean;
  tieneMx: boolean;
  riesgo: RiesgoParecido;            // alto: tiene MX; medio: solo web; bajo: solo registrado
  detectadoEl: string;
  ultimoVistoEl: string;
  estado: 'activo' | 'caido' | 'propio' | 'ignorado';
}

interface Envio {
  id: string;
  clienteId?: string;
  clave: string;                     // idempotencia: 'alerta:<id>', 'informe:<clienteId>:<AAAA-MM>', 'bienvenida:<dominioId>'
  tipo: 'alerta' | 'aviso_raon' | 'bienvenida' | 'informe_mensual';
  canal: 'email' | 'whatsapp';
  para: string[];
  asunto: string;
  estado: 'enviando' | 'enviado' | 'error' | 'en_espera' | 'fallido';
  ultimoIntentoEl?: string;          // ISO de la reserva del envío
  erroresSeguidos?: number;
  error?: string;
  idProveedor?: string;
  creadoEl: string;
}
```

## 7. Revisión diaria (`lib/tareas/revisar.ts`)
- Corre **cada hora**. Toma hasta `DOMINIOS_POR_CORRIDA` dominios (por defecto 4) que cumplan una de estas condiciones, primero los más atrasados:
  1. `confirmarPendiente = true` y la última revisión fue hace 30 minutos o más;
  2. no se revisaron hoy (fecha de Montevideo) y la hora de Montevideo es 06:00 o más.
- Revisa los dominios en paralelo con el motor (`dominioExiste` + `obtenerDatos` + `armarInforme`), cada uno con su propio `RedNode` y el tope de 12 s del motor. **Tiempo máximo de la corrida: 25 s** (las funciones programadas de Netlify cortan a los 30 s); lo que no terminó queda para la próxima.
- Por cada dominio: guarda la `Revision`, llama a `decidir` (sección 8) y aplica el resultado. Después manda lo que haya que mandar (sección 10).
- Si el dominio dejó de existir (`inexistente`), crea una alerta `cambio` a RAON (no al cliente) y no guarda revisión.
- Si el motor tira `no_se_pudo` (todo `sin_datos`), no guarda nada y lo reintenta en la próxima corrida; después de 3 corridas seguidas sin poder, aviso a RAON.
- Capacidad: 4 dominios × 18 corridas útiles por día = 72 dominios. Para más, subir `DOMINIOS_POR_CORRIDA` (máximo 6).

## 8. Decidir qué avisar (`lib/vigilancia/decidir.ts`)

Función pura:
```ts
decidir(entrada: {
  dominio: Dominio;
  referencia: Informe | null;        // el informe de referencia (no la última revisión cruda)
  actual: Informe;
  pendientes: Alerta[];              // alertas 'pendiente' de este dominio
  ahora: string;                     // ISO
}): {
  nuevaReferencia: Informe;          // la que se guarda como referencia después de esta corrida
  alertasNuevas: Omit<Alerta, 'id' | 'dominioId' | 'revisionId'>[];
  confirmar: string[];               // ids de pendientes que pasan a 'confirmada'
  descartar: string[];               // ids de pendientes que pasan a 'descartada'
  confirmarPendiente: boolean;       // si el dominio necesita una segunda revisión
}
```

Reglas, en este orden:
1. **Primera revisión** (`referencia = null`): no hay alertas de cambios. Se crea una alerta `bienvenida` con destino `cliente` (sección 10) y `nuevaReferencia = actual`.
2. **Referencia por control:** `fusionarReferencia(referencia, actual)` arma la nueva referencia control por control: si en `actual` un control quedó `sin_datos`, se conserva el de la referencia. Así, «bien → sin datos → riesgo» se detecta como «bien → riesgo» y no se pierde la alerta.
3. `cambios = compararInformes(referencia, actual)` (del motor).
4. **Empeoró** (`tipo = 'empeoro'`):
   - si ya hay una pendiente del mismo control con el mismo `despues.codigo` → se **confirma** (va al cliente);
   - si no → se crea una alerta `empeoro` en estado `pendiente`, destino `cliente`, y `confirmarPendiente = true`. Mientras haya pendientes, la referencia de **ese control** no se actualiza.
5. **Pendiente que no se repitió:** si una pendiente ya no aparece en `cambios` (el control volvió a como estaba) → se **descarta** y el dominio deja de esperar confirmación.
6. **Cambió sin cambiar el estado** (`tipo = 'cambio'`):
   - si el control es `certificado` y `antes.codigo === despues.codigo` (solo cambió la fecha de vencimiento) → alerta `renovado`, destino `informe`, estado `registrada`;
   - si no → alerta `cambio`, destino `raon`, estado `confirmada` (sin segunda revisión).
7. **Mejoró** (`tipo = 'mejoro'`) → alerta `mejoro`, destino `informe`, estado `registrada`. No se manda en el momento: va en el informe mensual.
8. **La web desapareció o apareció** (`web.host` pasó de algo a `null` o al revés) → **una sola** alerta `cambio` a RAON. En esa corrida se ignoran los cambios de los controles web que aparecen o desaparecen (`antes` o `despues` en `null`): `compararInformes` devuelve uno por control y serían cuatro avisos por lo mismo.
9. Determinística: misma entrada → misma salida, con las alertas ordenadas por control en el orden del informe. Ordenar sin `localeCompare`.

Mensajes (`mensaje`) en español simple, armados con el `titulo` del control y los resúmenes del motor. Ejemplos: «El DMARC de estudio.com.uy pasó de proteger a solo observar», «Al certificado de la web le quedan 7 días», «La web dejó de redirigir a HTTPS».

## 9. Dominios parecidos (`lib/parecidos/`)
- `generarVariantes(dominio)`: función pura, determinística, **máximo 300** variantes, sin incluir el dominio original ni etiquetas inválidas. Trabaja sobre la etiqueta registrable (`empresa` de `empresa.com.uy`) con estas técnicas, en este orden de prioridad:
  1. `otra_terminacion`: la misma etiqueta con `.uy`, `.com.uy`, `.com`, `.net`, `.org`, `.com.ar`, `.net.uy`, `.org.uy` (las que no sean la original);
  2. `omision` (falta una letra), `repeticion` (una letra doble), `transposicion` (dos letras cambiadas de lugar);
  3. `homoglifo`: `m`↔`rn`, `l`↔`1`, `o`↔`0`, `i`↔`l`, `e`↔`3`, `a`↔`4`, `s`↔`5`, `w`↔`vv`;
  4. `tecla_vecina`: una letra por una vecina del teclado español (QWERTY con ñ);
  5. `guion`: guion agregado entre palabras o al final (`empresa-uy`), guion quitado;
  6. `agregado`: `-uy`, `uy`, `online`, `web`, `mail`, `soporte` antes o después de la etiqueta.
  Las técnicas 2 a 6 se aplican con la terminación original y con `.com`; la técnica 1 va primero.
- **Verificación (solo DNS, nunca HTTP):** para cada variante, consulta NS; si existe, consulta A/AAAA y MX. `tieneMx` y `tieneWeb` salen de ahí. **Nunca se conecta a los dominios parecidos**: pueden ser sitios de phishing.
- `riesgo`: `alto` si tiene MX (puede mandar y recibir mails haciéndose pasar), `medio` si solo tiene web, `bajo` si solo está registrado.
- Tarea `lib/tareas/parecidos.ts`: corre cada hora, toma **1 dominio** cuyo `parecidosRevisadosEl` tenga más de 7 días (o nunca), consulta las variantes con 20 en paralelo y tiempo máximo de 25 s (si no termina, guarda lo avanzado y sigue en la próxima).
- La **primera** revisión de un dominio guarda los parecidos que ya existen como línea base: no genera alertas, pero aparecen en el primer informe mensual («Ya existían estos dominios parecidos»).
- Después, un parecido **nuevo** → alerta `parecido_nuevo`: destino `cliente` si el riesgo es `alto` o `medio`; destino `raon` si es `bajo`. Un parecido que ya no existe pasa a `caido` (va al informe).
- En el panel, un parecido se puede marcar como `propio` (por ejemplo, `raon.com.uy` para `raon.uy`) o `ignorado`: no vuelve a avisar.

## 10. Avisos y mails (`lib/correos/`, `lib/envio/`)
- **Alerta al cliente** (empeoró confirmado o parecido nuevo alto/medio). Asunto: `Cambio en la seguridad de {dominio}: {titulo}`. Cuerpo: qué pasó (`mensaje`), qué significa (resumen del hallazgo nuevo), qué hacer (`queHacer` del motor), enlace al informe público (`${CHEQUEO_URL_PUBLICA}/d/{dominio}`) y cierre: «Si querés que lo arreglemos, respondé este mail o escribinos por WhatsApp.» Copia oculta a `EMAIL_RAON`.
- **Aviso a RAON** (cambio, parecido bajo, dominio inexistente, 3 corridas fallidas). Asunto: `[Vigilancia] {cliente} — {dominio}: {mensaje}`. Solo a `EMAIL_RAON`.
- **Bienvenida** (primera revisión): «Empezamos a vigilar {dominio}». Estado actual con el semáforo en texto, «Lo que arreglaría ya» (las prioridades del informe) y qué va a recibir: avisos cuando algo cambie y un informe por mes.
- **Informe mensual** (sección 11).
- **Horario:** los mails al cliente salen entre las **08:00 y las 20:00** de Montevideo. Lo confirmado fuera de ese horario queda `en_espera` y sale en la primera corrida desde las 08:00. Los avisos a RAON salen siempre.
- **Agrupar:** si en la misma corrida hay varias alertas confirmadas del mismo cliente, va **un solo mail** con todas.
- **Idempotencia:** cada envío tiene una `clave` única (sección 6). La base lo garantiza con un índice único: un aviso nunca sale dos veces, y uno que falló se reintenta en la próxima corrida. Si la función se corta en medio de un envío, el envío queda en `enviando`: pasados 10 minutos se reintenta con la misma clave. El canal de Resend manda la `clave` como `Idempotency-Key` (`idempotencyKey` en el SDK), así un reintento nunca duplica el mail. Después de 5 errores seguidos, el envío pasa a `fallido` y se avisa a RAON.
- Mail en texto plano + HTML simple con los mismos textos. Remitente `EMAIL_FROM` (`vigilancia@raon.uy`), `reply_to` = `EMAIL_RAON`.
- **`MODO_PRUEBA=true`:** todo va a `EMAIL_PRUEBA`, con el asunto `[PRUEBA → destinatarios originales]`.
- Variables con una sola pasada de reemplazo, fechas `dd/mm/aaaa`, «vos», sin alarmismo ni promesas de «100 % seguro».

## 11. Informe mensual (`lib/tareas/informe-mensual.ts`)
- Corre cada hora; entre los días **1 y 3** de cada mes, desde las 08:00 de Montevideo, manda el informe del **mes anterior** a los clientes que todavía no lo recibieron (clave `informe:<clienteId>:<AAAA-MM>`), de a 5 por corrida.
- Contenido, por cliente:
  1. Resumen en una línea: «En noviembre revisamos estudio.com.uy durante 30 días. Hubo 2 cambios para revisar y una mejora.» Se cuentan días, no revisiones. Cambios para revisar = alertas de empeoró y de cambio del mes (los parecidos no cuentan: tienen su bloque). Mejoras = mejoró y certificado renovado. Frases: 0 y 0 → «No hubo cambios.»; 0 y m → «No hubo cambios para revisar y hubo una mejora.» / «…y hubo 2 mejoras.»; c y 0 → «Hubo un cambio para revisar.» / «Hubo 3 cambios para revisar.» (sin nombrar las mejoras); c y m → «Hubo 2 cambios para revisar y una mejora.». Uno se escribe con letra («un», «una»); de 2 en adelante, con número.
  2. Por dominio: estado actual (semáforo en texto con los 7 controles), vencimiento del certificado, «Lo que arreglaría este mes» (prioridades del último informe).
  3. Lo que pasó en el mes: alertas enviadas, cambios, mejoras y certificado renovado. Después, el bloque «Dominios parecidos»: nuevos, los que ya existían (solo los de la línea base detectados en el mes del informe, o sea en el primer informe del dominio) y los que dejaron de aparecer.
  4. Enlace al informe público de cada dominio y el mismo cierre que las alertas.
- Un cliente que se dio de alta en el mes recibe el informe igual, con los días que se vigiló.
- Botón en el panel: «Mandar el informe de este mes ahora» (con vista previa).

## 12. Pantallas (solo RAON)
- `/` — Landing de 3 líneas: qué hace y botón **«Ver la demo»**. En producción, si no hay sesión, va a `/entrar`.
- `/panel` — Una fila por cliente: nombre, dominios con su estado general (ícono + texto), avisos para RAON sin resolver («2 pendientes» / «Nada pendiente»), última revisión, próximo informe. Arriba: cantidad de clientes, dominios vigilados, alertas de la semana.
- `/clientes/nuevo` — Nombre, contacto, mails de aviso (1 a 3), teléfono y consentimiento de WhatsApp, dominios (normalizados con el motor; si `normalizar` da error, se muestra su mensaje). Al guardar, el dominio queda para revisar en la próxima corrida y se ofrece «Revisar ahora».
- `/clientes/[id]` — Datos editables, dominios y, por dominio: la **línea de tiempo** de los últimos 30 días, el último informe (las 7 tarjetas del motor, en modo lectura), alertas, parecidos (con «Es nuestro» e «Ignorar»), envíos. Acciones: «Revisar ahora», «Pausar», «Reanudar», «Mandar el informe del mes», «Borrar cliente» (con confirmación escrita del nombre; borra todo lo del cliente).
- `/alertas` — Todas las alertas con filtros (tipo, destino, estado, cliente) y acción «Marcar como resuelta» para las de RAON.
- `/simular` (solo modo demo) — La demo carga en el **día 30 de 30** (la historia termina hoy). «Repetir el mes desde el día 1» la deja en el día 0, sin revisiones, alertas, parecidos ni envíos. **«Avanzar un día»** aplica el día siguiente del escenario, con las mismas fechas que la historia cargada, y muestra qué alertas y mails se generaron; en el día 30 queda deshabilitado con el texto «Terminó el mes de ejemplo». El escenario nunca se aplica encima de la historia. «Volver al inicio» restaura la demo como al cargarla.
- `/configuracion` — Remitente, mail de RAON, horario de envío, `DOMINIOS_POR_CORRIDA` (solo lectura) y estado de las tareas programadas (última corrida, dominios revisados, errores).
- `/entrar` (Fase 3) — Enlace mágico; solo entran los mails de la tabla `administradores`.

### Diseño
- Identidad RAON: azul tinta `#14213D`, azul de acción `#2347C5`, plateado `#C9CED6`, fondo `#F7F8FA`. Verde, ámbar, rojo ladrillo y gris **solo** para estados, con los mismos nombres e íconos que el chequeo.
- Fuentes del sistema (sin `next/font/google`), números tabulares.
- Elemento distintivo: la **línea de tiempo** de cada dominio, una fila de 30 cuadraditos (uno por día, en el color del estado general) con marcas donde hubo alertas. Lo demás, sobrio.
- Nada de grillas de tarjetas iguales con la misma sombra, gradientes decorativos ni etiquetas en MAYÚSCULAS. Botones con verbos concretos.
- Responsive (390 px y 1440 px) y accesible: el estado nunca solo con color.

## 13. Modos de funcionamiento
- **Demo** (`NEXT_PUBLIC_DEMO_MODE=true`, sin Supabase): datos en `localStorage` (dentro de try/catch, clave `raon-vigilancia:v1`, validados con Zod; si no validan, se empieza de cero). Carga 3 clientes y 5 dominios inventados (`.example`) con **30 días de historia generados relativos a hoy** a partir de `test-data/escenarios/`. No consulta la red ni manda nada. Banner fijo «Demo con datos inventados».
- **Producción** (Fase 3): Supabase + Resend + funciones programadas de Netlify.
- `lib/almacen/` con una interfaz única para los dos modos.

### Variables de entorno (todas en `.env.example` con valores falsos)
`NEXT_PUBLIC_DEMO_MODE`, `URL_APP` (URL canónica para los enlaces de acceso), `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (solo servidor), `RESEND_API_KEY`, `EMAIL_FROM` (`vigilancia@raon.uy`), `EMAIL_RAON` (`contacto@raon.uy`), `MODO_PRUEBA`, `EMAIL_PRUEBA`, `CHEQUEO_URL_PUBLICA` (`https://raon-chequeo-dominio.vercel.app`), `DOMINIOS_POR_CORRIDA` (4), `NEXT_PUBLIC_WHATSAPP` (botón de contacto en los mails), y para el canal del roadmap `WHATSAPP_ENABLED`, `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_ID`, `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_APP_SECRET`.

## 14. Supabase (Fase 3)
- **Requisito antes de empezar:** el plan gratis permite 2 proyectos activos. Pausá el proyecto de Supabase de cobranza o el de conciliación (sus demos no lo usan) y creá el proyecto `raon-seguridad` en la organización RAON. Los productos 4 a 6 van a usar este mismo proyecto.
- Tablas: `administradores` (email), `clientes`, `dominios`, `revisiones`, `alertas`, `parecidos`, `envios`, `corridas` (tarea, inicio, fin, dominios, errores).
- Índice único en `envios(clave)` y en `dominios(dominio)` (un dominio no puede estar en dos clientes).
- **RLS en todas las tablas:** solo usuarios cuyo mail está en `administradores` leen y escriben (función `es_admin()`). La `service_role` se usa **solo** en las funciones programadas y en las acciones del servidor, nunca en el navegador.
- **Retención:** revisiones completas de los últimos 90 días; las más viejas se reducen a una por mes con solo `general` y los códigos de cada control. Lo hace la tarea de revisión una vez por día.
- Borrar un cliente borra en cascada sus dominios, revisiones, alertas, parecidos y envíos.
- Migraciones en `supabase/migrations/`. Tests de RLS con pgTAP si el entorno lo permite; si no, guía de prueba manual en el README.
- **Aplicación de migraciones:** las aplica RAON con el conector de Supabase después de revisarlas, no con `supabase db push` ni desde Codex. `20261202000100_vigilancia.sql` ya está aplicada en `raon-seguridad` (ref `lxijenjpyufersukuzta`, 02/12/2026). Las migraciones nuevas van sin `begin;`/`commit;`: la aplicación ya las corre en una transacción.

## 15. Tareas programadas en Netlify (Fase 3)
- `netlify/functions/revisar.mts` (`@hourly`), `parecidos.mts` (`@hourly`) e `informe-mensual.mts` (`@hourly`). Cada una solo llama a su función de `lib/tareas/`, que recibe el almacén, la red, el canal de envío y el reloj como parámetros (así se prueba con fakes).
- Cada corrida se registra en `corridas`. Si una corrida tira un error inesperado, se registra y la próxima sigue; no se reintenta en loop.
- «Revisar ahora» del panel ejecuta la misma `revisar` para un solo dominio, desde una acción del servidor.
- La hora de Montevideo se calcula siempre en `America/Montevideo`, nunca con la hora del servidor.

## 16. WhatsApp (roadmap, fuera de la Fase 4)
- Solo si `WHATSAPP_ENABLED=true` y el cliente dio consentimiento. WhatsApp Cloud API de Meta con **plantillas aprobadas** (categoría Utilidad): `vigilancia_alerta` (dominio, qué pasó, enlace) y `vigilancia_informe` (mes, resumen, enlace).
- Cuando se implemente el canal, documentar en el README los textos de las plantillas para registrarlas en Meta.
- Webhook con verificación (`hub.verify_token`) y **firma `X-Hub-Signature-256`** validada en tiempo constante. `BAJA` o `STOP` → quita el consentimiento y confirma.
- Mismas reglas de horario, agrupado, idempotencia y `MODO_PRUEBA` que el mail.

## 17. Seguridad y cumplimiento
- Validación con Zod de todo lo que llega al servidor. Secretos solo en variables del servidor; `service_role` nunca en el cliente.
- CSP con nonce como en el chequeo (`proxy.ts`), `frame-ancestors 'none'`, `nosniff`, `Referrer-Policy: no-referrer`, HSTS y sin `X-Powered-By`.
- Todas las rutas del panel exigen sesión de un administrador (salvo en modo demo). `noindex` en todo el sitio.
- La vigilancia hace **solo** lo que hace el chequeo (consultas pasivas) más consultas DNS de los dominios parecidos. Nunca se conecta a un dominio parecido.
- **Datos personales mínimos:** nombre del contacto, mails y teléfono. Sin logs con datos de clientes (loguear ids). README, sección «Uso responsable»: autorización escrita del cliente para vigilar su dominio, finalidad de los datos según la Ley 18.331 de Uruguay (como marco que el diseño tiene en cuenta, sin afirmar certificaciones), borrado completo al dar de baja.
- `SECURITY.md`. CI con gitleaks y CodeQL; Dependabot semanal.

## 18. Datos de prueba
En `test-data/`, todo inventado y con dominios `.example`. Fecha de referencia: **el escenario arranca el domingo 01/11/2026** y dura 30 días.
- `clientes.json`: 3 clientes (un estudio contable con 2 dominios, una inmobiliaria con 1, una clínica con 2).
- `escenarios/noviembre.json`: por cada dominio y cada día, los **datos crudos** del motor (o una referencia a un archivo de `test-data/dominios/` con cambios puntuales). Casos que tiene que cubrir:
  1. Día 1: primera revisión de todos → solo bienvenidas.
  2. Un DMARC que pasa de `reject` a `none` el día 5 y sigue así en la segunda revisión → alerta confirmada al cliente.
  3. Una web que el día 8 responde sin HTTPS (`https.ausente`) y en la segunda revisión vuelve a estar bien → pendiente **descartada**, sin mail. (Un timeout no sirve para este caso: `sin_datos` no es un cambio).
  4. Un DMARC que da timeout el día 10 y el día 11 aparece borrado → alerta «bien → riesgo» (regla 2 de la sección 8).
  5. Un certificado que baja de 21 a 20 días → alerta `revisar`; a 7 días → alerta `riesgo`; el día 25 se renueva y vuelve a `bien` → `mejoro` registrada (va al informe). Otro certificado que está `bien` y se renueva sin cambiar de estado → `renovado` registrado.
  6. Un SPF que cambia de texto sin cambiar de estado → aviso solo a RAON.
  7. Un DKIM que aparece (antes no encontrado) → `mejoro` registrado, sin mail.
  8. Un dominio parecido con MX que aparece el día 12 → alerta al cliente; uno solo registrado el día 15 → aviso a RAON; uno marcado como `propio` → nada.
  9. Una alerta confirmada a las 22:00 → `en_espera` hasta las 08:00.
  10. Dos alertas del mismo cliente en la misma corrida → un solo mail.
- `esperado/noviembre.json`: por día, las alertas creadas, confirmadas y descartadas y los mails que salen. `esperado/informe-2026-11-<cliente>.txt`: el texto del informe mensual de cada cliente. **Escritos a mano según la intención de cada caso, no generados con el código.**
- Tests extra: `generarVariantes` (máximo 300, sin el original, sin etiquetas inválidas, determinístico, cubre cada técnica con `raon.uy` y `estudio-perez.com.uy`); horario 07:59 / 08:00 / 20:00 / 20:01; idempotencia (correr la misma corrida dos veces no repite mails); corrida que llega a 25 s y deja dominios para la próxima.

## 19. Calidad
- Tests de `decidir` (todos los casos de la sección 18, con un test por regla de la sección 8), de `fusionarReferencia`, de `generarVariantes`, de plantillas (una sola pasada, fechas es-UY, agrupado), de las tareas con almacén, red, envío y reloj falsos, y de `lib/fechas`.
- **Los tests nunca usan internet.**
- GitHub Actions: `npm ci`, lint, typecheck, test y build en cada push y PR.

## 20. README (portfolio)
En español:
1. Título + una línea: «Vigilamos tu dominio todos los días y te avisamos solo cuando algo cambia.»
2. Badge de CI, el GIF `docs/demo.gif` (lo genera RAON; si todavía no está, dejá la referencia igual) y el enlace a la demo: https://raon-vigilancia.vercel.app.
3. **El problema** (3 viñetas) y **qué hace** (6 viñetas).
4. **Cómo funciona:** diagrama Mermaid de la corrida diaria (tarea → motor → decidir → confirmar → avisar) y otro de la confirmación en dos pasos.
5. **Decisiones técnicas:** motor compartido con el chequeo, decisión pura y testeada, referencia por control, confirmación en dos pasos, idempotencia en la base, horario de envío, corridas cortas para el límite de 30 s.
6. **Seguridad y uso responsable** (sección 17).
7. **Correr localmente**, **simular un mes** con la consola y **sincronizar el motor**.
8. Roadmap (sección 22).
9. Autor: **RAON** — Juan Martín Rampa Lanese (JuanMa) · [contacto@raon.uy](mailto:contacto@raon.uy) · [WhatsApp](https://wa.me/59891203644) · [LinkedIn](https://www.linkedin.com/in/juanmartinrampa). Mencionar también el chequeo de dominio (https://raon-chequeo-dominio.vercel.app), que es el motor que usa la vigilancia.
10. Licencia: «© 2026 RAON. Todos los derechos reservados. El código se publica para mostrar el trabajo; para usarlo en tu negocio, contactanos.» (sin archivo de licencia open source).

---

## 21. Fases

### Fase 1 — Motor de vigilancia, parecidos, mails y consola
- [x] Proyecto Next.js + TypeScript strict + Tailwind + shadcn/ui + Vitest + ESLint + Prettier
- [x] `.gitignore`, `.env.example` (todas las variables con valores falsos), `SECURITY.md`, README inicial
- [x] CI (lint, typecheck, test, build), gitleaks, CodeQL y Dependabot
- [x] `npm run sync:chequeo` y `lib/chequeo/` sincronizado con su `ORIGEN.md` (sección 5)
- [x] `lib/fechas`: hoy y hora en Montevideo, mes anterior, horario de envío
- [x] `lib/vigilancia`: `fusionarReferencia` y `decidir` con las reglas 1 a 9 (sección 8)
- [x] `lib/parecidos`: `generarVariantes` y `evaluarParecidos` con DNS inyectable (sección 9)
- [x] `lib/correos`: alerta, aviso a RAON, bienvenida e informe mensual, con agrupado (secciones 10 y 11)
- [x] `lib/tareas`: `revisar`, `parecidos` e `informeMensual` con almacén, red, envío y reloj inyectables; almacén en memoria para la consola y los tests
- [x] `test-data/` con el escenario de noviembre y los esperados escritos a mano
- [x] Tests de la sección 18
- [x] CLI `npm run simular -- --escenario test-data/escenarios/noviembre.json` (imprime día por día alertas y mails) y `npm run parecidos -- empresa.com.uy [--sin-red]`

#### Correcciones de la revisión (2026-12-02)
- [x] Envíos atascados en `enviando` (la función se cortó a mitad del envío): pasados 10 minutos se reintentan con la misma clave; después de 5 errores seguidos pasan a `fallido` (estado nuevo de `Envio`) con aviso a RAON (sección 10). Tests con reloj falso
- [x] Ids de alerta con `crypto.randomUUID()`, no con la cantidad de alertas (si se borra un cliente, el contador puede repetir un id y con él la clave del envío)
- [x] Informe mensual (sección 11): contar **días** revisados, no revisiones (las segundas revisiones no suman; hoy dice «31 veces» en noviembre); resumen en una frase natural (ver la segunda vuelta); los dominios parecidos en su propio bloque, en este orden: nuevos, los que ya existían y los que dejaron de aparecer. Actualizar a mano los tres `esperado/informe-2026-11-*.txt`
- [x] Parecidos (sección 9): si la etiqueta tiene 4 letras o menos, no generar `omision` (salen nombres de 3 letras como `ron.com` o `ran.uy`, que ya existen y no tienen relación). Test con `raon.uy`

#### Correcciones de la revisión (2026-12-02, segunda vuelta)
- [x] Informe mensual (sección 11, puntos 1 y 3): la frase del resumen sigue la tabla de la sección 11. Hoy dice «Hubo 3 cambios y no hizo falta arreglar nada» con el DMARC en ⚠ Revisar, y cuenta el parecido nuevo como cambio. «Ya existían» solo en el primer informe del dominio (hoy se repetiría todos los meses). Esperados de noviembre: estudio.example «Hubo 2 cambios para revisar.», nomina.example «Hubo un cambio para revisar.», inmuebles.example «No hubo cambios para revisar y hubo una mejora.», clinica.example «Hubo un cambio para revisar y una mejora.», turnos.example «Hubo 2 cambios para revisar y una mejora.». Actualizar a mano los tres `esperado/informe-2026-11-*.txt`. Tests: la frase con los cuatro casos de la tabla (con uno y con varios) y un informe de diciembre que no repite los parecidos que ya existían

### Fase 2 — Panel y demo (sin backend)
- [x] Landing con «Ver la demo»
- [x] `/panel`, `/clientes/nuevo`, `/clientes/[id]` con línea de tiempo, último informe, alertas, parecidos y envíos
- [x] `/alertas` con filtros
- [x] `/simular` con «Avanzar un día» y vista de los mails que saldrían
- [x] `/configuracion` (en demo, solo lectura)
- [x] Almacén local en `localStorage` y demo con 30 días de historia relativos a hoy (sección 13)
- [x] Diseño de la sección 12, revisado a 390 px y 1440 px
- [x] CSP con nonce, `noindex` y encabezados de seguridad
- [x] Tests de la lógica nueva (almacén local con `localStorage` falso, línea de tiempo, filtros, simulación)
- [x] Instrucciones de deploy de la demo en Vercel en el README

#### Correcciones de la revisión de la Fase 2 (2026-12-02)
- [x] Simulación (sección 12): hoy «Avanzar un día» vuelve a aplicar el escenario desde el día 1 encima de los 30 días ya cargados. El primer clic inventa mejoras y cambios en todos los dominios (DMARC, SPF, certificados) y el informe de diciembre los cuenta («No hubo cambios para revisar y hubo 2 mejoras» en nomina.example). Implementar lo que dice ahora la sección 12: carga en el día 30, «Repetir el mes desde el día 1» al día 0, avance con las mismas fechas de la historia y botón deshabilitado en el día 30. Test: después de «Repetir el mes desde el día 1» y 30 avances, la demo queda igual que al cargarla (estado de cada dominio, línea de tiempo y cantidad de alertas y envíos por tipo)
- [x] Panel (sección 12): la columna «Alertas abiertas» cuenta solo los avisos a RAON sin resolver, y al lado de clinica.example en Riesgo dice «Sin alertas». Pasa a «Avisos para RAON», con «2 pendientes» o «Nada pendiente»
- [x] Limpieza: sacar de `app/layout.tsx` las metaetiquetas `page-type` y `site-kind` y el `data-type="software"` (el SPEC no las pide); mover el `import type { DatosAlmacen }` al principio de `lib/correos/index.ts`; agregar `app/icon.svg` con el escudo de RAON (hoy `/favicon.ico` da 404 en la consola)

### Fase 3 — Supabase, mails reales y tareas programadas
- [x] Migraciones con todas las tablas, índices únicos, RLS y `es_admin()` (sección 14)
- [x] Login por enlace mágico solo para administradores
- [x] `almacenSupabase`; la app elige local o Supabase según las variables
- [x] Canal email con Resend (con `Idempotency-Key` = clave del envío), horario de envío y `MODO_PRUEBA`
- [x] Funciones programadas de Netlify y registro de corridas (sección 15)
- [x] «Revisar ahora» y «Mandar el informe del mes» desde el panel
- [x] Retención de revisiones (sección 14)
- [x] Test de idempotencia de envíos
- [x] Tests de RLS (pgTAP) o guía de prueba manual en el README
- [x] Instrucciones de deploy en Netlify en el README (variables, Supabase, Resend)

### Fase 4 — Pulido de portfolio (sin WhatsApp)
- [x] README final completo (sección 20) con los diagramas Mermaid, el enlace a la demo, la sección de producción en Netlify (incluido `SECRETS_SCAN_OMIT_KEYS` y el SMTP de Resend en Supabase Auth, que ya hacen falta) y el autor con contactos
- [x] Mails en HTML con `<html lang="es">` y `<meta charset="utf-8">`: Gmail hoy muestra «Parece que este mensaje está en inglés» en la bienvenida real de raon.uy (03/12/2026)

## 22. Fuera de alcance (roadmap)
- Contraseñas filtradas del dominio (Have I Been Pwned exige verificar la propiedad del dominio y una clave paga).
- Vencimiento del dominio (RDAP; los `.uy` no siempre responden).
- Listas negras de correo.
- Panel para el cliente con su propio acceso.
- Productos 4 a 6 (baja de empleados, verificación de backups, vigilancia de cuentas) como módulos de esta app.
- Cobro automático del abono.
- Canal WhatsApp (sección 16): plantillas aprobadas por Meta, webhook con firma y baja por `BAJA`/`STOP`. Se hace cuando un cliente con abono lo pida.

## 23. Registro de avances
<!-- Codex: agregá una entrada por fase. Formato:
### Fase N — AAAA-MM-DD
- Hecho: ...
- Decisiones: ...
- Probar a mano: ...
-->

### Fase 1 — 2026-12-02

- **Hecho.** Preparé Next.js, TypeScript estricto, Tailwind, shadcn/ui y los flujos de CI, Gitleaks, CodeQL y Dependabot. Sincronicé el motor desde `e10a0cc8968b2396267c1f3d7dd6206a30dc509e`. Implementé decisiones de vigilancia, verificación de parecidos por DNS, correos en texto y HTML, tareas inyectables, almacén en memoria y los dos comandos de consola. Escribí a mano los esperados de cada día y de los tres informes. Pasaron lint, typecheck, los 27 tests sin internet, build y format:check.
- **Decisiones.** El primer intento de sincronización falló porque el repo todavía no tenía `package.json`. Agregué el script y volví a correrlo. Registra el commit de Git y puede leer la referencia local si el entorno impide usar `git -C`. La simulación acepta dominios reservados `.example` para alimentar el motor con datos crudos sin resolverlos. Si la web sigue existiendo y falla HTTPS, se conserva la referencia de los controles que dependen de HTTPS hasta volver a medirlos. Los envíos agrupados se reintentan con la clave original. Gitleaks usa el contenedor oficial fijado por digest para que el flujo no dependa de una licencia de la acción.
- **Probar a mano.** Corré `npm run simular -- --escenario test-data/escenarios/noviembre.json`. Mirá el único mail agrupado del día 5, la alerta de HTTPS descartada del día 8 y la alerta del día 11 que sale a las 08:00 del día 12. Al final tienen que aparecer los tres informes. Corré `npm run parecidos -- empresa.com.uy --sin-red` y verificá que el listado se pueda imprimir sin DNS. Los flujos de GitHub se validan al publicar la rama en un repo remoto.

### Fase 1 — Correcciones de la revisión — 2026-12-02

- **Hecho.** Agregué la recuperación de envíos atascados a los 10 minutos y el estado `fallido` con aviso a RAON tras 5 errores. Las alertas de revisión y de parecidos usan UUID. El informe cuenta fechas distintas de Montevideo y muestra un resumen en lenguaje natural y un bloque de parecidos ordenado por nuevos, existentes y caídos. Actualicé a mano los tres textos esperados. Las etiquetas de hasta cuatro caracteres quedan sin variantes por omisión.
- **Decisiones.** Un corte deja el intento en `enviando` porque el resultado del proveedor es incierto. Solo un error confirmado del canal cuenta hacia el límite de cinco. Cada reintento conserva la clave original, y una respuesta tardía solo se aplica a su propia reserva. Los parecidos nuevos se cuentan en el mes en que se detectaron. El test de la etiqueta corta usa `raon.example` para seguir la regla de datos inventados.
- **Probar a mano.** Corré `npm run simular -- --escenario test-data/escenarios/noviembre.json` y verificá que los cinco dominios muestren 30 días y que el informe del estudio liste los parecidos en el orden indicado. Corré `npm run parecidos -- raon.uy --sin-red` y revisá que no se liste la técnica `omision`. Para reproducir el corte, el reintento y el aviso a RAON con el reloj falso, corré `npm test -- tests/tareas.test.ts`.

### Fase 1 — Segunda vuelta de la revisión — 2026-12-02

- **Hecho.** Ajusté las cuatro frases del resumen, sus singulares y plurales, y el recuento de cambios y mejoras. Actualicé a mano los tres informes esperados de noviembre y probé también el informe de diciembre.
- **Decisiones.** El bloque «Ya existían» se incluye para cada dominio en el mes en que se detectó su línea base, independientemente de cuándo el cliente recibió un informe por otro dominio.
- **Probar a mano.** Corré `npm run simular -- --escenario test-data/escenarios/noviembre.json`. En el informe del estudio, estudio.example tiene dos cambios para revisar y nomina.example tiene uno. Los parecidos se leen en su bloque.

### Fase 2 — 2026-12-02

- **Hecho.** Implementé la portada y las seis pantallas de la demo. El detalle de cliente muestra 30 cuadrados por dominio, marcas de alertas, el informe de siete controles, los parecidos y los envíos. Revisé las siete rutas en Chrome a 1440 y 390 px y confirmé que la línea de tiempo queda en una sola fila. Probé el alta, la revisión, la pausa, la vista previa y el envío simulado del informe, el avance con recarga, la resolución de alertas y el reinicio. Las siete rutas pasan la comprobación de CSP por pedido, `noindex` y encabezados. Pasaron lint, typecheck, 51 tests sin internet, build y format:check.
- **Decisiones.** Reutilicé el escenario y el motor de la consola para generar el historial y los avances relativos a Montevideo. Las revisiones y los envíos de la demo usan datos inventados. El formulario solo usa una acción del propio sitio para validar y normalizar el dominio con el motor. El estado se valida con Zod antes de reutilizarlo desde `localStorage` y sigue en memoria si el navegador lo bloquea. El nombre escrito debe coincidir exactamente para la baja. Las instrucciones de Vercel están en el README.
- **Probar a mano.** Entrá por «Ver la demo» y abrí Estudio Litoral en ambas anchuras. Contá los 30 cuadrados y abrí «Último informe» para ver los siete controles. Agregá un cliente con un dominio `.example`, hacé una revisión, previsualizá el informe y confirmá el envío simulado. En «Simular», avanzá y recargá para comprobar la persistencia. En «Alertas», filtrá por RAON y marcá un aviso como resuelto. «Volver al inicio» restaura los datos de ejemplo.

### Fase 2 — Correcciones de la revisión — 2026-12-02

- **Hecho.** La simulación carga en el día 30 y permite repetir el escenario desde el día 0 con las mismas fechas. El panel muestra solo los avisos para RAON sin resolver. Limpié los metadatos y el import indicados y agregué el escudo como icono. Revisé `/panel` y `/simular` en Chrome a 1440 y 390 px, con la consola sin errores. Pasaron lint, typecheck, 54 tests sin internet, build y format:check.
- **Decisiones.** Guardé los pasos de la misma corrida que genera la historia. Repetir el mes vacía el historial simulado y conserva los datos de clientes y las pausas. La versión del escenario en `localStorage` invalida las partidas guardadas con el replay anterior para que se recargue el historial corregido.
- **Probar a mano.** Entrá a `/simular` y verificá que en el día 30 el botón diga «Terminó el mes de ejemplo» y esté deshabilitado. Elegí «Repetir el mes desde el día 1», avanzá y comprobá que el primer día muestre las cinco bienvenidas. «Volver al inicio» restaura el historial completo. En `/panel`, Estudio Litoral muestra «2 pendientes» y Clínica Trébol muestra «Nada pendiente» bajo «Avisos para RAON» mientras clinica.example sigue en Riesgo.

### Fase 3 — 2026-12-02

- **Hecho.** Escribí la migración con tablas, RLS, índices únicos y cascadas. Integré el acceso por enlace mágico, el almacén de Supabase, Resend y las tres funciones programadas de Netlify. El panel permite revisar un dominio y confirmar el envío del informe del mes después de ver la vista previa. Agregué retención diaria, registro de corridas y la guía de despliegue. Verifiqué la migración en PostgreSQL local y usé dobles de Auth, envío y reloj en las pruebas. El proyecto remoto queda pendiente de tu revisión y aplicación manual de SQL.
- **Decisiones.** El panel lee con el token de sesión y RLS. Las acciones y las funciones usan la clave de servicio en el servidor. La lista de administradores se administra con un rol propietario. El almacén guarda cambios atómicos con control de versión, y Resend usa la clave del envío en cada intento. Cuando vence la vigencia de esa clave, el envío queda fallido para revisión de RAON. La corrida corta la red antes de la persistencia y deja margen para guardar el avance y el cierre. Un informe manual fuera de horario queda en la cola con la misma clave que usaría el informe programado.
- **Probar a mano.** Revisá y aplicá la migración en raon-seguridad. Configurá Auth, el remitente verificado de Resend y las variables de Netlify según el README. Probá un enlace autorizado y un correo fuera de la lista. Con MODO_PRUEBA=true, revisá un dominio propio autorizado, confirmá un informe desde su vista previa y verificá el destinatario de prueba, el horario, la clave única y la última corrida en Configuración.

### Fase 4 — 2026-12-03

- **Hecho.** Completé el README de portfolio con el badge del workflow CI, el enlace a la demo, la referencia a `docs/demo.gif`, dos diagramas Mermaid, las decisiones técnicas y los contactos de RAON. Documenté las exclusiones de variables públicas de Netlify y el SMTP de Resend para Supabase Auth. El generador común de mails ahora produce un documento HTML con `lang="es"` y `charset="utf-8"`. Un test verifica las cinco plantillas.
- **Decisiones.** El badge apunta al workflow de `main` y la referencia al GIF queda preparada para cuando agregues el archivo. La declaración de idioma y codificación se aplica al generar correos nuevos. Los cuerpos ya guardados en la cola conservan el contenido asociado a su clave de idempotencia. El canal de WhatsApp sigue en el roadmap.
- **Probar a mano.** Revisá en GitHub que se rendericen ambos diagramas y que aparezca el GIF después de subirlo. Con `MODO_PRUEBA=true`, generá una bienvenida nueva para el buzón de prueba. En Gmail, verificá el idioma y los acentos, y usá «Mostrar original» para comprobar las declaraciones en la parte HTML.
