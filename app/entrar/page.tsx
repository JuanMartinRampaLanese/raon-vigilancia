import { redirect } from "next/navigation";
import { z } from "zod";
import { Cabecera, Caja, Marca } from "@/components/demo/elementos";
import { modoDemo } from "@/lib/demo/modo";
import { sesionAdmin } from "@/lib/produccion/sesion";
import { pedirEnlace } from "./acciones";

export const metadata = { title: "Entrar" };

export default async function Entrar({
  searchParams,
}: {
  searchParams: Promise<{ estado?: string }>;
}) {
  if (modoDemo() || (await sesionAdmin())) redirect("/panel");
  const { data: estado } = z
    .enum(["enviado", "correo", "invalido"])
    .safeParse((await searchParams).estado);
  return (
    <>
      <header className="portada-top">
        <div className="ancho-portada">
          <Marca />
        </div>
      </header>
      <main id="contenido" className="contenido acceso">
        <Cabecera
          titulo="Entrar a Vigilancia"
          descripcion="Ingresá tu correo para recibir un enlace de acceso."
        />
        <Caja titulo="Acceso de RAON">
          <form action={pedirEnlace} className="formulario">
            {estado === "enviado" && (
              <p role="status">
                Si tu correo tiene acceso, vas a recibir un enlace para entrar.
              </p>
            )}
            {estado === "correo" && (
              <p role="alert" className="campo-error">
                Revisá el correo e intentalo de nuevo.
              </p>
            )}
            {estado === "invalido" && (
              <p role="alert" className="campo-error">
                El enlace no está disponible. Pedí uno nuevo.
              </p>
            )}
            <label>
              Correo
              <input
                type="email"
                name="email"
                required
                maxLength={254}
                autoComplete="email"
              />
            </label>
            <div className="acciones">
              <button className="boton principal" type="submit">
                Pedir enlace
              </button>
            </div>
          </form>
        </Caja>
      </main>
    </>
  );
}
