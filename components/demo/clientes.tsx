"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { normalizarDominios } from "@/app/(demo)/acciones";
import {
  borrarCliente,
  mandarInformeDemo,
  revisarDemo,
  vistaInforme,
} from "@/lib/demo/acciones";
import { contactoDemo } from "@/lib/demo/validacion";
import {
  destinosAlerta,
  estadosAlerta,
  lineaDeTiempo,
  tiposAlerta,
  ultimaRevision,
} from "@/lib/demo/vistas";
import { TITULOS } from "@/lib/chequeo/textos";
import type { Informe } from "@/lib/chequeo/modelo";
import { fechaCorta, hora } from "@/lib/fechas";
import type { Cliente, Dominio } from "@/lib/modelo";
import {
  Cabecera,
  Caja,
  EstadoVisible,
  Icono,
  LineaTiempo,
  Vacio,
} from "./elementos";
import { useDemo } from "./marco";

function Volver() {
  return (
    <Link className="enlace volver" href="/panel">
      <Icono tipo="volver" /> Volver al panel
    </Link>
  );
}

type Contacto = Pick<
  Cliente,
  "nombre" | "contacto" | "emailsAviso" | "telefono" | "whatsappConsentimiento"
>;
function FormularioCliente({
  cliente,
  guardar,
}: {
  cliente?: Cliente;
  guardar: (
    contacto: Contacto,
    dominios: string[],
  ) => Promise<string | undefined>;
}) {
  const [error, setError] = useState("");
  const [campoError, setCampoError] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [confirmacion, setConfirmacion] = useState("");
  const { listo } = useDemo();

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const campos = new FormData(evento.currentTarget);
    const correos = String(campos.get("emailsAviso"))
      .split(/[\n,]/)
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean);
    const validar = contactoDemo.safeParse({
      nombre: campos.get("nombre"),
      contacto: campos.get("contacto"),
      emailsAviso: correos,
      telefono: campos.get("telefono") || undefined,
      whatsappConsentimiento: campos.has("whatsapp"),
    });
    setConfirmacion("");
    if (!validar.success) {
      const problema = validar.error.issues[0];
      setCampoError(String(problema.path[0]));
      setError(problema.message);
      return;
    }
    setError("");
    setCampoError("");
    setGuardando(true);
    try {
      const dominios = String(campos.get("dominios") ?? "")
        .split(/[\n,]/)
        .map((item) => item.trim())
        .filter(Boolean);
      const problema = await guardar(validar.data, dominios);
      if (problema) {
        setError(problema);
        setCampoError("dominios");
      } else if (cliente) setConfirmacion("Guardamos los datos del cliente.");
    } catch {
      setError("No pudimos guardar los cambios. Probá de nuevo.");
    } finally {
      setGuardando(false);
    }
  }

  const validacion = (campo: string) => ({
    "aria-invalid": campoError === campo ? true : undefined,
    "aria-describedby": campoError === campo ? "error-cliente" : undefined,
  });
  return (
    <form onSubmit={enviar} className="formulario" noValidate>
      {error && (
        <p role="alert" id="error-cliente" className="campo-error">
          {error}
        </p>
      )}
      <div className="campos-dobles">
        <label>
          Nombre del cliente
          <input
            required
            name="nombre"
            defaultValue={cliente?.nombre}
            autoComplete="organization"
            maxLength={120}
            {...validacion("nombre")}
          />
        </label>
        <label>
          Nombre de contacto
          <input
            required
            name="contacto"
            defaultValue={cliente?.contacto}
            autoComplete="name"
            maxLength={120}
            {...validacion("contacto")}
          />
        </label>
        <label>
          Mails de aviso
          <textarea
            name="emailsAviso"
            rows={cliente ? 2 : 3}
            required
            defaultValue={cliente?.emailsAviso.join("\n")}
            {...validacion("emailsAviso")}
          />
          <small>Ingresá entre uno y tres, uno por línea.</small>
        </label>
        <div className="columna-campos">
          <label>
            Teléfono <span>(opcional)</span>
            <input
              name="telefono"
              type="tel"
              autoComplete="tel"
              defaultValue={cliente?.telefono}
              maxLength={35}
              {...validacion("telefono")}
            />
          </label>
          <label className="casilla">
            <input
              name="whatsapp"
              type="checkbox"
              defaultChecked={cliente?.whatsappConsentimiento}
            />{" "}
            Acepta recibir avisos por WhatsApp
          </label>
        </div>
      </div>
      {!cliente && (
        <label>
          Dominios a vigilar
          <textarea
            name="dominios"
            rows={3}
            required
            placeholder="estudio.example"
            {...validacion("dominios")}
          />
          <small>Ingresá un dominio por línea.</small>
        </label>
      )}
      <div className="acciones">
        <button
          type="submit"
          className="boton principal"
          disabled={!listo || guardando}
        >
          {guardando
            ? "Guardando…"
            : cliente
              ? "Guardar cambios"
              : "Guardar cliente"}
        </button>
        {!cliente && (
          <Link href="/panel" className="boton secundario">
            Cancelar
          </Link>
        )}
      </div>
      <p role="status" className="mensaje">
        {confirmacion}
      </p>
    </form>
  );
}

