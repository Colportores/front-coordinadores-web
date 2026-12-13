import { pestanaVisible, type Pestana } from "@/config/flags";
import { pedidosDeStockAbiertos } from "@/datos/stock/pedidos/conexion";

export type { Pestana };

export interface DefinicionPestana {
  id: Pestana;
  etiqueta: string;
  ruta: `/${Pestana}` | "/stock/pedidos";
}

/** Orden de la navegación, igual que en el diseño. Lo mantiene el shell. */
export const PESTANAS: readonly DefinicionPestana[] = [
  { id: "inicio", etiqueta: "Inicio", ruta: "/inicio" },
  { id: "equipo", etiqueta: "Equipo", ruta: "/equipo" },
  { id: "ciudades", etiqueta: "Ciudades", ruta: "/ciudades" },
  { id: "stock", etiqueta: "Stock", ruta: "/stock" },
  { id: "cuentas", etiqueta: "Cuentas", ruta: "/cuentas" },
  { id: "reportes", etiqueta: "Reportes", ruta: "/reportes" },
];

export const RUTA_INICIAL = "/inicio";

/**
 * Con la pestaña Stock oculta pero «Pedidos y transferencias» abierta (vista 35, #270), la navegación ofrece solo «Pedidos», en
 * el lugar de Stock.
 */
const PESTANA_PEDIDOS: DefinicionPestana = { id: "stock", etiqueta: "Pedidos", ruta: "/stock/pedidos" };

export function pestanasVisibles(): DefinicionPestana[] {
  return PESTANAS.flatMap((p) => {
    if (pestanaVisible(p.id)) return [p];
    return p.id === "stock" && pedidosDeStockAbiertos() ? [PESTANA_PEDIDOS] : [];
  });
}
