import type { ReactNode } from "react";

// Archivo del shell (no de la pestaña). La pestaña Stock está oculta en staging y producción, pero «Pedidos y transferencias»
// (`/stock/pedidos`, vista 35) está conectada a Supabase y se deja abrir (#270): por eso este layout no corta nada. Cada ruta
// de Stock lleva su barrera: `/stock` en su página, `/stock/precios` en su layout, y el proxy (src/proxy.ts) corta todo lo que
// no sea `/stock/pedidos` antes de renderizar.
export default function LayoutStock({ children }: { children: ReactNode }) {
  return children;
}
