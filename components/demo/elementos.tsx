import Link from "next/link";
import type { ReactNode } from "react";
import type { Estado } from "@/lib/chequeo/modelo";
import { fechaCorta } from "@/lib/fechas";
import type { lineaDeTiempo } from "@/lib/demo/vistas";

export const etiquetasEstado: Record<Estado, string> = {
  bien: "Bien",
  revisar: "Revisar",
  riesgo: "Riesgo",
  sin_datos: "Sin datos",
};

export function IconoEstado({ estado }: { estado: Estado }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      {estado === "bien" ? (
        <path d="m5 12 4 4 10-10" />
      ) : estado === "sin_datos" ? (
        <>
          <circle cx="12" cy="12" r="8" />
          <path d="M8 12h8" />
        </>
      ) : (
        <>
          <path d="M12 3 3 20h18L12 3Z" />
          <path d="M12 9v5m0 3v.01" />
        </>
      )}
    </svg>
  );
}

const trazos = {
  panel: "M4 4h16v16H4zM4 9h16M9 9v11",
  alertas: "M18 8a6 6 0 00-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 12a2 2 0 004 0",
  simular: "m9 5 11 7-11 7V5ZM4 5v14",
  configuracion: "M4 6h16M4 12h16M4 18h16M8 4v4m8 2v4m-6 2v4",
  flecha: "M4 12h15m-6-6 6 6-6 6",
  mas: "M12 5v14M5 12h14",
  marca: "M12 3 20 6v5c0 5-4 8-8 10-4-2-8-5-8-10V6l8-3Zm-3 9 2 2 4-4",
  volver: "M20 12H5m6 6-6-6 6-6",
  abrir: "M6 9l6 6 6-6",
  dominio: "M4 5h16v14H4zM4 9h16m-13-2h.01m3 0h.01",
} as const;

export function Icono({ tipo }: { tipo: keyof typeof trazos }) {
  return (
    <svg className="icono" viewBox="0 0 24 24" aria-hidden="true">
      <path d={trazos[tipo]} />
    </svg>
  );
}

export function Marca() {
  return (
    <Link href="/" className="marca" aria-label="Vigilancia RAON, inicio">
      <span className="marca-icono">
        <Icono tipo="marca" />
      </span>
      <span>
        RAON<small>Vigilancia</small>
      </span>
    </Link>
  );
}

export function EstadoVisible({ estado }: { estado: Estado }) {
  return (
    <span className={`estado estado--${estado}`}>
      <IconoEstado estado={estado} />
      {etiquetasEstado[estado]}
    </span>
  );
}

export function Cabecera({
  titulo,
  descripcion,
  acciones,
  anterior,
}: {
  titulo: string;
  descripcion?: string;
  acciones?: ReactNode;
  anterior?: ReactNode;
}) {
  return (
    <header className="cabecera-pagina" data-enter>
      {anterior}
      <div className="cabecera-fila">
        <div>
          <h1>{titulo}</h1>
          {descripcion && <p>{descripcion}</p>}
        </div>
        {acciones && <div className="acciones">{acciones}</div>}
      </div>
    </header>
  );
}

export function Caja({
  titulo,
  children,
  acciones,
  id,
}: {
  titulo: string;
  children: ReactNode;
  acciones?: ReactNode;
  id?: string;
}) {
  return (
    <section className="caja" id={id}>
      <div className="caja-titulo">
        <h2>{titulo}</h2>
        {acciones}
      </div>
      {children}
    </section>
  );
}

export function LineaTiempo({
  dias,
  nombre,
  compacta = false,
}: {
  dias: ReturnType<typeof lineaDeTiempo>;
  nombre: string;
  compacta?: boolean;
}) {
  return (
    <figure
      className={compacta ? "linea compacta" : "linea"}
      aria-label={`Últimos 30 días de ${nombre}`}
    >
      <ol className="linea-dias" role="list">
        {dias.map((dia) => {
          const texto = `${fechaCorta(dia.dia)} · ${etiquetasEstado[dia.estado]}${dia.alertas.length ? ` · ${dia.alertas.join(" ")}` : ""}`;
          return (
            <li
              key={dia.dia}
              className={`linea-dia estado--${dia.estado}${dia.alertas.length ? " con-alerta" : ""}`}
              title={texto}
            >
              <span className="sr-only">{texto}</span>
            </li>
          );
        })}
      </ol>
      {!compacta && (
        <>
          <div className="linea-fechas">
            <time dateTime={dias[0].dia}>{fechaCorta(dias[0].dia)}</time>
            <time dateTime={dias.at(-1)?.dia}>
              {fechaCorta(dias.at(-1)!.dia)}
            </time>
          </div>
          <div className="leyenda">
            {(["bien", "revisar", "riesgo", "sin_datos"] as const).map(
              (estado) => (
                <EstadoVisible estado={estado} key={estado} />
              ),
            )}
            <span>
              <i className="marca-alerta" /> Día con alerta
            </span>
          </div>
        </>
      )}
    </figure>
  );
}

export function Vacio({ children }: { children: ReactNode }) {
  return <p className="vacio">{children}</p>;
}
