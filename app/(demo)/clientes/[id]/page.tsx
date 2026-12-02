import { notFound } from "next/navigation";
import { ClienteDetalle } from "@/components/demo/clientes";
import { identificador } from "@/lib/demo/validacion";
import { modoDemo } from "@/lib/demo/modo";
import { datosPanel } from "@/lib/produccion/panel";
import { DemoProvider } from "@/components/demo/marco";

export const metadata = { title: "Cliente" };
export default async function PaginaCliente({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const resultado = identificador.safeParse((await params).id);
  if (!resultado.success) notFound();
  if (!modoDemo()) {
    const datos = await datosPanel(resultado.data);
    if (!datos.inicial.datos.clientes.length) notFound();
    return (
      <DemoProvider {...datos}>
        <ClienteDetalle id={resultado.data} />
      </DemoProvider>
    );
  }
  return <ClienteDetalle id={resultado.data} />;
}
