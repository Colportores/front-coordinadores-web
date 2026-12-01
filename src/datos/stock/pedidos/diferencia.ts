import type { PedidoDeColportor } from "./contrato";

/**
 * Lo que no llegó de un pedido recibido (#227): lo autorizado menos lo que la colportora confirmó, línea por línea, con lo que
 * esa diferencia vale a costo de la casa editora (es lo que se cargó a la deuda al autorizar). Lo usan la vista (para marcar el
 * pedido) y la fuente simulada (para saber cuánto baja la deuda al descontar): una sola cuenta.
 */

export interface LineaConDiferencia {
  nombre: string;
  /** Lo autorizado: lo autorizado reducido si lo hubo, y si no lo pedido. */
  autorizada: number;
  /** Lo que llegó, nunca más que lo autorizado. */
  recibida: number;
  faltan: number;
  /** Lo que valen las unidades que faltan, en pesos. */
  monto: number;
}

export interface DiferenciaDeRecepcion {
  /** Solo las líneas a las que les faltó algo. */
  lineas: LineaConDiferencia[];
  /** Entre las líneas con dato de recepción. */
  unidadesAutorizadas: number;
  unidadesRecibidas: number;
  unidadesFaltan: number;
  monto: number;
}

/** Una cantidad que no es un entero positivo cuenta como cero. */
const entero = (n: number): number => (Number.isFinite(n) && n > 0 ? Math.floor(n) : 0);

/**
 * La diferencia de un pedido, o `null` si no hay nada que decidir: no está recibido, ninguna línea trae lo recibido (la fuente no
 * lo sabe) o llegó todo. Una línea sin dato de recepción no cuenta (no se afirma lo que no se sabe).
 */
export function diferenciaDeRecepcion(pedido: PedidoDeColportor): DiferenciaDeRecepcion | null {
  if (pedido.estado !== "RECIBIDO") return null;
  const lineas: LineaConDiferencia[] = [];
  let conDato = 0;
  let unidadesAutorizadas = 0;
  let unidadesRecibidas = 0;
  for (const l of pedido.lineas) {
    if (typeof l.cantidadRecibida !== "number" || !Number.isFinite(l.cantidadRecibida)) continue;
    conDato += 1;
    const pedida = entero(l.cantidad);
    const autorizada = typeof l.cantidadAutorizada === "number" ? Math.min(entero(l.cantidadAutorizada), pedida) : pedida;
    const recibida = Math.min(entero(l.cantidadRecibida), autorizada);
    unidadesAutorizadas += autorizada;
    unidadesRecibidas += recibida;
    const faltan = autorizada - recibida;
    if (faltan > 0) {
      // Al centavo, como la base (`monto_faltante` = Σ faltan × precio_unitario en centavos): un costo de $U 140,50 no se redondea.
      const costo = Number.isFinite(l.costoUnitario) && l.costoUnitario > 0 ? l.costoUnitario : 0;
      lineas.push({ nombre: l.nombre, autorizada, recibida, faltan, monto: Math.round(faltan * costo * 100) / 100 });
    }
  }
  if (conDato === 0 || lineas.length === 0) return null;
  return {
    lineas,
    unidadesAutorizadas,
    unidadesRecibidas,
    unidadesFaltan: unidadesAutorizadas - unidadesRecibidas,
    monto: Math.round(lineas.reduce((suma, l) => suma + l.monto, 0) * 100) / 100,
  };
}
