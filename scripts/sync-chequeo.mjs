import { execFileSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const base = fileURLToPath(new URL("..", import.meta.url));
const repo = join(base, "..", "raon-chequeo-dominio");
const origen = join(repo, "lib");
const destino = join(base, "lib", "chequeo");
const entradas = [
  "dominio",
  "consultas",
  "evaluar",
  "informe",
  "textos",
  "modelo.ts",
];

function reescribir(carpeta) {
  for (const entrada of readdirSync(carpeta, { withFileTypes: true })) {
    const ruta = join(carpeta, entrada.name);
    if (entrada.isDirectory()) reescribir(ruta);
    else if (ruta.endsWith(".ts")) {
      const codigo = readFileSync(ruta, "utf8").replace(
        /(["'])@\/lib\//g,
        "$1@/lib/chequeo/",
      );
      writeFileSync(ruta, codigo);
    }
  }
}

function commitOrigen() {
  try {
    return execFileSync("git", ["-C", repo, "rev-parse", "HEAD"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  } catch {
    // En entornos restringidos Git puede fallar al cambiar de directorio.
    const git = join(repo, ".git");
    const head = readFileSync(join(git, "HEAD"), "utf8").trim();
    if (!head.startsWith("ref: ")) return head;
    const ref = head.slice(5);
    const ruta = join(git, ref);
    if (existsSync(ruta)) return readFileSync(ruta, "utf8").trim();
    return readFileSync(join(git, "packed-refs"), "utf8")
      .split(/\r?\n/)
      .find((linea) => linea.endsWith(" " + ref))
      ?.split(" ")[0];
  }
}

function sincronizar() {
  if (!existsSync(origen))
    throw new Error(
      "No se encontró ../raon-chequeo-dominio/lib. Ubicá el repositorio del chequeo junto a este proyecto.",
    );
  const commit = commitOrigen();
  if (!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(commit ?? ""))
    throw new Error("No se pudo determinar el commit del motor.");
  mkdirSync(dirname(destino), { recursive: true });
  const staging = mkdtempSync(join(dirname(destino), ".sync-chequeo-"));
  const copia = join(staging, "copia");
  const anterior = join(staging, "anterior");
  try {
    mkdirSync(copia);
    for (const entrada of entradas)
      cpSync(join(origen, entrada), join(copia, entrada), { recursive: true });
    reescribir(copia);
    writeFileSync(
      join(copia, "index.ts"),
      'export { dominioExiste, obtenerDatos, RedNode } from "./consultas";\nexport { normalizar } from "./dominio";\nexport { armarInforme, compararInformes } from "./informe";\n',
    );
    const fecha = new Intl.DateTimeFormat("sv-SE", {
      timeZone: "America/Montevideo",
    }).format(new Date());
    writeFileSync(
      join(copia, "ORIGEN.md"),
      "# Origen del motor\n\n- Repositorio `../raon-chequeo-dominio`\n- Commit `" +
        commit +
        "`\n- Fecha " +
        fecha +
        "\n",
    );
    if (existsSync(destino)) renameSync(destino, anterior);
    try {
      renameSync(copia, destino);
    } catch (error) {
      if (existsSync(anterior)) renameSync(anterior, destino);
      throw error;
    }
    console.log("Motor sincronizado desde " + commit);
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
}

try {
  sincronizar();
} catch (error) {
  console.error("No se pudo sincronizar el motor. " + error.message);
  process.exitCode = 1;
}
