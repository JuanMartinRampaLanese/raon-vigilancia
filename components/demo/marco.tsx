"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { almacenLocal } from "@/lib/almacen/local";
import type { DemoEstado } from "@/lib/demo/modelo";
import type { Informe } from "@/lib/chequeo/modelo";
import type { ConfigCorreo } from "@/lib/correos";
import { ejecutarProduccion } from "@/app/(demo)/produccion";
import { salir } from "@/app/entrar/acciones";
import { Icono, Marca } from "./elementos";

type Tienda = ReturnType<typeof almacenLocal>;
type Configuracion = { correo: ConfigCorreo; maxDominios: number };
interface Contexto {
  estado: DemoEstado;
  listo: boolean;
  ocupado: boolean;
  mensaje: string;
  muestra?: Informe;
  configuracion?: Configuracion;
  ejecutar: (
    entrada: unknown,
  ) => Promise<Awaited<ReturnType<typeof ejecutarProduccion>> | undefined>;
  operar: <T>(
    accion: (almacen: Tienda) => T | Promise<T>,
  ) => Promise<T | undefined>;
}
const DemoContext = createContext<Contexto | null>(null);

export function DemoProvider({
  inicial,
  configuracion,
  children,
}: {
  inicial: DemoEstado;
  configuracion?: Configuracion;
  children: ReactNode;
}) {
  const base = useRef(inicial);
  const almacen = useRef<Tienda | null>(null);
  const enCurso = useRef(false);
  const [estado, setEstado] = useState(inicial);
  const [listo, setListo] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [mensaje, setMensaje] = useState("");
  useEffect(() => {
    if (configuracion) return;
    const inicio = window.setTimeout(() => {
      almacen.current = almacenLocal(base.current, () => window.localStorage);
      setEstado(almacen.current.leerDemo());
      setListo(true);
    }, 0);
    return () => window.clearTimeout(inicio);
  }, [configuracion]);

  async function ejecutar(entrada: unknown) {
    if (!configuracion || enCurso.current) return;
    enCurso.current = true;
    setOcupado(true);
    setMensaje("");
    try {
      const resultado = await ejecutarProduccion(entrada);
      if (resultado.error) setMensaje(resultado.error);
      return resultado;
    } catch {
      setMensaje("No pudimos completar la operación.");
      return { error: "No pudimos completar la operación." };
    } finally {
      enCurso.current = false;
      setOcupado(false);
    }
  }

  async function operar<T>(accion: (almacen: Tienda) => T | Promise<T>) {
    const actual = almacen.current;
    if (!actual || enCurso.current) return;
    enCurso.current = true;
    setOcupado(true);
    setMensaje("");
    try {
      return await accion(actual);
    } catch (error) {
      setMensaje(
        error instanceof Error
          ? error.message
          : "No pudimos completar la acción.",
      );
    } finally {
      setEstado(actual.leerDemo());
      enCurso.current = false;
      setOcupado(false);
    }
  }
  return (
    <DemoContext.Provider
      value={{
        estado: configuracion ? inicial : estado,
        listo: Boolean(configuracion) || listo,
        ocupado,
        mensaje,
        operar,
        ejecutar,
        configuracion,
        muestra: inicial.datos.revisiones[0]?.informe,
      }}
    >
      {children}
    </DemoContext.Provider>
  );
}

export function useDemo() {
  const demo = useContext(DemoContext);
  if (!demo) throw new Error("La pantalla debe estar dentro de la demo.");
  return demo;
}

const secciones = [
  { href: "/panel", texto: "Panel", icono: "panel" },
  { href: "/alertas", texto: "Alertas", icono: "alertas" },
  { href: "/simular", texto: "Simular", icono: "simular" },
  { href: "/configuracion", texto: "Configuración", icono: "configuracion" },
] as const;

export function MarcoDemo({ children }: { children: ReactNode }) {
  const ruta = usePathname();
  const { mensaje, configuracion } = useDemo();
  return (
    <div className="marco">
      <div className="banner-demo">
        <Icono tipo="marca" />{" "}
        {configuracion ? "Panel de RAON" : "Demo con datos inventados"}
      </div>
      <aside className="barra">
        <Marca />
        <nav aria-label="Menú principal">
          {secciones
            .filter(({ href }) => !configuracion || href !== "/simular")
            .map(({ href, icono, texto }) => {
              const actual =
                ruta === href ||
                (href === "/panel" && ruta.startsWith("/clientes/"));
              return (
                <Link
                  key={href}
                  href={href}
                  aria-current={actual ? "page" : undefined}
                >
                  <Icono tipo={icono} />
                  <span>{texto}</span>
                </Link>
              );
            })}
          {configuracion && (
            <form action={salir}>
              <button className="salir-panel" type="submit">
                <Icono tipo="volver" /> Salir
              </button>
            </form>
          )}
        </nav>
        {!configuracion && (
          <Link href="/" className="volver-inicio">
            <Icono tipo="volver" /> Ir al inicio
          </Link>
        )}
      </aside>
      <main id="contenido" className="contenido">
        {mensaje && (
          <p role="alert" className="error campo-error">
            {mensaje}
          </p>
        )}
        {children}
      </main>
    </div>
  );
}
