import { decidir } from "@/lib/vigilancia/decidir";
import type { Informe } from "@/lib/chequeo/modelo";
import { despachar, encolar, encolarAlertas } from "@/lib/tareas/envios";
import type { almacenLocal } from "@/lib/almacen/local";
import type { Cliente } from "@/lib/modelo";
import { hoy, sumarDias } from "@/lib/fechas";
import { CONFIG_DEMO, type DemoEstado } from "./modelo";
import { ultimaRevision } from "./vistas";
import {
  correoInforme,
  resumirDominio,
  type ConfigCorreo,
} from "@/lib/correos";

function incorporar<T extends { id: string }>(anteriores: T[], cambios: T[]) {
  const porId = new Map(anteriores.map((valor) => [valor.id, valor]));
  for (const cambio of cambios) porId.set(cambio.id, cambio);
  return [...porId.values()];
}

export function repetirMesDemo(estado: DemoEstado) {
  const primero = estado.avances[0];
  if (!primero) return;
  estado.fecha = sumarDias(primero.fecha, -1);
  estado.paso = 0;
  estado.resueltas = [];
  estado.corridas = {};
  const datos = estado.datos;
  datos.dominios = datos.dominios.map((dominio) => ({
    ...dominio,
    ultimaRevisionEl: undefined,
    referencia: undefined,
    confirmarPendiente: false,
    parecidosRevisadosEl: undefined,
  }));
  datos.revisiones = [];
  datos.alertas = [];
  datos.parecidos = [];
  datos.envios = [];
  datos.intentosRevision = {};
  datos.progresoParecidos = {};
}

export function avanzarDemo(estado: DemoEstado) {
  const avance = estado.avances[estado.paso];
  if (!avance) return false;
  const datos = estado.datos;
  const activos = new Set(
    datos.dominios.filter(({ activo }) => activo).map(({ id }) => id),
  );
  const actualizados = new Map(avance.cambios.dominios.map((d) => [d.id, d]));
  datos.dominios = datos.dominios.map((dominio) => {
    const cambio = actualizados.get(dominio.id);
    return cambio && dominio.activo
      ? { ...cambio, selectorDkim: dominio.selectorDkim }
      : dominio;
  });
  datos.revisiones = incorporar(
    datos.revisiones,
    avance.cambios.revisiones.filter(({ dominioId }) => activos.has(dominioId)),
  );
  datos.alertas = incorporar(
    datos.alertas,
    avance.cambios.alertas.filter(({ dominioId }) => activos.has(dominioId)),
  );
  datos.parecidos = incorporar(
    datos.parecidos,
    avance.cambios.parecidos
      .filter(({ dominioId }) => activos.has(dominioId))
      .map((parecido) => {
        const estado = datos.parecidos.find(
          ({ id }) => id === parecido.id,
        )?.estado;
        return estado === "propio" || estado === "ignorado"
          ? { ...parecido, estado }
          : parecido;
      }),
  );
  const clientes = new Map(
    datos.clientes.map((cliente) => [cliente.id, cliente]),
  );
  const alertas = new Set(
    datos.alertas
      .filter(({ dominioId }) => activos.has(dominioId))
      .map(({ id }) => id),
  );
  const envios = avance.cambios.envios.flatMap((envio) => {
    const cliente = clientes.get(envio.clienteId ?? "");
    if (!cliente || !envio.alertas.every((id) => alertas.has(id))) return [];
    const copia = envio.paraCliente
      ? {
          ...envio,
          para: cliente.emailsAviso,
          correo: { ...envio.correo, para: cliente.emailsAviso },
        }
      : envio;
    return [copia];
  });
  datos.envios = incorporar(datos.envios, envios);
  Object.assign(estado.corridas, avance.corridas);
  estado.fecha = avance.fecha;
  estado.paso++;
  return true;
}

export function borrarCliente(
  estado: DemoEstado,
  id: string,
  confirmacion: string,
) {
  const datos = estado.datos;
  const cliente = datos.clientes.find((cliente) => cliente.id === id);
  if (!cliente || cliente.nombre !== confirmacion) return false;
  const dominios = new Set(
    datos.dominios
      .filter(({ clienteId }) => clienteId === id)
      .map(({ id }) => id),
  );
  datos.clientes = datos.clientes.filter((cliente) => cliente.id !== id);
  datos.dominios = datos.dominios.filter(({ clienteId }) => clienteId !== id);
  datos.revisiones = datos.revisiones.filter(
    ({ dominioId }) => !dominios.has(dominioId),
  );
  datos.parecidos = datos.parecidos.filter(
    ({ dominioId }) => !dominios.has(dominioId),
  );
  datos.alertas = datos.alertas.filter(
    ({ dominioId }) => !dominios.has(dominioId),
  );
  datos.envios = datos.envios.filter(({ clienteId }) => clienteId !== id);
  for (const paso of estado.avances) {
    const { cambios } = paso;
    cambios.dominios = cambios.dominios.filter(
      ({ clienteId }) => clienteId !== id,
    );
    cambios.revisiones = cambios.revisiones.filter(
      ({ dominioId }) => !dominios.has(dominioId),
    );
    cambios.parecidos = cambios.parecidos.filter(
      ({ dominioId }) => !dominios.has(dominioId),
    );
    cambios.alertas = cambios.alertas.filter(
      ({ dominioId }) => !dominios.has(dominioId),
    );
    const enviosBorrados = new Set(
      cambios.envios
        .filter(({ clienteId }) => clienteId === id)
        .map(({ clave }) => clave),
    );
    cambios.envios = cambios.envios.filter(({ clienteId }) => clienteId !== id);
    paso.nuevosCorreos = paso.nuevosCorreos.filter(
      (clave) => !enviosBorrados.has(clave),
    );
  }
  estado.resueltas = estado.resueltas.filter((id) =>
    datos.alertas.some((alerta) => alerta.id === id),
  );
  for (const dominioId of dominios) {
    delete datos.intentosRevision[dominioId];
    delete datos.progresoParecidos[dominioId];
  }
  return true;
}

