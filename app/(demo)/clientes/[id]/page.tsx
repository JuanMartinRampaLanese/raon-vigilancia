import { notFound } from "next/navigation";
import { ClienteDetalle } from "@/components/demo/clientes";
import { identificador } from "@/lib/demo/validacion";

export const metadata = { title: "Cliente" };
export default async function PaginaCliente({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const resultado = identificador.safeParse((await params).id);
  if (!resultado.success) notFound();
  return <ClienteDetalle id={resultado.data} />;
}
