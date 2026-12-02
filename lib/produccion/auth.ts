import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { configSupabasePublica } from "./configuracion";

export type CambiosCookies = {
  name: string;
  value: string;
  options: CookieOptions;
}[];

export function clienteAuth(cookies: {
  getAll: () => { name: string; value: string }[];
  setAll: (cambios: CambiosCookies, cabeceras?: Record<string, string>) => void;
}) {
  const { url, clave } = configSupabasePublica();
  return createServerClient(url, clave, {
    cookies,
    cookieOptions: {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
    },
  });
}
