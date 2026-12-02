import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { modoDemo } from "@/lib/demo/modo";
import { demoDelDia } from "@/lib/demo/preparar";
import { DemoProvider, MarcoDemo } from "@/components/demo/marco";

export default async function LayoutDemo({
  children,
}: {
  children: ReactNode;
}) {
  if (!modoDemo()) redirect("/entrar");
  const inicial = await demoDelDia(new Date());
  return (
    <DemoProvider inicial={inicial}>
      <MarcoDemo>{children}</MarcoDemo>
    </DemoProvider>
  );
}
