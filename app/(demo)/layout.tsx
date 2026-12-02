import type { ReactNode } from "react";
import { modoDemo } from "@/lib/demo/modo";
import { demoDelDia } from "@/lib/demo/preparar";
import { DemoProvider, MarcoDemo } from "@/components/demo/marco";
import { datosPanel } from "@/lib/produccion/panel";

export default async function LayoutDemo({
  children,
}: {
  children: ReactNode;
}) {
  if (!modoDemo()) {
    const datos = await datosPanel();
    return (
      <DemoProvider {...datos}>
        <MarcoDemo>{children}</MarcoDemo>
      </DemoProvider>
    );
  }
  const inicial = await demoDelDia(new Date());
  return (
    <DemoProvider inicial={inicial}>
      <MarcoDemo>{children}</MarcoDemo>
    </DemoProvider>
  );
}
