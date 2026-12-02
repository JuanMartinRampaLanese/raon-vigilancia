import { describe, expect, it } from "vitest";
import { decidir } from "@/lib/vigilancia/decidir";
import { fusionarReferencia } from "@/lib/vigilancia/referencia";
import type { Alerta } from "@/lib/modelo";
import type { Informe } from "@/lib/chequeo/modelo";
import { ahora, control, dominio, informe } from "./datos";

const bien = informe([control("dmarc"), control("spf")]);
const riesgo = informe([control("dmarc", "riesgo"), control("spf")]);
const revisar = informe([control("dmarc", "revisar"), control("spf")]);
function decision(
  referencia: Informe | null,
  actual: Informe,
  pendientes: Alerta[] = [],
) {
  return decidir({ dominio, referencia, actual, pendientes, ahora });
}

describe("Decisiones de vigilancia", () => {
  it("crea una bienvenida en la primera revisión", () => {
    expect(decision(null, bien)).toMatchObject({
      alertasNuevas: [{ tipo: "bienvenida", destino: "cliente" }],
      nuevaReferencia: bien,
      confirmarPendiente: false,
    });
  });
  it("conserva el último dato conocido y no avisa cuando falta una medición", () => {
    const incompleto = informe([control("dmarc", "sin_datos"), control("spf")]);
    const referencia = fusionarReferencia(bien, incompleto);
    expect(referencia.hallazgos.find(({ id }) => id === "dmarc")?.estado).toBe(
      "bien",
    );
    expect(decision(bien, incompleto).alertasNuevas).toEqual([]);
    expect(decision(referencia, riesgo).alertasNuevas[0]).toMatchObject({
      antes: { estado: "bien" },
      despues: { estado: "riesgo" },
    });
  });
  it("compara el texto SPF aunque el estado no cambie", () => {
    const antes = informe([
      control("spf", "bien", "spf.ok", { registro: "a" }),
    ]);
    const despues = informe([
      control("spf", "bien", "spf.ok", { registro: "b" }),
    ]);
    expect(decision(antes, despues).alertasNuevas).toMatchObject([
      { tipo: "cambio", destino: "raon", estado: "confirmada" },
    ]);
  });
  it("retiene el control pendiente hasta que coincida el código en una segunda revisión", () => {
    const primera = decision(bien, riesgo);
    expect(
      primera.nuevaReferencia.hallazgos.find(({ id }) => id === "dmarc")
        ?.estado,
    ).toBe("bien");
    expect(primera.confirmarPendiente).toBe(true);
    const pendiente = {
      ...primera.alertasNuevas[0],
      id: "pendiente",
      dominioId: dominio.id,
    };
    const segunda = decision(primera.nuevaReferencia, riesgo, [pendiente]);
    expect(segunda).toMatchObject({
      confirmar: ["pendiente"],
      descartar: [],
      alertasNuevas: [],
      confirmarPendiente: false,
    });
    expect(
      decision(primera.nuevaReferencia, revisar, [pendiente]),
    ).toMatchObject({
      confirmar: [],
      descartar: ["pendiente"],
      alertasNuevas: [{ estado: "pendiente", despues: { estado: "revisar" } }],
    });
  });
  it("descarta el empeoramiento transitorio", () => {
    const pendiente = {
      ...decision(bien, riesgo).alertasNuevas[0],
      id: "pendiente",
      dominioId: dominio.id,
    };
    expect(decision(bien, bien, [pendiente])).toMatchObject({
      confirmar: [],
      descartar: ["pendiente"],
      confirmarPendiente: false,
    });
  });
  it("registra la renovación del certificado en el informe", () => {
    const cert = (venceEl: string) =>
      informe(
        [control("certificado", "bien", "certificado.ok", { venceEl })],
        dominio.dominio,
      );
    expect(
      decision(cert("2026-12-31"), cert("2027-01-31")).alertasNuevas,
    ).toMatchObject([
      { tipo: "renovado", destino: "informe", estado: "registrada" },
    ]);
  });
  it("registra las mejoras para el informe mensual", () => {
    expect(decision(riesgo, bien).alertasNuevas).toMatchObject([
      { tipo: "mejoro", destino: "informe", estado: "registrada" },
    ]);
  });
  it("agrupa en una sola alerta cuando la web aparece o desaparece", () => {
    const web = informe(
      [
        ...bien.hallazgos,
        control("https"),
        control("certificado"),
        control("encabezados"),
        control("servidor"),
      ],
      dominio.dominio,
    );
    for (const [antes, despues] of [
      [web, bien],
      [bien, web],
    ]) {
      expect(decision(antes, despues).alertasNuevas).toMatchObject([
        { tipo: "cambio", destino: "raon" },
      ]);
    }
  });
  it("respeta el orden del informe y repite exactamente el resultado", () => {
    const ambos = informe([
      control("spf", "riesgo"),
      control("dmarc", "riesgo"),
    ]);
    const resultado = decision(bien, ambos);
    expect(resultado.alertasNuevas.map(({ control }) => control)).toEqual([
      "spf",
      "dmarc",
    ]);
    expect(resultado).toEqual(decision(bien, ambos));
  });
});
