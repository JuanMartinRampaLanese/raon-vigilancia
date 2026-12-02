import { cache } from "react";
import { cookies } from "next/headers";
import { clienteAuth } from "./auth";

export async function authServidor() {
  const almacen = await cookies();
  return clienteAuth({
    getAll: () => almacen.getAll(),
    setAll(cambios) {
      try {
        for (const { name, value, options } of cambios)
          almacen.set(name, value, options);
      } catch {
        // El proxy escribe las cookies al renovar una sesión de una página.
      }
    },
  });
}

export async function tokenAdmin(auth: {
  auth: {
    getUser(): PromiseLike<{
      data: { user: { id: string } | null };
      error: unknown;
    }>;
    getSession(): PromiseLike<{
      data: { session: { user: { id: string }; access_token: string } | null };
    }>;
  };
  rpc(nombre: "es_admin"): PromiseLike<{ data: unknown; error: unknown }>;
}) {
  const {
    data: { user },
    error,
  } = await auth.auth.getUser();
  if (error || !user) return null;
  const acceso = await auth.rpc("es_admin");
  if (acceso.error || acceso.data !== true) return null;
  // getUser ya verificó el token con Auth. Se usa el token de esa misma sesión para RLS.
  const sesion = await auth.auth.getSession();
  return sesion.data.session?.user.id === user.id
    ? sesion.data.session.access_token
    : null;
}

export const sesionAdmin = cache(async () => tokenAdmin(await authServidor()));
