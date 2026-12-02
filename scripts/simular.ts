import { parseArgs } from "node:util";
import { simularEscenario } from "@/lib/simulacion";

try {
  const { values } = parseArgs({ options: { escenario: { type: "string" } } });
  if (!values.escenario)
    throw new Error(
      "Usá npm run simular -- --escenario test-data/escenarios/noviembre.json.",
    );
  const { dias, correos } = await simularEscenario(values.escenario);
  for (const dia of dias) {
    console.log(`Día ${dia.dia} (${dia.fecha})`);
    for (const [texto, eventos] of [
      ["Creada", dia.creadas],
      ["Confirmada", dia.confirmadas],
      ["Descartada", dia.descartadas],
      ["En espera", dia.espera],
    ] as const) {
      for (const evento of eventos) console.log(`  ${texto} — ${evento}`);
    }
    for (const { correo } of correos.filter(
      ({ fecha }) => fecha && fechaLocal(fecha) === dia.fecha,
    )) {
      console.log(
        `  Mail simulado a ${correo.para.join(", ")} — ${correo.asunto}`,
      );
    }
  }
  for (const { correo } of correos.filter(({ clave }) =>
    clave.startsWith("informe:"),
  )) {
    console.log(
      `\n${correo.asunto} · ${correo.para.join(", ")}\n${correo.texto}`,
    );
  }
} catch (error) {
  console.error(
    error instanceof Error ? error.message : "No se pudo simular el escenario.",
  );
  process.exitCode = 1;
}

function fechaLocal(fecha: string) {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "America/Montevideo",
  }).format(new Date(fecha));
}
