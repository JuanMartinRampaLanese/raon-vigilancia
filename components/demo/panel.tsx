"use client";

import Link from "next/link";
import { fechaCorta, nombreMes, sumarDias, hoy } from "@/lib/fechas";
import { alertaAbierta, ultimaRevision } from "@/lib/demo/vistas";
import { Cabecera, Caja, EstadoVisible, Icono, Vacio } from "./elementos";
import { useDemo } from "./marco";

export function Panel() {
  const { estado } = useDemo();
  const { datos } = estado;
  const activos = new Set(
    datos.clientes.filter(({ activo }) => activo).map(({ id }) => id),
  );
  const inicioSemana = sumarDias(estado.fecha, -6);
  const semana = datos.alertas.filter(
    (alerta) =>
      alerta.tipo !== "bienvenida" &&
      alerta.estado !== "descartada" &&
      hoy(alerta.creadaEl) >= inicioSemana &&
      hoy(alerta.creadaEl) <= estado.fecha,
  ).length;
  const [anio, mes] = estado.fecha.split("-").map(Number);
  const proximo = new Date(Date.UTC(anio, mes, 1)).toISOString().slice(0, 10);
  const serie = [
    ["Clientes", activos.size],
    [
      "Dominios vigilados",
      datos.dominios.filter(
        (dominio) => dominio.activo && activos.has(dominio.clienteId),
      ).length,
    ],
    ["Alertas de la semana", semana],
  ] as const;
  return (
    <>
      <Cabecera
        titulo="Panel de vigilancia"
        descripcion="Estado de los dominios, cambios recientes y próximos informes."
        acciones={
          <Link href="/clientes/nuevo" className="boton principal">
            <Icono tipo="mas" /> Agregar cliente
          </Link>
        }
      />
      <dl className="metricas">
        {serie.map(([etiqueta, valor]) => (
          <div key={etiqueta}>
            <dt>{etiqueta}</dt>
            <dd>{valor}</dd>
          </div>
        ))}
      </dl>
      <Caja titulo="Clientes">
        <div className="panel-columnas" aria-hidden="true">
          <span>Cliente</span>
          <span>Dominios</span>
          <span>Alertas abiertas</span>
          <span>Última revisión</span>
          <span>Próximo informe</span>
        </div>
        {datos.clientes.length === 0 && (
          <Vacio>Agregá el primer cliente para empezar.</Vacio>
        )}
        <ul className="filas-clientes" role="list">
          {datos.clientes.map((cliente) => {
            const dominios = datos.dominios.filter(
              ({ clienteId }) => clienteId === cliente.id,
            );
            const ids = new Set(dominios.map(({ id }) => id));
            const abiertas = datos.alertas.filter(
              (alerta) =>
                ids.has(alerta.dominioId) &&
                alertaAbierta(alerta, estado.resueltas),
            ).length;
            const ultima = datos.revisiones
              .filter(({ dominioId }) => ids.has(dominioId))
              .map(({ fecha }) => fecha)
              .sort()
              .at(-1);
            return (
              <li className="fila-cliente" key={cliente.id}>
                <div className="identidad">
                  <span className="inicial" aria-hidden="true">
                    {cliente.nombre.slice(0, 1)}
                  </span>
                  <div>
                    <Link
                      href={`/clientes/${cliente.id}`}
                      className="nombre-cliente"
                    >
                      {cliente.nombre}
                    </Link>
                    <p>{cliente.contacto}</p>
                  </div>
                </div>
                <ul className="dominios-lista" role="list">
                  {dominios.map((dominio) => (
                    <li key={dominio.id}>
                      <span>{dominio.dominio}</span>
                      <EstadoVisible
                        estado={
                          ultimaRevision(datos.revisiones, dominio.id)
                            ?.general ?? "sin_datos"
                        }
                      />
                      {!dominio.activo && <small>Pausado</small>}
                    </li>
                  ))}
                </ul>
                <div className="dato-fila">
                  <small>Alertas abiertas</small>
                  <span>
                    {abiertas === 1
                      ? "1 abierta"
                      : abiertas
                        ? `${abiertas} abiertas`
                        : "Sin alertas"}
                  </span>
                </div>
                <div className="dato-fila">
                  <small>Última revisión</small>
                  <span>{ultima ? fechaCorta(ultima) : "Pendiente"}</span>
                </div>
                <div className="dato-fila">
                  <small>Próximo informe</small>
                  <span>
                    {cliente.activo
                      ? `1 de ${nombreMes(proximo.slice(0, 7))}`
                      : "En pausa"}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      </Caja>
    </>
  );
}