function serviciosDemo(almacen: ReturnType<typeof almacenLocal>, ahora: Date) {
  return {
    almacen,
    reloj: { ahora: () => ahora, esperar: () => () => {} },
    canal: {
      async enviar(_: unknown, clave: string) {
        return clave;
      },
    },
    correo: CONFIG_DEMO,
  };
}

export async function revisarDemo(
  almacen: ReturnType<typeof almacenLocal>,
  dominioId: string,
  muestra: Informe,
) {
  const ahora = new Date(almacen.leerDemo().fecha + "T15:00:00Z");
  const fecha = ahora.toISOString();
  const creado = await almacen.actualizar((datos) => {
    const dominio = datos.dominios.find(
      (dominio) => dominio.id === dominioId && dominio.activo,
    );
    if (!dominio) return false;
    const id = crypto.randomUUID();
    const anterior = ultimaRevision(datos.revisiones, dominioId)?.informe;
    const base =
      anterior ??
      (JSON.parse(
        JSON.stringify(muestra).replaceAll(
          muestra.dominio,
          () => dominio.dominio,
        ),
      ) as Informe);
    const actual = { ...base, fecha };
    const pendientes = datos.alertas.filter(
      (alerta) =>
        alerta.dominioId === dominioId && alerta.estado === "pendiente",
    );
    const decision = decidir({
      dominio,
      referencia: dominio.referencia ?? null,
      actual,
      pendientes,
      ahora: fecha,
    });
    datos.revisiones.push({
      id,
      dominioId,
      fecha,
      general: actual.general,
      informe: actual,
    });
    for (const alerta of decision.alertasNuevas)
      datos.alertas.push({
        ...alerta,
        id: crypto.randomUUID(),
        dominioId,
        revisionId: id,
      });
    for (const alerta of pendientes) {
      if (decision.confirmar.includes(alerta.id)) {
        alerta.estado = "confirmada";
        alerta.revisionId = id;
      } else if (decision.descartar.includes(alerta.id))
        alerta.estado = "descartada";
    }
    dominio.referencia = decision.nuevaReferencia;
    dominio.confirmarPendiente = decision.confirmarPendiente;
    dominio.ultimaRevisionEl = fecha;
    return true;
  });
  if (!creado) return;
  almacen.actualizarDemo((demo) => {
    demo.corridas.revisar = { fecha, dominios: 1, errores: 0 };
  });
  const servicios = serviciosDemo(almacen, ahora);
  await encolarAlertas(servicios);
  await despachar(servicios, new AbortController().signal);
}

export async function seguirEscenario(
  almacen: ReturnType<typeof almacenLocal>,
  muestra?: Informe,
) {
  const previo = almacen.leerDemo();
  if (!almacen.actualizarDemo(avanzarDemo) || !muestra) return;
  const { datos, fecha } = almacen.leerDemo();
  const originales = new Set(
    previo.avances.flatMap((avance) =>
      avance.cambios.dominios.map(({ id }) => id),
    ),
  );
  const faltan = datos.dominios.filter(
    (dominio) =>
      dominio.activo &&
      !originales.has(dominio.id) &&
      (!dominio.ultimaRevisionEl || hoy(dominio.ultimaRevisionEl) !== fecha),
  );
  for (const { id } of faltan.slice(0, CONFIG_DEMO.dominiosPorCorrida))
    await revisarDemo(almacen, id, muestra);
}

export function vistaInforme(
  estado: DemoEstado,
  cliente: Cliente,
  configuracion: ConfigCorreo = CONFIG_DEMO,
) {
  const mes = estado.fecha.slice(0, 7);
  const resumenes = estado.datos.dominios
    .filter(({ clienteId }) => clienteId === cliente.id)
    .map((dominio) => resumirDominio(estado.datos, dominio, mes));
  return {
    clave: `informe:${cliente.id}:${mes}`,
    correo: correoInforme(cliente, mes, resumenes, configuracion),
  };
}

export async function mandarInformeDemo(
  almacen: ReturnType<typeof almacenLocal>,
  clienteId: string,
) {
  const estado = almacen.leerDemo();
  const cliente = estado.datos.clientes.find(({ id }) => id === clienteId);
  if (!cliente) return;
  const { clave, correo } = vistaInforme(estado, cliente);
  const ahora = new Date(estado.fecha + "T15:00:00Z");
  await almacen.actualizar((datos) =>
    encolar(datos, {
      clave,
      cliente,
      correo,
      ahora: ahora.toISOString(),
      paraCliente: true,
      tipo: "informe_mensual",
    }),
  );
  await despachar(serviciosDemo(almacen, ahora), new AbortController().signal, [
    clave,
  ]);
  almacen.actualizarDemo((demo) => {
    demo.corridas.informe = {
      fecha: ahora.toISOString(),
      dominios: demo.datos.dominios.filter(
        ({ clienteId: id }) => id === clienteId,
      ).length,
      errores: 0,
    };
  });
}
