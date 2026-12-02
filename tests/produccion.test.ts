import { describe, expect, it, vi } from "vitest";
import { almacenMemoria } from "@/lib/almacen/memoria";
import { canalResend } from "@/lib/envio/resend";
import { despachar, encolar, type Servicios } from "@/lib/tareas/envios";
import { mandarInformeCliente } from "@/lib/tareas/operaciones";
import { registrarCorrida } from "@/lib/tareas/programadas";
import { revisar } from "@/lib/tareas/revisar";
import { tokenAdmin } from "@/lib/produccion/sesion";
import { configCorreoProduccion } from "@/lib/produccion/configuracion";
import { informeMensual } from "@/lib/tareas/informe-mensual";
import { cliente, dominio, control, informe, ahora } from "./datos";

const correo = {
  desde: "envio@raon.example",
  raon: "raon@raon.example",
  chequeoUrl: "https://chequeo.example",
};
const mensaje = {
  desde: correo.desde,
  responderA: correo.raon,
  para: ["contacto@estudio.example"],
  cco: [correo.raon],
  asunto: "Un cambio",
  texto: "Aviso de prueba",
  html: "<p>Aviso de prueba</p>",
};

function contexto() {
  const almacen = almacenMemoria({ clientes: [cliente], dominios: [dominio] });
  let fecha = new Date(ahora);
  const enviar = vi.fn<Servicios["canal"]["enviar"]>(async () => "prueba");
  const servicios: Servicios = {
    almacen,
    correo,
    canal: { enviar },
    reloj: { ahora: () => fecha, esperar: () => () => {} },
  };
  return {
    servicios,
    almacen,
    enviar,
    cambiar: (valor: string) => {
      fecha = new Date(valor);
    },
  };
}

