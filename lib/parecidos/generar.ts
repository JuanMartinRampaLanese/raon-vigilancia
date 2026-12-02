import { domainToASCII, domainToUnicode } from "node:url";
import { parse } from "tldts";

const TERMINACIONES = [
  "uy",
  "com.uy",
  "com",
  "net",
  "org",
  "com.ar",
  "net.uy",
  "org.uy",
];
const HOMOGLIFOS = [
  ["m", "rn"],
  ["l", "1"],
  ["o", "0"],
  ["i", "l"],
  ["e", "3"],
  ["a", "4"],
  ["s", "5"],
  ["w", "vv"],
];
const TECLADO = ["qwertyuiop", "asdfghjklñ", "zxcvbnm"];
const AGREGADOS = ["-uy", "uy", "online", "web", "mail", "soporte"];
export const MAX_VARIANTES = 300;
export type Tecnica =
  | "otra_terminacion"
  | "omision"
  | "repeticion"
  | "transposicion"
  | "homoglifo"
  | "tecla_vecina"
  | "guion"
  | "agregado";
export interface Variante {
  candidato: string;
  tecnica: Tecnica;
}

function vecinas(letra: string) {
  const fila = TECLADO.findIndex((teclas) => teclas.includes(letra));
  if (fila < 0) return [];
  const columna = TECLADO[fila].indexOf(letra);
  return TECLADO.flatMap((teclas, y) =>
    [...teclas].filter(
      (tecla, x) =>
        tecla !== letra &&
        Math.abs(y - fila) <= 1 &&
        Math.abs(x - columna) <= 1,
    ),
  );
}

export function generarVariantes(dominio: string): Variante[] {
  const original = domainToASCII(dominio.toLowerCase().replace(/\.$/, ""));
  const {
    domain: registrable,
    domainWithoutSuffix,
    publicSuffix,
  } = parse(original);
  const etiquetaValida = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
  if (
    !registrable ||
    !domainWithoutSuffix ||
    !publicSuffix ||
    !original.split(".").every((parte) => etiquetaValida.test(parte))
  )
    return [];
  const etiqueta = domainToUnicode(domainWithoutSuffix);
  const letras = [...etiqueta];
  const variantes = new Map<string, Variante>();
  const agregar = (
    texto: string,
    tecnica: Tecnica,
    terminaciones = [publicSuffix, "com"],
  ) => {
    const ascii = domainToASCII(texto);
    if (!etiquetaValida.test(ascii)) return;
    for (const fin of terminaciones) {
      const candidato = `${ascii}.${fin}`;
      if (variantes.size >= MAX_VARIANTES) return;
      if (
        candidato !== original &&
        candidato !== registrable &&
        !variantes.has(candidato)
      ) {
        variantes.set(candidato, { candidato, tecnica });
      }
    }
  };
  const reemplazar = (i: number, n: number, texto: string) =>
    [...letras.slice(0, i), texto, ...letras.slice(i + n)].join("");

  agregar(etiqueta, "otra_terminacion", TERMINACIONES);
  if (letras.length > 4) {
    for (const indice of letras.keys())
      agregar(reemplazar(indice, 1, ""), "omision");
  }
  letras.forEach((letra, i) =>
    agregar(reemplazar(i, 1, letra + letra), "repeticion"),
  );
  for (let i = 0; i < letras.length - 1; i++) {
    agregar(reemplazar(i, 2, letras[i + 1] + letras[i]), "transposicion");
  }
  for (const par of HOMOGLIFOS) {
    for (const [antes, despues] of [par, [...par].reverse()]) {
      for (const i of letras.keys()) {
        if (letras.slice(i, i + antes.length).join("") === antes)
          agregar(reemplazar(i, antes.length, despues), "homoglifo");
      }
    }
  }
  letras.forEach((letra, i) => {
    for (const vecina of vecinas(letra))
      agregar(reemplazar(i, 1, vecina), "tecla_vecina");
  });
  for (let i = 1; i < letras.length; i++)
    agregar(reemplazar(i, 0, "-"), "guion");
  agregar(etiqueta.replaceAll("-", ""), "guion");
  agregar(etiqueta + "-uy", "guion");
  for (const texto of AGREGADOS) {
    agregar(
      texto.replace(/^-/, "") + (texto.startsWith("-") ? "-" : "") + etiqueta,
      "agregado",
    );
    agregar(etiqueta + texto, "agregado");
  }
  return [...variantes.values()];
}
