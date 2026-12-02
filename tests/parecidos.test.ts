import { describe, expect, it, vi } from "vitest";
import { evaluarParecidos } from "@/lib/parecidos/evaluar";
import { generarVariantes, type Variante } from "@/lib/parecidos/generar";

describe("Variantes y DNS", () => {
  it.each(["empresa.example", "estudio-perez.example"])(
    "cubre todas las técnicas a partir de %s",
    (dominio) => {
      const variantes = generarVariantes(dominio);
      const candidatos = variantes.map(({ candidato }) => candidato);
      expect(variantes).toEqual(generarVariantes(dominio));
      expect(candidatos).not.toContain(dominio);
      expect(new Set(candidatos).size).toBe(candidatos.length);
      expect(new Set(variantes.map(({ tecnica }) => tecnica))).toEqual(
        new Set([
          "otra_terminacion",
          "omision",
          "repeticion",
          "transposicion",
          "homoglifo",
          "tecla_vecina",
          "guion",
          "agregado",
        ]),
      );
      expect(variantes[0].tecnica).toBe("otra_terminacion");
      for (const candidato of candidatos) {
        expect(
          candidato
            .split(".")
            .every((etiqueta) =>
              /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(etiqueta),
            ),
        ).toBe(true);
      }
    },
  );
  it("omite la técnica de omisión para etiquetas de hasta cuatro caracteres", () => {
    for (const dominio of ["r.example", "ron.example", "raon.example"]) {
      const variantes = generarVariantes(dominio);
      expect(variantes.some(({ tecnica }) => tecnica === "repeticion")).toBe(
        true,
      );
      expect(variantes.some(({ tecnica }) => tecnica === "omision")).toBe(
        false,
      );
    }
    expect(generarVariantes("trigo.example")).toContainEqual({
      candidato: "rigo.example",
      tecnica: "omision",
    });
  });
  it("limita la salida a 300 y descarta entradas con etiquetas inválidas", () => {
    expect(generarVariantes("a".repeat(64) + ".example")).toEqual([]);
    expect(
      generarVariantes(
        "abcdefghijklmnopqrstuvwabcdefghijklmnopqrstuvw.example",
      ),
    ).toHaveLength(300);
  });
  it("solo consulta A, AAAA y MX cuando encuentra NS y distingue MX nulo de correo publicado", async () => {
    const alta = "alta.example";
    const media = "media.example";
    const baja = "baja.example";
    const ausente = "ausente.example";
    const error = "error.example";
    const variantes: Variante[] = [alta, media, baja, ausente, error].map(
      (candidato) => ({ candidato, tecnica: "omision" }),
    );
    const dns = {
      ns: vi.fn(async (candidato: string) => {
        if (candidato === error) throw new Error("timeout");
        return candidato === ausente ? [] : ["ns.example"];
      }),
      a: vi.fn(async () => []),
      aaaa: vi.fn(async (candidato: string) =>
        candidato === media ? ["2001:db8::1"] : [],
      ),
      mx: vi.fn(async (candidato: string) =>
        candidato === alta ? [{ exchange: "mx.example" }] : [{ exchange: "." }],
      ),
    };
    expect(await evaluarParecidos(variantes, dns)).toMatchObject([
      { estado: "activo", riesgo: "alto" },
      { estado: "activo", riesgo: "medio" },
      { estado: "activo", riesgo: "bajo" },
      { estado: "ausente" },
      { estado: "sin_datos" },
    ]);
    for (const consultar of [dns.a, dns.aaaa, dns.mx])
      expect(consultar).toHaveBeenCalledTimes(3);
  });
});