describe("Integraciones de producción sin red", () => {
  it("exige un destinatario de prueba si no se habilitó explícitamente el envío real", () => {
    try {
      vi.stubEnv("EMAIL_FROM", correo.desde);
      vi.stubEnv("EMAIL_RAON", correo.raon);
      vi.stubEnv("CHEQUEO_URL_PUBLICA", correo.chequeoUrl);
      vi.stubEnv("MODO_PRUEBA", undefined);
      vi.stubEnv("EMAIL_PRUEBA", undefined);
      vi.stubEnv("DOMINIOS_POR_CORRIDA", undefined);
      expect(() => configCorreoProduccion()).toThrow();
      vi.stubEnv("EMAIL_PRUEBA", "prueba@raon.example");
      expect(configCorreoProduccion()).toEqual({
        correo: { ...correo, emailPrueba: "prueba@raon.example" },
        maxDominios: 4,
      });
    } finally {
      vi.unstubAllEnvs();
    }
  });
  it("solo usa el token de un usuario verificado que sigue autorizado", async () => {
    const user = { id: "persona-de-prueba" };
    const getUser = vi.fn(async () => ({ data: { user }, error: null }));
    const getSession = vi.fn(async () => ({
      data: { session: { user, access_token: "token-ficticio" } },
    }));
    const rpc = vi.fn(async () => ({ data: false, error: null }));
    const auth = { auth: { getUser, getSession }, rpc };
    expect(await tokenAdmin(auth)).toBeNull();
    expect(getSession).not.toHaveBeenCalled();
    rpc.mockResolvedValue({ data: true, error: null });
    expect(await tokenAdmin(auth)).toBe("token-ficticio");
    expect(rpc).toHaveBeenLastCalledWith("es_admin");
    getSession.mockResolvedValue({
      data: {
        session: { user: { id: "otra-persona" }, access_token: "otro-token" },
      },
    });
    expect(await tokenAdmin(auth)).toBeNull();
  });
  it("aplica el modo prueba aun si el correo se encoló con destinatarios reales", async () => {
    const pedir = vi.fn<typeof fetch>(async () =>
      Response.json({ id: "envio-de-prueba" }),
    );
    const test = "prueba@raon.example";
    const canal = canalResend("clave-ficticia", test, pedir);
    await expect(
      canal.enviar(mensaje, "alerta:uno", new AbortController().signal),
    ).resolves.toBe("envio-de-prueba");
    const solicitud = pedir.mock.calls[0][1];
    expect(new Headers(solicitud?.headers).get("Idempotency-Key")).toBe(
      "alerta:uno",
    );
    const cuerpo = JSON.parse(String(solicitud?.body));
    expect(cuerpo).toMatchObject({
      to: [test],
      subject:
        "[PRUEBA → contacto@estudio.example, raon@raon.example] Un cambio",
      reply_to: correo.raon,
      text: mensaje.texto,
      html: mensaje.html,
    });
    expect(cuerpo).not.toHaveProperty("bcc");
  });

  it("espera el horario y usa la misma clave para el informe manual y el programado", async () => {
    const { servicios, cambiar, almacen, enviar } = contexto();
    cambiar("2026-11-02T01:00:00.000Z");
    expect(await mandarInformeCliente(servicios, cliente.id)).toBe("en_espera");
    expect(enviar).not.toHaveBeenCalled();
    cambiar("2026-11-02T11:00:00.000Z");
    await despachar(servicios, new AbortController().signal);
    expect(await mandarInformeCliente(servicios, cliente.id)).toBe("enviado");
    cambiar("2026-12-01T11:00:00.000Z");
    expect(await mandarInformeCliente(servicios, cliente.id, "2026-11")).toBe(
      "mes_vencido",
    );
    expect(await informeMensual(servicios)).toEqual([]);
    expect(enviar.mock.calls.map(([, clave]) => clave)).toEqual([
      `informe:${cliente.id}:2026-11`,
    ]);
    expect((await almacen.leer()).envios).toHaveLength(1);
  });

  it("detiene un reintento cuya clave perdió vigencia y avisa a RAON", async () => {
    const { servicios, cambiar, almacen, enviar } = contexto();
    servicios.canal.vigenciaClaveMs = 24 * 60 * 60_000 - 60_000;
    await almacen.actualizar((datos) => {
      encolar(datos, {
        clave: "alerta:uno",
        cliente,
        tipo: "alerta",
        correo: mensaje,
        ahora,
        paraCliente: true,
      });
      Object.assign(datos.envios[0], {
        estado: "enviando",
        ultimoIntentoEl: ahora,
        primerIntentoEl: ahora,
      });
    });
    cambiar("2026-11-02T12:00:00.000Z");
    await despachar(servicios, new AbortController().signal);
    expect((await almacen.leer()).envios[0].estado).toBe("fallido");
    expect(enviar.mock.calls.map(([, clave]) => clave)).toEqual([
      "fallido:alerta:uno",
    ]);
  });

  it("la acción manual revisa solo el dominio pedido y espera 30 minutos antes de confirmar", async () => {
    const { servicios, cambiar, almacen } = contexto();
    await almacen.actualizar(({ dominios }) =>
      dominios.push({ ...dominio, id: "otro", dominio: "otro.example" }),
    );
    const consultar = vi.fn(async () => ({
      tipo: "informe" as const,
      informe: informe([control("spf")]),
    }));
    cambiar("2026-11-02T08:00:00.000Z");
    await revisar({ ...servicios, consultar, dominioId: dominio.id });
    expect(consultar.mock.calls).toHaveLength(1);
    expect(
      (await almacen.leer()).revisiones.map(({ dominioId }) => dominioId),
    ).toEqual([dominio.id]);
    await almacen.actualizar(({ dominios }) => {
      dominios[0].confirmarPendiente = true;
    });
    cambiar("2026-11-02T08:29:59.000Z");
    await revisar({ ...servicios, consultar, dominioId: dominio.id });
    expect(consultar.mock.calls).toHaveLength(1);
  });

  it("registra inicio y fallo de una corrida sin reintentar la tarea", async () => {
    const llamar = vi.fn(async () => undefined);
    const ejecutar = vi.fn(async () => {
      throw new Error("Error de prueba");
    });
    expect(
      await registrarCorrida(
        "revisar",
        ejecutar,
        { llamar, rpc: llamar },
        () => new Date(ahora),
      ),
    ).toBe(false);
    expect(ejecutar).toHaveBeenCalledTimes(1);
    expect(llamar.mock.calls).toEqual([
      [
        "corridas",
        "POST",
        expect.objectContaining({ tarea: "revisar", inicio: ahora }),
      ],
      [
        expect.stringMatching(/^corridas\?id=eq\./),
        "PATCH",
        { dominios: 0, errores: 1, fin: ahora },
      ],
    ]);
  });
});
