import { Simular } from "@/components/demo/actividad";
import { redirect } from "next/navigation";
import { modoDemo } from "@/lib/demo/modo";
export const metadata = { title: "Simular" };
export default function SimularPagina() {
  if (!modoDemo()) redirect("/panel");
  return <Simular />;
}
