import { beforeAll, describe, expect, it } from "vitest";
import { almacenLocal, CLAVE_DEMO } from "@/lib/almacen/local";
import {
  avanzarDemo,
  borrarCliente,
  mandarInformeDemo,
  seguirEscenario,
} from "@/lib/demo/acciones";
import type { DemoEstado } from "@/lib/demo/modelo";
import { prepararDemo } from "@/lib/demo/preparar";
import { filtrarAlertas, lineaDeTiempo } from "@/lib/demo/vistas";
import { hoy } from "@/lib/fechas";
import { politicaDeContenido } from "@/lib/seguridad/csp";
import { normalizarDominios } from "@/app/(demo)/acciones";

const fecha = new Date("2026-12-02T00:20:00.000Z");
let inicial: DemoEstado;
beforeAll(async () => {
  inicial = await prepararDemo(fecha);
});

function memoria() {
  const datos = new Map<string, string>();
  return {
    getItem: (clave: string) => datos.get(clave) ?? null,
    setItem: (clave: string, texto: string) => {
      datos.set(clave, texto);
    },
  };
}

describe("Almacén local y simulación", () => {
  it("carga tres clientes y cinco dominios con 30 días relativos a Montevideo", () => {
    expect(inicial.fecha).toBe("2026-12-01");
    expect(inicial.datos.clientes).toHaveLength(3);
    expect(inicial.datos.dominios).toHaveLength(5);
    const dias = new Set(
      inicial.datos.revisiones.map(({ fecha }) => hoy(fecha)),
    );
    expect(dias.size).toBe(30);
    expect([...dias].sort()[0]).toBe("2026-11-02");
    expect([...dias].sort().at(-1)).toBe("2026-12-01");
    expect(inicial.avances[0].fecha).toBe("2026-12-02");
  });

  it("recupera cambios validados y vuelve al inicio cuando los datos no validan", async () => {
    const local = memoria();
    const almacen = almacenLocal(inicial, () => local);
    almacen.actualizarDemo(avanzarDemo);
    await almacen.actualizar(({ clientes }) => {
      clientes[0].nombre = "Estudio del Prado";
    });
    const recargado = almacenLocal(inicial, () => local);
    expect(recargado.leerDemo().paso).toBe(1);
    expect(recargado.leerDemo().datos.clientes[0].nombre).toBe(
      "Estudio del Prado",
    );
    const invalido = { ...recargado.leerDemo(), fecha: "ayer" };
    local.setItem(CLAVE_DEMO, JSON.stringify(invalido));
    expect(almacenLocal(inicial, () => local).leerDemo().paso).toBe(0);
  });

  it("sigue en memoria si localStorage está bloqueado", () => {
    const almacen = almacenLocal(inicial, () => {
      throw new Error("Bloqueado");
    });
    expect(almacen.actualizarDemo(avanzarDemo)).toBe(true);
    expect(almacen.leerDemo().paso).toBe(1);
    almacen.reiniciar();
    expect(almacen.leerDemo().paso).toBe(0);
  });

  it("incorpora las corridas del nuevo día y conserva dominios pausados, filtros y reglas de envío", async () => {
    const almacen = almacenLocal(inicial);
    const anterior = almacen.leerDemo();
    const dominio = anterior.datos.dominios[0];
    const nuevo = {
      ...dominio,
      id: "nuevo",
      dominio: "correo.example",
      ultimaRevisionEl: undefined,
      referencia: undefined,
    };
    await almacen.actualizar(({ dominios }) => {
      dominios[0].activo = false;
      dominios.push(nuevo);
    });
    await seguirEscenario(almacen, anterior.datos.revisiones[0].informe);
    const simulado = almacen.leerDemo();
    expect(simulado.fecha).toBe("2026-12-02");
    expect(simulado.datos.dominios[0].ultimaRevisionEl).toBe(
      dominio.ultimaRevisionEl,
    );
    expect(
      simulado.datos.revisiones.find(({ dominioId }) => dominioId === nuevo.id)
        ?.informe.dominio,
    ).toBe(nuevo.dominio);
    expect(
      simulado.datos.envios.find(({ clave }) => clave === "bienvenida:nuevo")
        ?.estado,
    ).toBe("enviado");
    expect(
      simulado.datos.revisiones.some(
        ({ fecha, dominioId }) =>
          hoy(fecha) === simulado.fecha && dominioId !== nuevo.id,
      ),
    ).toBe(true);
    await mandarInformeDemo(almacen, dominio.clienteId);
    await mandarInformeDemo(almacen, dominio.clienteId);
    expect(
      (await almacen.leer()).envios.filter(
        ({ clave }) => clave === `informe:${dominio.clienteId}:2026-12`,
      ),
    ).toHaveLength(1);
  });

  it("exige el nombre escrito al borrar y conserva la baja durante nuevos avances", () => {
    const almacen = almacenLocal(inicial);
    const cliente = inicial.datos.clientes[0];
    const ids = new Set(
      inicial.datos.dominios
        .filter(({ clienteId }) => clienteId === cliente.id)
        .map(({ id }) => id),
    );
    expect(
      almacen.actualizarDemo((estado) =>
        borrarCliente(estado, cliente.id, "otro nombre"),
      ),
    ).toBe(false);
    expect(
      almacen.actualizarDemo((estado) =>
        borrarCliente(estado, cliente.id, cliente.nombre),
      ),
    ).toBe(true);
    almacen.actualizarDemo(avanzarDemo);
    const { datos } = almacen.leerDemo();
    expect(datos.clientes.find(({ id }) => id === cliente.id)).toBeUndefined();
    expect(datos.dominios.some(({ id }) => ids.has(id))).toBe(false);
    expect(datos.revisiones.some(({ dominioId }) => ids.has(dominioId))).toBe(
      false,
    );
    expect(datos.alertas.some(({ dominioId }) => ids.has(dominioId))).toBe(
      false,
    );
    expect(datos.parecidos.some(({ dominioId }) => ids.has(dominioId))).toBe(
      false,
    );
    expect(datos.envios.some(({ clienteId }) => clienteId === cliente.id)).toBe(
      false,
    );
    expect(
      almacen
        .leerDemo()
        .avances.every(
          ({ cambios }) =>
            cambios.dominios.every(({ id }) => !ids.has(id)) &&
            cambios.alertas.every(({ dominioId }) => !ids.has(dominioId)) &&
            cambios.envios.every(({ clienteId }) => clienteId !== cliente.id),
        ),
    ).toBe(true);
  });
});

