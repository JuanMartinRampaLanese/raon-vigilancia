export interface Reloj {
  ahora(): Date;
  esperar(ms: number, ejecutar: () => void): () => void;
}

export const relojSistema: Reloj = {
  ahora: () => new Date(),
  esperar(ms, ejecutar) {
    const temporizador = setTimeout(ejecutar, ms);
    return () => clearTimeout(temporizador);
  },
};

export function plazo(reloj: Reloj, ms: number, padre?: AbortSignal) {
  const controlador = new AbortController();
  const signal = padre
    ? AbortSignal.any([padre, controlador.signal])
    : controlador.signal;
  const cancelar = reloj.esperar(ms, () =>
    controlador.abort(new Error("Se agotó el tiempo de la corrida.")),
  );
  const vencido = new Promise<undefined>((resolver) => {
    if (signal.aborted) resolver(undefined);
    else
      signal.addEventListener("abort", () => resolver(undefined), {
        once: true,
      });
  });
  return {
    signal,
    terminar: cancelar,
    async correr<T>(
      operacion: (signal: AbortSignal) => Promise<T>,
    ): Promise<T | undefined> {
      if (signal.aborted) return;
      return Promise.race([operacion(signal), vencido]);
    },
  };
}
