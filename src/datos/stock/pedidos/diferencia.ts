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
  /** De las que faltaron, las que llegaron después (#233); 0 si no llegó nada o no se había decidido. */
  llegaronTarde: number;
  /** Las que siguen sin llegar: `faltan - llegaronTarde`. */
  siguenFaltando: number;
}

export interface DiferenciaDeRecepcion {
  /** Solo las líneas a las que les faltó algo. */
  lineas: LineaConDiferencia[];
  /** Entre las líneas con dato de recepción. */
  unidadesAutorizadas: number;
  unidadesRecibidas: number;
  /** Lo que no llegó al confirmar la recepción, sin contar lo que llegó después: es sobre lo que se decidió. */
  unidadesFaltan: number;
  monto: number;
  /** Lo que llegó después de lo que no llegó (#233), a costo de la casa editora; solo cuenta si la coordinadora ya decidió. */
  unidadesLlegaronTarde: number;
  montoLlegoTarde: number;
  /** Lo que sigue sin llegar; 0 = la diferencia se cerró. */
  unidadesSiguenFaltando: number;
  montoSigueFaltando: number;
}

const aCentavos = (n: number): number => Math.round(n * 100) / 100;

/** Una cantidad que no es un entero positivo cuenta como cero. */
const entero = (n: number): number => (Number.isFinite(n) && n > 0 ? Math.floor(n) : 0);

/**
 * La diferencia de un pedido, o `null` si no hay nada que decidir: no está recibido, ninguna línea trae lo recibido (la fuente no
 * lo sabe) o llegó todo. Una línea sin dato de recepción no cuenta (no se afirma lo que no se sabe).
 */
export function diferenciaDeRecepcion(pedido: PedidoDeColportor): DiferenciaDeRecepcion | null {
  if (pedido.estado !== "RECIBIDO") return null;
  const lineas: LineaConDiferencia[] = [];
  // La segunda recepción solo existe sobre una diferencia ya decidida (esperar o descontar): sin decisión no se afirma.
  const decidida = pedido.decisionDeLaDiferencia != null;
  let conDato = 0;
  let unidadesAutorizadas = 0;
  let unidadesRecibidas = 0;
  let montoTarde = 0;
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
      // Lo que llegó tarde: entero, nunca más de lo que faltó en esta línea.
      const llegaronTarde = decidida ? Math.min(entero(l.cantidadLlegadaTarde ?? 0), faltan) : 0;
      montoTarde += llegaronTarde * costo;
      lineas.push({ nombre: l.nombre, autorizada, recibida, faltan, monto: aCentavos(faltan * costo), llegaronTarde, siguenFaltando: faltan - llegaronTarde });
    }
  }
  if (conDato === 0 || lineas.length === 0) return null;
  const unidadesLlegaronTarde = lineas.reduce((suma, l) => suma + l.llegaronTarde, 0);
  const montoLlegoTarde = aCentavos(montoTarde);
  const monto = aCentavos(lineas.reduce((suma, l) => suma + l.monto, 0));
  return {
    lineas,
    unidadesAutorizadas,
    unidadesRecibidas,
    unidadesFaltan: unidadesAutorizadas - unidadesRecibidas,
    monto,
    unidadesLlegaronTarde,
    montoLlegoTarde,
    unidadesSiguenFaltando: unidadesAutorizadas - unidadesRecibidas - unidadesLlegaronTarde,
    montoSigueFaltando: aCentavos(monto - montoLlegoTarde),
  };
}