export function NuevoCliente() {
  const { operar, ejecutar, configuracion } = useDemo();
  const router = useRouter();
  return (
    <>
      <Cabecera
        titulo="Nuevo cliente"
        descripcion="Agregá el contacto y los dominios que querés vigilar."
        anterior={<Volver />}
      />
      <Caja titulo="Datos del cliente">
        <FormularioCliente
          guardar={async (contacto, entradas) => {
            if (configuracion) {
              const resultado = await ejecutar({
                tipo: "alta",
                contacto,
                dominios: entradas,
              });
              if (!resultado?.id)
                return resultado?.error ?? "No pudimos guardar el cliente.";
              router.push(`/clientes/${resultado.id}`);
              return;
            }
            const respuesta = await normalizarDominios(entradas);
            if ("error" in respuesta) return respuesta.error;
            const resultado = await operar((almacen) =>
              almacen.actualizarDemo((estado) => {
                const existentes = new Set(
                  estado.datos.dominios.map(({ dominio }) => dominio),
                );
                if (
                  respuesta.dominios.some((dominio) => existentes.has(dominio))
                )
                  return {
                    error: "Uno de los dominios ya pertenece a un cliente.",
                  };
                const id = crypto.randomUUID();
                estado.datos.clientes.push({
                  ...contacto,
                  id,
                  activo: true,
                  altaEl: estado.fecha,
                });
                for (const dominio of respuesta.dominios)
                  estado.datos.dominios.push({
                    id: crypto.randomUUID(),
                    clienteId: id,
                    dominio,
                    activo: true,
                    confirmarPendiente: false,
                  });
                return { id };
              }),
            );
            if (!resultado) return "No pudimos guardar el cliente.";
            if ("error" in resultado) return resultado.error;
            router.push(`/clientes/${resultado.id}`);
          }}
        />
      </Caja>
    </>
  );
}

function Hallazgos({ informe }: { informe: Informe }) {
  return (
    <div className="hallazgos">
      {Object.entries(TITULOS).map(([id, titulo]) => {
        const hallazgo = informe.hallazgos.find((control) => control.id === id);
        return (
          <article key={id} className="hallazgo">
            <div>
              <h4>{titulo}</h4>
              <EstadoVisible estado={hallazgo?.estado ?? "sin_datos"} />
            </div>
            <div>
              <p>{hallazgo?.resumen ?? "No hubo datos para este control."}</p>
              {hallazgo?.queHacer && (
                <p className="muted">{hallazgo.queHacer}</p>
              )}
            </div>
          </article>
        );
      })}
    </div>
  );
}

const estadoParecido = {
  activo: "Activo",
  caido: "Dejó de aparecer",
  propio: "Es nuestro",
  ignorado: "Ignorado",
};
const estadoEnvio = {
  en_espera: "En espera",
  enviando: "Enviando",
  enviado: "Simulado",
  error: "Error",
  fallido: "Fallido",
};

