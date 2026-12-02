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
import { Icono, Marca } from "./elementos";

type Tienda = ReturnType<typeof almacenLocal>;
interface Contexto {
  estado: DemoEstado;
  listo: boolean;
  ocupado: boolean;
  mensaje: string;
  muestra?: Informe;
  operar: <T>(
    accion: (almacen: Tienda) => T | Promise<T>,
  ) => Promise<T | undefined>;
}
const DemoContext = createContext<Contexto | null>(null);

export function DemoProvider({
  inicial,
  children,
}: {
  inicial: DemoEstado;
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
    const inicio = window.setTimeout(() => {
      almacen.current = almacenLocal(base.current, () => window.localStorage);
      setEstado(almacen.current.leerDemo());
      setListo(true);
    }, 0);
    return () => window.clearTimeout(inicio);
  }, []);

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
        estado,
        listo,
        ocupado,
        mensaje,
        operar,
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
  const { mensaje } = useDemo();
  return (
    <div className="marco">
      <div className="banner-demo">
        <Icono tipo="marca" /> Demo con datos inventados
      </div>
      <aside className="barra">
        <Marca />
        <nav aria-label="Menú principal">
          {secciones.map(({ href, icono, texto }) => {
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
        </nav>
        <Link href="/" className="volver-inicio">
          <Icono tipo="volver" /> Ir al inicio
        </Link>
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
