import { z } from "zod";
import type { CanalCorreo } from "@/lib/tareas/envios";

export function canalResend(
  claveApi: string,
  emailPrueba?: string,
  pedir: typeof fetch = fetch,
): CanalCorreo {
  return {
    // Resend conserva las claves por 24 horas. Dejamos margen para el pedido.
    vigenciaClaveMs: 24 * 60 * 60_000 - 60_000,
    async enviar(correo, clave, signal) {
      const asunto =
        emailPrueba &&
        !(
          correo.para.length === 1 &&
          correo.para[0] === emailPrueba &&
          !correo.cco.length &&
          correo.asunto.startsWith("[PRUEBA → ")
        )
          ? `[PRUEBA → ${[...correo.para, ...correo.cco].join(", ")}] ${correo.asunto}`
          : correo.asunto;
      const respuesta = await pedir("https://api.resend.com/emails", {
        method: "POST",
        signal,
        headers: {
          Authorization: `Bearer ${claveApi}`,
          "Idempotency-Key": clave,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: correo.desde,
          to: emailPrueba ? [emailPrueba] : correo.para,
          bcc: !emailPrueba && correo.cco.length ? correo.cco : undefined,
          subject: asunto,
          text: correo.texto,
          html: correo.html,
          reply_to: correo.responderA,
        }),
      });
      if (!respuesta.ok) throw new Error("Resend rechazó el pedido de envío.");
      return z.object({ id: z.string().min(1) }).parse(await respuesta.json())
        .id;
    },
  };
}
