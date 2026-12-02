import { describe, expect, it, vi } from "vitest";
import { almacenMemoria } from "@/lib/almacen/memoria";
import { informeMensual } from "@/lib/tareas/informe-mensual";
import { parecidos } from "@/lib/tareas/parecidos";
import type { Reloj } from "@/lib/tareas/plazo";
import { revisar, type ConsultarDominio } from "@/lib/tareas/revisar";
import { despachar, type Servicios } from "@/lib/tareas/envios";
import { ahora, cliente, control, dominio, informe } from "./datos";

function entorno(dominos = [dominio]) {
  const almacen = almacenMemoria({ clientes: [cliente], dominios: dominos });
  let fecha = ahora;
  const temporizadores: { ms: number; ejecutar: () => void }[] = [];
  const reloj: Reloj = {
    ahora: () => new Date(fecha),
    esperar(ms, ejecutar) {
      const pendiente = { ms, ejecutar };
      temporizadores.push(pendiente);
      return () => temporizadores.splice(temporizadores.indexOf(pendiente), 1);
    },
  };
  const enviar = vi.fn<Servicios["canal"]["enviar"]>(async () => "simulado");
  const servicios = {
    almacen,
    reloj,
    canal: { enviar },
    correo: {
      raon: "raon@raon.example",
      desde: "envio@raon.example",
      chequeoUrl: "https://chequeo.example",
    },
  };
  return {
    ...servicios,
    enviar,
    temporizadores,
    cambiarFecha(nueva: string) {
      fecha = nueva;
    },
    vencer() {
      for (const { ejecutar } of [...temporizadores]) ejecutar();
    },
  };
}

const consultaBien: ConsultarDominio = async () => ({
  tipo: "informe",
  informe: informe([control("dmarc")]),
});