function SeguimientoDominio({ dominio }: { dominio: Dominio }) {
  const { estado, operar, listo, ocupado, muestra, ejecutar, configuracion } =
    useDemo();
  const datos = estado.datos;
  const [mensaje, setMensaje] = useState("");
  const ultima = ultimaRevision(datos.revisiones, dominio.id);
  const alertas = datos.alertas
    .filter(
      ({ dominioId, tipo }) =>
        dominioId === dominio.id && tipo !== "bienvenida",
    )
    .toReversed();
  const parecidos = datos.parecidos.filter(
    ({ dominioId }) => dominioId === dominio.id,
  );
  const ids = new Set(
    datos.alertas
      .filter(({ dominioId }) => dominioId === dominio.id)
      .map(({ id }) => id),
  );
  const envios = datos.envios
    .filter((envio) => envio.alertas.some((id) => ids.has(id)))
    .toReversed();
  const dias = lineaDeTiempo(
    datos.revisiones,
    datos.alertas,
    dominio.id,
    estado.fecha,
  );

  async function revisarAhora() {
    if (configuracion) {
      const resultado = await ejecutar({ tipo: "revisar", id: dominio.id });
      setMensaje(resultado?.mensaje ?? "");
      return;
    }
    const ejemplo = ultima?.informe ?? muestra;
    if (!ejemplo) {
      setMensaje("No hay una muestra de revisión disponible en la demo.");
      return;
    }
    await operar((almacen) => revisarDemo(almacen, dominio.id, ejemplo));
    setMensaje("Registramos una revisión simulada.");
  }

  return (
    <Caja
      titulo={dominio.dominio}
      id={`dominio-${dominio.id}`}
      acciones={<EstadoVisible estado={ultima?.general ?? "sin_datos"} />}
    >
      <div className="dominio-barra">
        <div>
          {dominio.activo ? "En vigilancia" : "En pausa"}
          <span>
            {ultima
              ? ` · Última revisión ${fechaCorta(ultima.fecha)} a las ${hora(ultima.fecha)}`
              : " · Primera revisión pendiente"}
          </span>
        </div>
        <div className="acciones">
          <button
            className="boton secundario"
            type="button"
            onClick={revisarAhora}
            disabled={ocupado || !listo || !dominio.activo}
          >
            Revisar ahora
          </button>
          <button
            className="boton discreto"
            type="button"
            disabled={ocupado || !listo}
            onClick={() =>
              configuracion
                ? ejecutar({
                    tipo: "pausa",
                    id: dominio.id,
                    activo: !dominio.activo,
                  })
                : operar((almacen) =>
                    almacen.actualizar(({ dominios }) => {
                      const actual = dominios.find(
                        ({ id }) => id === dominio.id,
                      );
                      if (actual) actual.activo = !actual.activo;
                    }),
                  )
            }
          >
            {dominio.activo ? "Pausar" : "Reanudar"}
          </button>
        </div>
      </div>
      {mensaje && (
        <p role="status" className="mensaje">
          {mensaje}
        </p>
      )}
      <div className="linea-contenedor">
        <h3>Últimos 30 días</h3>
        <LineaTiempo dias={dias} nombre={dominio.dominio} />
      </div>
      <details className="detalle">
        <summary>
          Último informe <Icono tipo="abrir" />
        </summary>
        {ultima ? (
          <Hallazgos informe={ultima.informe} />
        ) : (
          <Vacio>
            El informe va a estar disponible después de la primera revisión.
          </Vacio>
        )}
      </details>
      <details className="detalle">
        <summary>
          Alertas <span>{alertas.length}</span>
          <Icono tipo="abrir" />
        </summary>
        {alertas.length ? (
          <ul className="lista-detalle">
            {alertas.map((alerta) => (
              <li key={alerta.id}>
                <strong>{tiposAlerta[alerta.tipo]}</strong>
                <span>{alerta.mensaje}</span>
                <small>
                  {fechaCorta(alerta.creadaEl)} ·{" "}
                  {estado.resueltas.includes(alerta.id)
                    ? "Resuelta"
                    : estadosAlerta[alerta.estado]}{" "}
                  · {destinosAlerta[alerta.destino]}
                </small>
              </li>
            ))}
          </ul>
        ) : (
          <Vacio>No hubo alertas para este dominio.</Vacio>
        )}
      </details>
      <details className="detalle">
        <summary>
          Dominios parecidos <span>{parecidos.length}</span>
          <Icono tipo="abrir" />
        </summary>
        {parecidos.length ? (
          <ul className="lista-detalle">
            {parecidos.map((parecido) => (
              <li key={parecido.id}>
                <strong>{parecido.candidato}</strong>
                <span>
                  {estadoParecido[parecido.estado]} · Riesgo {parecido.riesgo}
                  {parecido.tieneMx ? " · Con MX" : ""}
                </span>
                {(parecido.estado === "activo" ||
                  parecido.estado === "caido") && (
                  <div className="acciones">
                    {(["propio", "ignorado"] as const).map((destino) => (
                      <button
                        key={destino}
                        className="boton secundario"
                        type="button"
                        disabled={!listo || ocupado}
                        onClick={() =>
                          configuracion
                            ? ejecutar({
                                tipo: "parecido",
                                id: parecido.id,
                                estado: destino,
                              })
                            : operar((almacen) =>
                                almacen.actualizar(({ parecidos }) => {
                                  const actual = parecidos.find(
                                    ({ id }) => id === parecido.id,
                                  );
                                  if (actual) actual.estado = destino;
                                }),
                              )
                        }
                      >
                        {destino === "propio" ? "Es nuestro" : "Ignorar"}
                      </button>
                    ))}
                  </div>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <Vacio>No encontramos dominios parecidos.</Vacio>
        )}
      </details>
      <details className="detalle">
        <summary>
          Envíos <span>{envios.length}</span>
          <Icono tipo="abrir" />
        </summary>
        {envios.length ? (
          <ul className="lista-detalle">
            {envios.map((envio) => (
              <li key={envio.clave}>
                <strong>{envio.asunto}</strong>
                <span>{envio.para.join(", ")}</span>
                <small>
                  {fechaCorta(envio.creadoEl)} ·{" "}
                  {configuracion && envio.estado === "enviado"
                    ? "Enviado"
                    : estadoEnvio[envio.estado]}
                </small>
              </li>
            ))}
          </ul>
        ) : (
          <Vacio>Este dominio todavía no tiene envíos.</Vacio>
        )}
      </details>
    </Caja>
  );
}

export function ClienteDetalle({ id }: { id: string }) {
  const { estado, operar, listo, ocupado, ejecutar, configuracion, mensaje } =
    useDemo();
  const router = useRouter();
  const [editar, setEditar] = useState(false);
  const [vista, setVista] = useState(false);
  const [borrar, setBorrar] = useState(false);
  const [confirmar, setConfirmar] = useState("");
  const [aviso, setAviso] = useState("");
  const cliente = estado.datos.clientes.find((cliente) => cliente.id === id);

  if (!cliente)
    return (
      <>
        <Cabecera
          titulo={listo ? "Cliente no encontrado" : "Cargando cliente"}
          anterior={<Volver />}
        />
        {listo && <Vacio>Este cliente ya no está en la demo.</Vacio>}
      </>
    );
  const dominios = estado.datos.dominios.filter(
    ({ clienteId }) => clienteId === cliente.id,
  );
  const vistaPrevia = vista
    ? vistaInforme(estado, cliente, configuracion?.correo)
    : undefined;
  const informes = estado.datos.envios.filter(
    ({ tipo, clienteId }) => tipo === "informe_mensual" && clienteId === id,
  );
  const informeActual = informes.find(
    ({ clave }) => clave === vistaPrevia?.clave,
  );

  return (
    <>
      <Cabecera
        titulo={cliente.nombre}
        descripcion={`${cliente.contacto} · ${dominios.length} ${dominios.length === 1 ? "dominio" : "dominios"}`}
        anterior={<Volver />}
        acciones={
          <>
            <button
              type="button"
              className="boton secundario"
              aria-expanded={editar}
              onClick={() => setEditar(!editar)}
            >
              {editar ? "Cerrar edición" : "Editar datos"}
            </button>
            <button
              type="button"
              className="boton principal"
              aria-expanded={vista}
              disabled={!listo}
              onClick={() => setVista(!vista)}
            >
              Mandar el informe del mes
            </button>
          </>
        }
      />
      {aviso && (
        <p className="mensaje" role="status">
          {aviso}
        </p>
      )}
      {configuracion && mensaje && (
        <p className="campo-error" role="alert">
          {mensaje}
        </p>
      )}
      {editar && (
        <Caja titulo="Datos de contacto">
          <FormularioCliente
            cliente={cliente}
            guardar={async (contacto) => {
              if (configuracion)
                return (await ejecutar({ tipo: "editar", id, contacto }))
                  ?.error;
              await operar((almacen) =>
                almacen.actualizar(({ clientes }) => {
                  const actual = clientes.find((valor) => valor.id === id);
                  if (actual) Object.assign(actual, contacto);
                }),
              );
              return undefined;
            }}
          />
        </Caja>
      )}
      {vistaPrevia && (
        <Caja titulo="Vista previa del informe">
          <div className="vista-correo">
            <strong>{vistaPrevia.correo.asunto}</strong>
            <p>Para {vistaPrevia.correo.para.join(", ")}</p>
            <pre>{vistaPrevia.correo.texto}</pre>
            <button
              className="boton principal"
              type="button"
              disabled={ocupado || Boolean(informeActual)}
              onClick={async () => {
                if (configuracion) {
                  const resultado = await ejecutar({
                    tipo: "informe",
                    id,
                    mes: estado.fecha.slice(0, 7),
                  });
                  if (!resultado || resultado.error) return;
                  setAviso(resultado.mensaje ?? "");
                  setVista(false);
                  return;
                }
                await operar((almacen) => mandarInformeDemo(almacen, id));
                setAviso("Registramos el envío simulado del informe.");
                setVista(false);
              }}
            >
              {configuracion
                ? informeActual
                  ? "Informe ya registrado"
                  : "Confirmar envío"
                : informeActual
                  ? "Informe ya simulado"
                  : "Simular el envío"}
            </button>
          </div>
        </Caja>
      )}
      {dominios.length > 1 && (
        <nav className="atajos" aria-label="Dominios del cliente">
          {dominios.map((dominio) => (
            <a
              key={dominio.id}
              className="enlace"
              href={`#dominio-${dominio.id}`}
            >
              {dominio.dominio}
            </a>
          ))}
        </nav>
      )}
      {dominios.map((dominio) => (
        <SeguimientoDominio key={dominio.id} dominio={dominio} />
      ))}
      {informes.length > 0 && (
        <Caja titulo="Informes enviados">
          <ul className="lista-detalle">
            {informes.map((envio) => (
              <li key={envio.clave}>
                <strong>{envio.asunto}</strong>
                <small>
                  {fechaCorta(envio.creadoEl)} ·{" "}
                  {configuracion && envio.estado === "enviado"
                    ? "Enviado"
                    : estadoEnvio[envio.estado]}
                </small>
              </li>
            ))}
          </ul>
        </Caja>
      )}
      <section className="baja">
        <button
          className="boton secundario"
          type="button"
          aria-expanded={borrar}
          disabled={!listo}
          onClick={() => setBorrar(!borrar)}
        >
          {borrar ? "Cancelar la baja" : "Borrar cliente"}
        </button>
        {borrar && (
          <form
            className="confirmacion"
            onSubmit={async (evento) => {
              evento.preventDefault();
              if (configuracion) {
                const resultado = await ejecutar({
                  tipo: "baja",
                  id,
                  confirmacion: confirmar,
                });
                if (resultado?.id) router.push("/panel");
                return;
              }
              const hecho = await operar((almacen) =>
                almacen.actualizarDemo((demo) =>
                  borrarCliente(demo, id, confirmar),
                ),
              );
              if (hecho) router.push("/panel");
            }}
          >
            <label>
              Escribí «{cliente.nombre}» para borrar el cliente y sus datos.
              <input
                value={confirmar}
                onChange={(evento) => setConfirmar(evento.currentTarget.value)}
                autoComplete="off"
              />
            </label>
            <button
              className="boton principal"
              type="submit"
              disabled={ocupado || confirmar !== cliente.nombre}
            >
              Confirmar baja
            </button>
          </form>
        )}
      </section>
    </>
  );
}