describe("Línea de tiempo y filtros", () => {
  it("muestra treinta posiciones y toma el último estado de cada día, con las marcas de alerta", () => {
    const dominio = inicial.datos.dominios[0];
    const dias = lineaDeTiempo(
      inicial.datos.revisiones,
      inicial.datos.alertas,
      dominio.id,
      inicial.fecha,
    );
    expect(dias).toHaveLength(30);
    expect(dias[4]).toMatchObject({
      dia: "2026-11-06",
      estado: "revisar",
      alertas: [expect.stringContaining("DMARC")],
    });
    expect(dias.at(-1)?.dia).toBe(inicial.fecha);
    expect(
      lineaDeTiempo([], [], "nuevo", inicial.fecha).every(
        ({ estado }) => estado === "sin_datos",
      ),
    ).toBe(true);
  });

  it("combina tipo, destino, estado y cliente, y encuentra avisos marcados como resueltos", () => {
    const filtro = {
      tipo: "cambio",
      destino: "raon",
      estado: "enviada",
      cliente: "estudio",
    };
    const alertas = filtrarAlertas(inicial.datos, filtro, []);
    expect(alertas.map(({ control }) => control)).toEqual(["spf"]);
    expect(filtrarAlertas(inicial.datos, filtro, [alertas[0].id])).toEqual([]);
    expect(
      filtrarAlertas(inicial.datos, { ...filtro, estado: "resuelta" }, [
        alertas[0].id,
      ]),
    ).toEqual(alertas);
    expect(
      filtrarAlertas(inicial.datos, { ...filtro, cliente: "clinica" }, []),
    ).toEqual([]);
  });
});

describe("Entradas y política de contenido", () => {
  it("normaliza dominios de ejemplo con el motor y conserva su mensaje de validación", async () => {
    expect(
      await normalizarDominios([" https://www.ESTUDIO.example/servicios "]),
    ).toEqual({ dominios: ["estudio.example"] });
    expect(
      await normalizarDominios(["estudio.example", "www.ESTUDIO.example"]),
    ).toEqual({ error: "Ingresá cada dominio una sola vez." });
    expect(await normalizarDominios(["localhost"])).toEqual({
      error: "Escribí un dominio público completo.",
    });
  });
  it("restringe scripts, estilos y marcos en producción con un nonce por pedido", () => {
    const nonce = "AAAAAAAAAAAAAAAAAAAAAA==";
    const politica = politicaDeContenido(nonce, false);
    expect(politica).toContain(
      `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'`,
    );
    expect(politica).toContain(`style-src 'self' 'nonce-${nonce}'`);
    expect(politica).toContain("frame-ancestors 'none'");
    expect(politica).not.toContain("unsafe-inline");
    expect(() => politicaDeContenido("abc", false)).toThrow();
  });
});
