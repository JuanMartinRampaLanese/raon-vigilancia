"use client";

import Link from "next/link";
import { useState } from "react";
import { repetirMesDemo, seguirEscenario } from "@/lib/demo/acciones";
import { CONFIG_DEMO } from "@/lib/demo/modelo";
import {
  destinosAlerta,
  estadosAlerta,
  filtrarAlertas,
  tiposAlerta,
  type FiltrosAlerta,
} from "@/lib/demo/vistas";
import { fechaCorta, hora, hoy } from "@/lib/fechas";
import type { Alerta } from "@/lib/modelo";
import { Cabecera, Caja, Icono, Vacio } from "./elementos";
import { useDemo } from "./marco";

const sinFiltros = { tipo: "", destino: "", estado: "", cliente: "" };
const etapas = { ...estadosAlerta, resuelta: "Resuelta" };

function ListaAlertas({
  alertas,
  resolver = false,
}: {
  alertas: Alerta[];
  resolver?: boolean;
}) {
  const { estado, operar, listo, ocupado, ejecutar, configuracion } = useDemo();
  const { datos, resueltas } = estado;
  if (!alertas.length) return <Vacio>No hay alertas para mostrar.</Vacio>;
  return (
    <ul className="lista-alertas" role="list">
      {alertas.map((alerta) => {
        const dominio = datos.dominios.find(
          ({ id }) => id === alerta.dominioId,
        );
        const resuelta = resueltas.includes(alerta.id);
        return (
          <li key={alerta.id}>
            <div className="alerta-fecha">
              <time dateTime={alerta.creadaEl}>
                {fechaCorta(alerta.creadaEl)}
              </time>
              <small>{hora(alerta.creadaEl)}</small>
            </div>
            <div>
              <div className="alerta-titulo">
                <strong>{tiposAlerta[alerta.tipo]}</strong>
                {dominio && (
                  <Link
                    className="enlace"
                    href={`/clientes/${dominio.clienteId}#dominio-${dominio.id}`}
                  >
                    {dominio.dominio}
                  </Link>
                )}
              </div>
              <p>{alerta.mensaje}</p>
              <small>{destinosAlerta[alerta.destino]}</small>
            </div>
            <div className="estado-alerta">
              <span className="pildora">
                {resuelta ? "Resuelta" : estadosAlerta[alerta.estado]}
              </span>
              {!resuelta && resolver && alerta.destino === "raon" && (
                <button
                  className="boton secundario"
                  type="button"
                  disabled={!listo || ocupado}
                  onClick={() =>
                    configuracion
                      ? ejecutar({ tipo: "resolver", id: alerta.id })
                      : operar((almacen) =>
                          almacen.actualizarDemo((demo) => {
                            if (!demo.resueltas.includes(alerta.id))
                              demo.resueltas.push(alerta.id);
                          }),
                        )
                  }
                >
                  Marcar como resuelta
                </button>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function Alertas() {
  const { estado } = useDemo();
  const [filtros, poner] = useState<FiltrosAlerta>(sinFiltros);
  const alertas = filtrarAlertas(estado.datos, filtros, estado.resueltas);
  const campos = [
    ["tipo", "Tipo", Object.entries(tiposAlerta)],
    ["destino", "Destino", Object.entries(destinosAlerta)],
    ["estado", "Estado", Object.entries(etapas)],
    [
      "cliente",
      "Cliente",
      estado.datos.clientes.map(({ id, nombre }) => [id, nombre]),
    ],
  ] as const;
  return (
    <>
      <Cabecera
        titulo="Alertas"
        descripcion="Revisá los cambios detectados y marcá los avisos internos que ya resolviste."
      />
      <div className="filtros" aria-label="Filtros de alertas">
        {campos.map(([id, titulo, opciones]) => (
          <label key={id}>
            {titulo}
            <select
              value={filtros[id]}
              onChange={(evento) =>
                poner({ ...filtros, [id]: evento.target.value })
              }
            >
              <option value="">Cualquiera</option>
              {opciones.map(([valor, nombre]) => (
                <option key={valor} value={valor}>
                  {nombre}
                </option>
              ))}
            </select>
          </label>
        ))}
        {Object.values(filtros).some(Boolean) && (
          <button
            type="button"
            className="boton discreto"
            onClick={() => poner(sinFiltros)}
          >
            Limpiar filtros
          </button>
        )}
      </div>
      <Caja
        titulo="Historial de alertas"
        acciones={
          <span className="contador" role="status">
            {alertas.length}
          </span>
        }
      >
        <ListaAlertas alertas={alertas} resolver />
      </Caja>
    </>
  );
}

export function Simular() {
  const { estado, operar, listo, ocupado, muestra } = useDemo();
  const { paso, avances, datos } = estado;
  const terminado = paso === avances.length;
  const anterior = avances[paso - 1];
  const nuevos = new Set(anterior?.cambios.alertas.map(({ id }) => id));
  const claves = new Set(anterior?.nuevosCorreos);
  const alertas = anterior
    ? datos.alertas.filter(
        ({ id, creadaEl }) => nuevos.has(id) || hoy(creadaEl) === estado.fecha,
      )
    : [];
  const correos = anterior
    ? datos.envios.filter(
        ({ clave, creadoEl }) =>
          claves.has(clave) || hoy(creadoEl) === estado.fecha,
      )
    : [];

  return (
    <>
      <Cabecera
        titulo="Simulación"
        descripcion="Avanzá el reloj de la demo y mirá qué pasó en cada corrida."
      />
      <section className="control-simulacion" aria-label="Reloj de simulación">
        <div>
          <p>Fecha simulada</p>
          <strong>{fechaCorta(estado.fecha)}</strong>
          <small>
            Día {paso} de {avances.length}
          </small>
        </div>
        <div className="acciones">
          <button
            type="button"
            className="boton principal"
            disabled={ocupado || !listo || terminado}
            onClick={() =>
              operar((almacen) => seguirEscenario(almacen, muestra))
            }
          >
            {terminado ? (
              "Terminó el mes de ejemplo"
            ) : (
              <>
                Avanzar un día <Icono tipo="flecha" />
              </>
            )}
          </button>
          <button
            type="button"
            className="boton secundario"
            disabled={!listo || ocupado || paso === 0}
            onClick={() =>
              operar((almacen) => almacen.actualizarDemo(repetirMesDemo))
            }
          >
            Repetir el mes desde el día 1
          </button>
          <button
            type="button"
            className="boton secundario"
            disabled={!listo || ocupado}
            onClick={() => operar((almacen) => almacen.reiniciar())}
          >
            Volver al inicio
          </button>
        </div>
      </section>
      <p className="sr-only" role="status">
        {paso
          ? `Día ${paso}: ${alertas.length} ${alertas.length === 1 ? "alerta" : "alertas"} y ${correos.length} ${correos.length === 1 ? "mail simulado" : "mails simulados"}.`
          : "Simulación al inicio."}
      </p>
      <Caja titulo="Alertas del día">
        {anterior ? (
          <ListaAlertas alertas={alertas} />
        ) : (
          <Vacio>Avanzá un día para ver los cambios del escenario.</Vacio>
        )}
      </Caja>
      <Caja titulo="Mails del día">
        {correos.length ? (
          correos.map((envio) => (
            <details className="detalle" key={envio.clave}>
              <summary>
                {envio.asunto}
                <Icono tipo="abrir" />
              </summary>
              <div className="vista-correo">
                <p>
                  Para {envio.para.join(", ")} ·{" "}
                  {envio.estado === "en_espera" ? "En espera" : "Simulado"}
                </p>
                <pre>{envio.correo.texto}</pre>
              </div>
            </details>
          ))
        ) : (
          <Vacio>
            {anterior
              ? "Ese día no salieron mails."
              : "Los mails simulados se van a mostrar acá."}
          </Vacio>
        )}
      </Caja>
    </>
  );
}

const tareas = [
  ["revisar", "Revisar dominios"],
  ["parecidos", "Buscar parecidos"],
  ["informe", "Preparar informe mensual"],
] as const;

export function Configuracion() {
  const { estado, configuracion } = useDemo();
  const correo = configuracion?.correo ?? CONFIG_DEMO;
  return (
    <>
      <Cabecera
        titulo="Configuración"
        descripcion="Consultá los parámetros de envío y el estado de las corridas."
      />
      <Caja titulo="Envíos">
        <dl className="datos-config">
          <div>
            <dt>Remitente</dt>
            <dd>{correo.desde}</dd>
          </div>
          <div>
            <dt>Mail de RAON y copia de avisos</dt>
            <dd>{correo.raon}</dd>
          </div>
          <div>
            <dt>Horario para clientes</dt>
            <dd>08:00 a 20:00 · Montevideo</dd>
          </div>
          <div>
            <dt>Dominios por corrida</dt>
            <dd>
              {configuracion?.maxDominios ?? CONFIG_DEMO.dominiosPorCorrida}
            </dd>
          </div>
          {configuracion && (
            <div>
              <dt>Modo prueba</dt>
              <dd>{configuracion.correo.emailPrueba ?? "Desactivado"}</dd>
            </div>
          )}
        </dl>
      </Caja>
      <Caja titulo="Tareas programadas">
        <dl className="datos-config tareas">
          {tareas.map(([id, titulo]) => {
            const corrida = estado.corridas[id];
            return (
              <div key={id}>
                <dt>{titulo}</dt>
                <dd>
                  {corrida ? (
                    <>
                      <time dateTime={corrida.fecha}>
                        {fechaCorta(corrida.fecha)} a las {hora(corrida.fecha)}
                      </time>
                      <small>
                        {corrida.dominios}{" "}
                        {corrida.dominios === 1 ? "dominio" : "dominios"} ·{" "}
                        {corrida.errores}{" "}
                        {corrida.errores === 1 ? "error" : "errores"}
                        {corrida.enCurso ? " · Sin cierre registrado" : ""}
                      </small>
                    </>
                  ) : configuracion ? (
                    "Sin corridas registradas"
                  ) : (
                    "Sin corridas simuladas"
                  )}
                </dd>
              </div>
            );
          })}
        </dl>
      </Caja>
    </>
  );
}
