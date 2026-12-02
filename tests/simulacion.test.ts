import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import esperado from "../test-data/esperado/noviembre.json";
import { simularEscenario } from "@/lib/simulacion";

describe("Noviembre de 2026", () => {
  it("reproduce cada día y los tres informes escritos a mano", async () => {
    const resultado = await simularEscenario(
      "test-data/escenarios/noviembre.json",
    );
    expect(resultado.dias).toEqual(esperado);
    expect(
      resultado.datos.alertas.filter(({ tipo }) => tipo === "parecido_nuevo"),
    ).toHaveLength(2);
    for (const { id } of resultado.datos.alertas)
      expect(id).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
      );
    const informes = resultado.correos.filter(({ clave }) =>
      clave.startsWith("informe:"),
    );
    expect(informes.map(({ clave }) => clave)).toEqual([
      "informe:estudio:2026-11",
      "informe:inmobiliaria:2026-11",
      "informe:clinica:2026-11",
    ]);
    for (const { clave, correo } of informes) {
      const [, cliente, mes] = clave.split(":");
      const texto = await readFile(
        `test-data/esperado/informe-${mes}-${cliente}.txt`,
        "utf8",
      );
      expect(correo.texto).toBe(texto.replace(/\r\n/g, "\n").trimEnd());
    }
    expect(
      resultado.datos.parecidos.find(
        ({ candidato }) => candidato === "etsudio.example",
      )?.estado,
    ).toBe("propio");
    expect(
      resultado.datos.parecidos.find(
        ({ candidato }) => candidato === "esttudio.example",
      )?.estado,
    ).toBe("caido");
    const clinica = resultado.datos.alertas.find(
      ({ dominioId, control }) =>
        dominioId === "clinica" && control === "dmarc",
    );
    expect(clinica?.antes?.estado).toBe("bien");
    expect(clinica?.despues?.estado).toBe("riesgo");
    const certificado = resultado.datos.alertas.filter(
      ({ dominioId, control }) =>
        dominioId === "turnos" && control === "certificado",
    );
    expect(certificado.map(({ despues }) => despues?.estado)).toEqual([
      "revisar",
      "riesgo",
      "bien",
    ]);
  });
});
