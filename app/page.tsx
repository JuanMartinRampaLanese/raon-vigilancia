import Link from "next/link";
import { redirect } from "next/navigation";
import {
  Cabecera,
  EstadoVisible,
  Icono,
  LineaTiempo,
  Marca,
} from "@/components/demo/elementos";
import { modoDemo } from "@/lib/demo/modo";
import { obtenerPortada } from "@/lib/demo/portada";
import { sesionAdmin } from "@/lib/produccion/sesion";

export default async function Inicio() {
  if (!modoDemo()) redirect((await sesionAdmin()) ? "/panel" : "/entrar");
  const { dias, dominio, estado, fecha } = await obtenerPortada(new Date());
  return (
    <div className="portada">
      <header className="portada-top">
        <div className="ancho-portada">
          <Marca />
        </div>
      </header>
      <main id="contenido" className="ancho-portada portada-hero">
        <div>
          <Cabecera titulo="Vigilancia de dominio y correo" />
          <p>
            Revisamos tu dominio todos los días y te avisamos cuando algo
            cambia.
          </p>
          <Link className="boton principal" href="/panel" prefetch={false}>
            Ver la demo <Icono tipo="flecha" />
          </Link>
        </div>
        <section
          className="anticipo"
          aria-label="Vista previa de la vigilancia de un dominio"
        >
          <div className="anticipo-top">
            <Icono tipo="dominio" />
            <span>Vigilancia del dominio</span>
            <span className="indicador" />
          </div>
          <div className="anticipo-contenido">
            <div className="anticipo-dominio">
              <h2>{dominio}</h2>
              <EstadoVisible estado={estado} />
            </div>
            <h3>Últimos 30 días</h3>
            <LineaTiempo dias={dias} nombre={dominio} />
          </div>
          <div className="anticipo-pie">
            <span>Datos de ejemplo</span>
            <span>Última revisión · {fecha}</span>
          </div>
        </section>
      </main>
    </div>
  );
}