describe("Tareas con almacén, red y envío falsos", () => {
  it("el informe de diciembre solo incluye líneas base detectadas en diciembre, por dominio", async () => {
    const nuevo = { ...dominio, id: "nuevo", dominio: "nuevo.example" };
    const servicios = entorno([dominio, nuevo]);
    await servicios.almacen.actualizar(({ parecidos }) => {
      for (const [dominioId, candidato, fecha] of [
        [dominio.id, "estudoo.example", "2026-11-09T12:00:00Z"],
        [nuevo.id, "nuevvo.example", "2026-12-09T12:00:00Z"],
      ])
        parecidos.push({
          id: candidato,
          dominioId,
          candidato,
          detectadoEl: fecha,
          ultimoVistoEl: fecha,
          tecnica: "repeticion",
          tieneWeb: false,
          tieneMx: false,
          riesgo: "bajo",
          estado: "activo",
          lineaBase: true,
        });
    });
    servicios.cambiarFecha("2026-12-01T11:00:00Z");
    await informeMensual(servicios);
    expect(servicios.enviar.mock.calls[0][0].texto).toContain(
      "Ya existían\nestudoo.example",
    );
    servicios.cambiarFecha("2027-01-01T11:00:00Z");
    await informeMensual(servicios);
    const diciembre = servicios.enviar.mock.calls[1][0].texto;
    expect(diciembre).not.toContain("estudoo.example");
    expect(diciembre).toContain("Ya existían\nnuevvo.example");
  });
  it("repetir o solapar corridas no duplica revisiones ni envíos", async () => {
    const servicios = entorno();
    const consultar = vi.fn(consultaBien);
    await Promise.all([
      revisar({ ...servicios, consultar }),
      revisar({ ...servicios, consultar }),
    ]);
    await revisar({ ...servicios, consultar });
    expect(servicios.enviar).toHaveBeenCalledTimes(1);
    const datos = await servicios.almacen.leer();
    expect(datos.revisiones).toHaveLength(1);
    expect(datos.envios.map(({ clave, estado }) => [clave, estado])).toEqual([
      ["bienvenida:dominio", "enviado"],
    ]);
  });

  it("reintenta un envío con la misma clave y confirma recién a los 30 minutos", async () => {
    const servicios = entorno();
    servicios.enviar.mockRejectedValueOnce(
      new Error("Simulación de error del canal"),
    );
    const consultar = vi.fn(consultaBien);
    await revisar({ ...servicios, consultar });
    expect((await servicios.almacen.leer()).envios[0].estado).toBe("error");
    await revisar({ ...servicios, consultar });
    expect(servicios.enviar.mock.calls.map(([, clave]) => clave)).toEqual([
      "bienvenida:dominio",
      "bienvenida:dominio",
    ]);
    servicios.cambiarFecha("2026-11-02T12:00:00Z");
    consultar.mockResolvedValue({
      tipo: "informe",
      informe: informe([control("dmarc", "riesgo")]),
    });
    await revisar({ ...servicios, consultar });
    servicios.cambiarFecha("2026-11-02T12:29:59Z");
    await revisar({ ...servicios, consultar });
    expect(consultar).toHaveBeenCalledTimes(2);
    servicios.cambiarFecha("2026-11-02T12:30:00Z");
    await revisar({ ...servicios, consultar });
    expect(servicios.enviar).toHaveBeenCalledTimes(3);
    expect((await servicios.almacen.leer()).alertas.at(-1)?.estado).toBe(
      "enviada",
    );
  });

  it("recupera un envío cortado al cumplirse diez minutos y reserva la misma clave una sola vez", async () => {
    const servicios = entorno();
    servicios.enviar.mockImplementationOnce(() => new Promise(() => {}));
    const primeraCorrida = revisar({ ...servicios, consultar: consultaBien });
    await vi.waitFor(() => expect(servicios.enviar).toHaveBeenCalledTimes(1));
    servicios.vencer();
    await primeraCorrida;
    expect((await servicios.almacen.leer()).envios[0]).toMatchObject({
      estado: "enviando",
      ultimoIntentoEl: ahora,
    });

    servicios.cambiarFecha("2026-11-01T12:09:59Z");
    await revisar({ ...servicios, consultar: consultaBien });
    expect(servicios.enviar).toHaveBeenCalledTimes(1);
    servicios.cambiarFecha("2026-11-01T12:10:00Z");
    await Promise.all([
      revisar({ ...servicios, consultar: consultaBien }),
      revisar({ ...servicios, consultar: consultaBien }),
    ]);
    expect(servicios.enviar.mock.calls.map(([, clave]) => clave)).toEqual([
      "bienvenida:dominio",
      "bienvenida:dominio",
    ]);
    expect((await servicios.almacen.leer()).envios[0].estado).toBe("enviado");
  });

  it("ignora un resultado tardío de un intento anterior", async () => {
    const servicios = entorno();
    let rechazarPrimero: (error: Error) => void = () => {};
    servicios.enviar.mockImplementationOnce(
      () =>
        new Promise((_, rechazar) => {
          rechazarPrimero = rechazar;
        }),
    );
    const corrida = revisar({ ...servicios, consultar: consultaBien });
    await vi.waitFor(() => expect(servicios.enviar).toHaveBeenCalledTimes(1));
    servicios.cambiarFecha("2026-11-01T12:10:00Z");
    await despachar(servicios, new AbortController().signal);
    rechazarPrimero(new Error("Respuesta tardía del canal"));
    await corrida;
    expect((await servicios.almacen.leer()).envios[0]).toMatchObject({
      estado: "enviado",
      erroresSeguidos: 0,
    });
  });

  it("marca el quinto error como fallido y avisa a RAON una sola vez", async () => {
    const servicios = entorno();
    for (let intento = 0; intento < 5; intento++) {
      servicios.enviar.mockRejectedValueOnce(
        new Error("El canal rechazó el envío"),
      );
      servicios.cambiarFecha(`2026-11-01T12:0${intento}:00Z`);
      await revisar({ ...servicios, consultar: consultaBien });
      const { envios } = await servicios.almacen.leer();
      expect(envios[0]).toMatchObject({
        erroresSeguidos: intento + 1,
        estado: intento < 4 ? "error" : "fallido",
      });
      expect(envios).toHaveLength(intento < 4 ? 1 : 2);
    }
    await revisar({ ...servicios, consultar: consultaBien });
    expect(servicios.enviar.mock.calls.map(([, clave]) => clave)).toEqual([
      ...Array<string>(5).fill("bienvenida:dominio"),
      "fallido:bienvenida:dominio",
    ]);
    expect(servicios.enviar.mock.calls.at(-1)?.[0].para).toEqual([
      "raon@raon.example",
    ]);
    expect((await servicios.almacen.leer()).envios[1]).toMatchObject({
      tipo: "aviso_raon",
      estado: "enviado",
    });
  });

  it("recupera un informe en enviando dentro de la ventana mensual", async () => {
    const servicios = entorno();
    servicios.cambiarFecha("2026-12-01T11:00:00Z");
    servicios.enviar.mockImplementationOnce(() => new Promise(() => {}));
    const corrida = informeMensual(servicios);
    await vi.waitFor(() => expect(servicios.enviar).toHaveBeenCalledTimes(1));
    servicios.vencer();
    await corrida;
    servicios.cambiarFecha("2026-12-01T11:10:00Z");
    await informeMensual(servicios);
    expect(servicios.enviar.mock.calls.map(([, clave]) => clave)).toEqual([
      "informe:cliente:2026-11",
      "informe:cliente:2026-11",
    ]);
    expect((await servicios.almacen.leer()).envios[0].estado).toBe("enviado");
  });

  it("no reutiliza un ID de alerta después de borrar los datos de otro cliente", async () => {
    const otroCliente = { ...cliente, id: "otro" };
    const otroDominio = {
      ...dominio,
      id: "otro",
      clienteId: otroCliente.id,
      dominio: "otro.example",
    };
    const servicios = entorno([otroDominio, dominio]);
    await servicios.almacen.actualizar(({ clientes }) =>
      clientes.push(otroCliente),
    );
    await revisar({ ...servicios, consultar: consultaBien });
    const inicial = await servicios.almacen.leer();
    const alertaPrevia = inicial.alertas.find(
      ({ dominioId }) => dominioId === dominio.id,
    );
    expect(alertaPrevia).toBeDefined();
    await servicios.almacen.actualizar((datos) => {
      datos.clientes = datos.clientes.filter(({ id }) => id !== otroCliente.id);
      datos.dominios = datos.dominios.filter(({ id }) => id !== otroDominio.id);
      datos.revisiones = datos.revisiones.filter(
        ({ dominioId }) => dominioId !== otroDominio.id,
      );
      datos.alertas = datos.alertas.filter(
        ({ dominioId }) => dominioId !== otroDominio.id,
      );
      datos.envios = datos.envios.filter(
        ({ clienteId }) => clienteId !== otroCliente.id,
      );
    });
    servicios.cambiarFecha("2026-11-02T12:00:00Z");
    await revisar({
      ...servicios,
      consultar: async () => ({ tipo: "inexistente" }),
    });
    const { alertas, envios } = await servicios.almacen.leer();
    expect(alertas).toHaveLength(2);
    expect(alertas[1].id).not.toBe(alertaPrevia?.id);
    expect(envios[1].clave).toBe(`alerta:${alertas[1].id}`);
  });

  it("avisa a RAON una vez tras tres fallos y una vez si el dominio desaparece", async () => {
    const servicios = entorno();
    const consultar = vi.fn<ConsultarDominio>(async () => ({
      tipo: "no_se_pudo",
    }));
    for (let hora = 12; hora <= 15; hora++) {
      servicios.cambiarFecha(`2026-11-01T${hora}:00:00Z`);
      await revisar({ ...servicios, consultar });
    }
    expect(servicios.enviar).toHaveBeenCalledTimes(1);
    consultar.mockResolvedValue({ tipo: "inexistente" });
    servicios.cambiarFecha("2026-11-02T12:00:00Z");
    await revisar({ ...servicios, consultar });
    await revisar({ ...servicios, consultar });
    const datos = await servicios.almacen.leer();
    expect(datos.revisiones).toEqual([]);
    expect(datos.envios.map(({ tipo, para }) => [tipo, para])).toEqual([
      ["aviso_raon", ["raon@raon.example"]],
      ["aviso_raon", ["raon@raon.example"]],
    ]);
  });

  it("termina a los 25 segundos y deja el dominio inconcluso para la próxima corrida", async () => {
    const lento = { ...dominio, id: "lento", dominio: "lento.example" };
    const servicios = entorno([dominio, lento]);
    let signalLento: AbortSignal | undefined;
    const consultar: ConsultarDominio = (actual, fecha, signal) => {
      if (actual.id !== lento.id) return consultaBien(actual, fecha, signal);
      signalLento = signal;
      return new Promise(() => {});
    };
    const corrida = revisar({ ...servicios, consultar });
    await vi.waitFor(() => expect(signalLento).toBeDefined());
    expect(servicios.temporizadores.map(({ ms }) => ms)).toEqual([25_000]);
    servicios.vencer();
    expect(await corrida).toMatchObject({ revisados: [dominio.id] });
    expect(signalLento?.aborted).toBe(true);
    servicios.cambiarFecha("2026-11-01T13:00:00Z");
    expect(
      await revisar({ ...servicios, consultar: consultaBien }),
    ).toMatchObject({ revisados: [lento.id] });
  });

  it("guarda el avance de DNS y no vuelve a consultar las variantes completadas", async () => {
    const servicios = entorno();
    let primera: string | undefined;
    let empezaron = 0;
    const corrida = parecidos({
      ...servicios,
      dns: () => ({
        ns: async (candidato) => {
          empezaron++;
          if (!primera) {
            primera = candidato;
            return [];
          }
          return new Promise(() => {});
        },
        a: async () => [],
        aaaa: async () => [],
        mx: async () => [],
      }),
    });
    await vi.waitFor(() => expect(empezaron).toBeGreaterThanOrEqual(20));
    servicios.vencer();
    await corrida;
    expect(
      (await servicios.almacen.leer()).progresoParecidos[dominio.id].resueltos,
    ).toContain(primera);
    const ns = vi.fn(async () => []);
    await parecidos({
      ...servicios,
      dns: () => ({
        ns,
        a: async () => [],
        aaaa: async () => [],
        mx: async () => [],
      }),
    });
    expect(ns).not.toHaveBeenCalledWith(primera);
    expect(
      (await servicios.almacen.leer()).dominios[0].parecidosRevisadosEl,
    ).toBe(ahora);
  });

  it("el informe respeta la ventana, el límite por corrida y la clave de cada cliente y mes", async () => {
    const servicios = entorno([]);
    await servicios.almacen.actualizar(({ clientes }) => {
      for (let i = 1; i <= 6; i++)
        clientes.push({ ...cliente, id: "cliente" + i });
    });
    servicios.cambiarFecha("2026-12-02T10:59:00Z");
    expect(await informeMensual(servicios)).toEqual([]);
    servicios.cambiarFecha("2026-12-02T11:00:00Z");
    expect(await informeMensual(servicios)).toHaveLength(5);
    expect(await informeMensual(servicios)).toHaveLength(2);
    expect(await informeMensual(servicios)).toEqual([]);
    expect(servicios.enviar).toHaveBeenCalledTimes(7);
    expect(servicios.enviar.mock.calls[0][1]).toBe("informe:cliente:2026-11");
    servicios.cambiarFecha("2027-01-04T11:00:00Z");
    expect(await informeMensual(servicios)).toEqual([]);
  });
});
