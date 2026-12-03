import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as motor from "@/lib/chequeo";
import {
  avisoEnvioFallido,
  avisoRaon,
  bienvenida,
  correoAlertas,
  correoInforme,
  sustituir,
} from "@/lib/correos";
import { fechaCorta, horarioCliente, hoy, mesAnterior } from "@/lib/fechas";
import type { Alerta } from "@/lib/modelo";
import { ahora, cliente, control, dominio, informe } from "./datos";

describe("Fechas y correo", () => {
  it("declara español y UTF-8 en el documento HTML de cada plantilla", () => {
    const config = {
      desde: "aviso@raon.example",
      raon: "raon@raon.example",
      chequeoUrl: "https://chequeo.example",
    };
    const alerta: Alerta = {
      id: "alerta",
      dominioId: dominio.id,
      tipo: "empeoro",
      control: "dmarc",
      mensaje: "Cambió la configuración.",
      destino: "cliente",
      estado: "confirmada",
      creadaEl: ahora,
    };
    const ultimo = informe([control("dmarc", "riesgo")]);
    const detalle = { alerta, dominio, informe: ultimo };
    const correos = [
      bienvenida(cliente, detalle, config),
      correoAlertas(cliente, [detalle], config),
      avisoRaon(cliente, detalle, config),
      avisoEnvioFallido(cliente, "alerta:envio", config),
      correoInforme(
        cliente,
        "2026-11",
        [{ dominio, ultimo, revisiones: [], alertas: [alerta], parecidos: [] }],
        config,
      ),
    ];
    for (const { html, texto } of correos) {
      const [, cuerpo] =
        html.match(
          /^<!doctype html>\n<html lang="es">\n<head><meta charset="utf-8"><\/head>\n<body>\n([\s\S]*)\n<\/body>\n<\/html>$/,
        ) ?? [];
      expect(cuerpo).toBeDefined();
      expect(cuerpo).toContain(`<p>${texto.split("\n")[0]}</p>`);
    }
  });
  it.each([
    [0, 0, "No hubo cambios."],
    [0, 1, "No hubo cambios para revisar y hubo una mejora."],
    [0, 2, "No hubo cambios para revisar y hubo 2 mejoras."],
    [1, 0, "Hubo un cambio para revisar."],
    [3, 0, "Hubo 3 cambios para revisar."],
    [1, 1, "Hubo un cambio para revisar y una mejora."],
    [2, 3, "Hubo 2 cambios para revisar y 3 mejoras."],
  ] as const)(
    "describe %i cambios y %i mejoras sin contar parecidos",
    (cambios, mejoras, frase) => {
      const alerta = (tipo: Alerta["tipo"], id: number): Alerta => ({
        id: String(id),
        tipo,
        dominioId: dominio.id,
        mensaje: "Evento de prueba",
        destino: "informe",
        estado: "registrada",
        creadaEl: ahora,
      });
      const alertas = [
        ...Array.from({ length: cambios }, (_, i) =>
          alerta(i ? "cambio" : "empeoro", i),
        ),
        ...Array.from({ length: mejoras }, (_, i) =>
          alerta(i ? "mejoro" : "renovado", cambios + i),
        ),
        alerta("parecido_nuevo", cambios + mejoras),
      ];
      const correo = correoInforme(
        cliente,
        "2026-11",
        [{ dominio, revisiones: [], alertas, parecidos: [] }],
        {
          desde: "envio@raon.example",
          raon: "raon@raon.example",
          chequeoUrl: "https://chequeo.example",
        },
      );
      expect(correo.texto.split("\n")[2]).toBe(
        `En noviembre revisamos estudio.example durante 0 días. ${frase}`,
      );
    },
  );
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
      "En noviembre revisamos estudio.example durante 2 días. No hubo cambios.",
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
