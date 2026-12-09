import type { ReactNode } from "react";

import { LayoutPestanaConFlag } from "@/shell/LayoutPestanaConFlag";

// Archivo del shell (no de la pestaña). `/stock/precios` sigue oculta con la pestaña Stock apagada, aunque `/stock/pedidos` se
// abra (#270). El corte principal lo hace src/proxy.ts antes de renderizar; esto es una segunda barrera (ver LayoutPestanaConFlag).
export default function LayoutPrecios({ children }: { children: ReactNode }) {
  return <LayoutPestanaConFlag pestana="stock">{children}</LayoutPestanaConFlag>;
}
