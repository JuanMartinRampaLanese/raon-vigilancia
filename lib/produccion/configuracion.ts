import { z } from "zod";

const url = z
  .url({ protocol: /^https?$/ })
  .transform((valor) => valor.replace(/\/$/, ""));
const clave = z.string().min(1);
const correo = z
  .object({
    EMAIL_FROM: z.email(),
    EMAIL_RAON: z.email(),
    CHEQUEO_URL_PUBLICA: url,
    MODO_PRUEBA: z.enum(["true", "false"]).default("true"),
    EMAIL_PRUEBA: z.email().optional(),
    DOMINIOS_POR_CORRIDA: z.coerce.number().int().min(1).max(6).default(4),
  })
  .refine(
    (datos) => datos.MODO_PRUEBA === "false" || Boolean(datos.EMAIL_PRUEBA),
  );

function parametros<T extends z.ZodType>(
  schema: T,
  entrada: unknown,
): z.output<T> {
  const resultado = schema.safeParse(entrada);
  if (!resultado.success)
    throw new Error(
      "Falta configurar una variable de producción o su valor no es válido.",
    );
  return resultado.data;
}

export function configSupabasePublica() {
  return parametros(z.object({ url, clave }), {
    url: process.env.NEXT_PUBLIC_SUPABASE_URL,
    clave: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  });
}

export function claveDeServicio() {
  return parametros(clave, process.env.SUPABASE_SERVICE_ROLE_KEY);
}

export function urlAplicacion() {
  return parametros(url, process.env.URL_APP ?? process.env.URL);
}

export function configCorreoProduccion() {
  const datos = parametros(correo, process.env);
  return {
    correo: {
      desde: datos.EMAIL_FROM,
      raon: datos.EMAIL_RAON,
      chequeoUrl: datos.CHEQUEO_URL_PUBLICA,
      emailPrueba:
        datos.MODO_PRUEBA === "true" ? datos.EMAIL_PRUEBA : undefined,
    },
    maxDominios: datos.DOMINIOS_POR_CORRIDA,
  };
}

export function claveResend() {
  return parametros(clave, process.env.RESEND_API_KEY);
}
