import { parseArgs } from "node:util";
import { normalizar } from "@/lib/chequeo/dominio";
import { dnsNode } from "@/lib/parecidos/dns-node";
import { evaluarParecidos } from "@/lib/parecidos/evaluar";
import { generarVariantes } from "@/lib/parecidos/generar";
import { plazo, relojSistema } from "@/lib/tareas/plazo";

try {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { "sin-red": { type: "boolean" } },
  });
  if (positionals.length !== 1)
    throw new Error("Usá npm run parecidos -- empresa.com.uy [--sin-red].");
  const resultado = normalizar(positionals[0]);
  if (!resultado.ok) throw new Error(resultado.error.mensaje);
  const variantes = generarVariantes(resultado.valor.dominio);
  if (values["sin-red"]) {
    for (const { candidato, tecnica } of variantes)
      console.log(`${candidato}\t${tecnica}`);
  } else {
    const limite = plazo(relojSistema, 25_000);
    try {
      let verificadas = 0;
      await limite.correr((signal) =>
        evaluarParecidos(variantes, dnsNode(signal), {
          signal,
          alEvaluar(evaluacion) {
            if (evaluacion.estado !== "sin_datos") verificadas++;
            if (evaluacion.estado === "activo")
              console.log(
                `${evaluacion.candidato}\t${evaluacion.riesgo}\t${evaluacion.tecnica}`,
              );
          },
        }),
      );
      console.log(
        `Variantes verificadas por DNS: ${verificadas} de ${variantes.length}.`,
      );
    } finally {
      limite.terminar();
    }
  }
} catch (error) {
  console.error(
    error instanceof Error
      ? error.message
      : "No se pudieron listar los dominios parecidos.",
  );
  process.exitCode = 1;
}
