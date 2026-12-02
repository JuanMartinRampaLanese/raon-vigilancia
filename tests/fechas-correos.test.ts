import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as motor from "@/lib/chequeo";
import { correoAlertas, correoInforme, sustituir } from "@/lib/correos";
import { fechaCorta, horarioCliente, hoy, mesAnterior } from "@/lib/fechas";
import type { Alerta } from "@/lib/modelo";
import { ahora, cliente, control, dominio, informe } from "./datos";

describe("Fechas y correo", () => {
  it("cuenta cada fecha de Montevideo una sola vez en el informe mensual", () => {
    const ultimo = informe([control("dmarc")]);
    const revisiones = [
      "2026-11-02T02:59:00Z",
      "2026-11-02T03:00:00Z",
      "2026-11-02T12:00:00Z",
    ].map((fecha) => ({
      id: fecha,
      dominioId: dominio.id,
      fecha,
      general: ultimo.general,
      informe: ultimo,
    }));
    const correo = correoInforme(
      cliente,
      "2026-11",
      [{ dominio, ultimo, revisiones, alertas: [], parecidos: [] }],
      {
        desde: "envio@raon.example",
        raon: "raon@raon.example",
        chequeoUrl: "https://chequeo.example",
      },
    );
    expect(correo.texto).toContain(
      "En noviembre revisamos estudio.example durante 2 días. No hubo cambios y no hizo falta arreglar nada.",
    );
    expect(correo.texto).not.toContain("Dominios parecidos");
  });
  it.each([
    ["10:59", false],
    ["11:00", true],
    ["23:00", true],
    ["23:01", false],
  ] as const)(
    "aplica el horario de Montevideo a %s UTC",
    (horaUtc, permitido) => {
      expect(horarioCliente(`2026-11-01T${horaUtc}:00Z`)).toBe(permitido);
    },
  );
  it("formatea la fecha local y calcula el mes anterior al cambiar el año", () => {
    expect(hoy("2027-01-01T00:30:00Z")).toBe("2026-12-31");
    expect(mesAnterior("2027-01-01T04:00:00Z")).toBe("2026-12");
    expect(mesAnterior("2027-01-01T00:30:00Z")).toBe("2026-11");
    expect(fechaCorta("2027-01-01T00:30:00Z")).toBe("31/12/2026");
    expect(fechaCorta("2027-01-01")).toBe("01/01/2027");
  });
  it("reemplaza variables una sola vez, agrupa y redirige todas las direcciones de prueba", () => {
    expect(
      sustituir("{uno} {dos} {inexistente}", { uno: "{dos}", dos: "listo" }),
    ).toBe("{dos} listo {inexistente}");
    const alerta: Alerta = {
      id: "uno",
      dominioId: dominio.id,
      tipo: "empeoro",
      control: "dmarc",
      mensaje: "<texto de prueba>",
      estado: "confirmada",
      destino: "cliente",
      creadaEl: ahora,
    };
    const config = {
      desde: "aviso@raon.example",
      raon: "raon@raon.example",
      emailPrueba: "prueba@raon.example",
      chequeoUrl: "https://chequeo.example",
    };
    const detalle = {
      alerta,
      dominio,
      informe: informe([control("dmarc", "riesgo")]),
    };
    const correo = correoAlertas(
      cliente,
      [
        detalle,
        {
          ...detalle,
          alerta: { ...alerta, id: "dos", mensaje: "Otro cambio" },
        },
      ],
      config,
    );
    expect(correo.para).toEqual([config.emailPrueba]);
    expect(correo.cco).toEqual([]);
    expect(correo.asunto).toContain(
      `[PRUEBA → ${cliente.emailsAviso[0]}, ${config.raon}]`,
    );
    expect(correo.html).toContain("&lt;texto de prueba&gt;");
    expect(correo.texto).toContain("<texto de prueba>");
    expect(correo.texto).toContain("Otro cambio");
    expect(correo.texto).toContain("✕ Riesgo");
  });
  it("registra el origen y exporta las funciones del motor sincronizado", () => {
    expect(existsSync("lib/chequeo/ORIGEN.md")).toBe(true);
    for (const valor of [
      motor.normalizar,
      motor.obtenerDatos,
      motor.armarInforme,
      motor.compararInformes,
      motor.RedNode,
    ]) {
      expect(typeof valor).toBe("function");
    }
  });
});
