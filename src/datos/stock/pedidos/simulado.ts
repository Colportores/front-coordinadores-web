import { hoyEnMontevideo, sumarDias } from "@/lib/dias";

import { diferenciaDeRecepcion } from "./diferencia";
import {
  LIMITE_DE_DEUDA_MAXIMO,
  MAXIMO_DE_LA_NOTA_DEL_PEDIDO,
  MAXIMO_DE_UNIDADES_POR_PRODUCTO,
  type AccionesPedidos,
  type CiudadDePedidos,
  type DatosDePedidos,
  type DecisionDeLaDiferencia,
  type EstadoDePedido,
  type ColportorParaPedir,
  type FuenteDatosPedidos,
  type LineaDePedido,
  type PedidoDeColportor,
  type ProductoParaPedir,
  type StockDelProducto,
  type TransferenciaDeStock,
} from "./contrato";

/**
 * Datos de ejemplo de la vista 35 (`35 Pedidos y Transferencias.dc.html`): los diez pedidos y las dos transferencias del
 * canvas, de tres ciudades, con el límite de $U 50.000. Desde el 03/12 el pedido autorizado ya no pasa por «Despachado» (docs#249): los dos
 * que el canvas viejo tenía despachados están autorizados. Las fechas son relativas a `ahora` (como en el canvas, «hace 3 h»,
 * «ayer» y los días de más atrás), así que el ejemplo no queda congelado en la hora del build. `canvas-35.json` (salida del
 * script del canvas) se compara contra esto en los tests de la vista.
 */

const CIUDADES: CiudadDePedidos[] = [
  { id: "rivera", nombre: "Rivera", departamento: "Rivera" },
  { id: "artigas", nombre: "Artigas", departamento: "Artigas" },
  { id: "bella-union", nombre: "Bella Unión", departamento: "Artigas" },
];

export const LIMITE_DE_EJEMPLO = 50_000;

/** Lo que se puede pedir al cargar un pedido a nombre del colportor: el costo es el de la casa editora y nadie lo tipea. */
const PRODUCTOS: ProductoParaPedir[] = [
  { id: "producto-la-gran-esperanza", nombre: "La Gran Esperanza", categoria: "LIBRO", costoUnitario: 1450 },
  { id: "producto-el-deseado", nombre: "El Deseado de Todas las Gentes", categoria: "LIBRO", costoUnitario: 1980 },
  { id: "producto-historias-para-ninos", nombre: "Historias para Niños", categoria: "LIBRO", costoUnitario: 1650 },
  { id: "producto-vida-sana", nombre: "Vida Sana · 3 tomos", categoria: "LIBRO", costoUnitario: 2900 },
  { id: "producto-revista-vida-feliz", nombre: "Revista Vida Feliz", categoria: "REVISTA", costoUnitario: 190 },
  { id: "producto-revista-salud-y-hogar", nombre: "Revista Salud y Hogar", categoria: "REVISTA", costoUnitario: 190 },
];

const slug = (nombre: string) =>
  nombre
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z]+/g, "-");

type Linea = [nombre: string, cantidad: number, costo: number];
const lineas = (xs: Linea[]): LineaDePedido[] => xs.map(([nombre, cantidad, costoUnitario]) => ({ nombre, cantidad, costoUnitario }));
const stock = (xs: Array<[string, number]>): StockDelProducto[] => xs.map(([nombre, cantidad]) => ({ nombre, cantidad }));

/** Un instante de hace `dias` días corridos, al mediodía de Montevideo (UTC-3 todo el año). */
function haceDias(hoy: string, dias: number, hora = "12:00"): string {
  return new Date(`${sumarDias(hoy, -dias)}T${hora}:00-03:00`).toISOString();
}

export function crearDatosDePedidosSimulados(ahora: Date = new Date()): DatosDePedidos {
  const hoy = hoyEnMontevideo(ahora);
  const haceHoras = (horas: number) => new Date(ahora.getTime() - horas * 3_600_000).toISOString();
  // «Ayer 19:20», pero nunca más nuevo que el de hace 5 h: de madrugada el orden de la bandeja sería otro.
  const ayerALasSiete = new Date(Math.min(Date.parse(haceDias(hoy, 1, "19:20")), ahora.getTime() - 6 * 3_600_000)).toISOString();
  const dep = (dias: number, monto: number) => ({ dia: sumarDias(hoy, -dias), monto });

  const pedido = (
    numero: string,
    colportor: string,
    ciudadId: string,
    estado: EstadoDePedido,
    enviadoEn: string,
    resueltoEn: string | null,
    items: Linea[],
    cuenta: { deuda: number; porCobrar: number; librosPorEntregar: number; deposito: [number, number] },
    enStock: Array<[string, number]>,
    motivoDeRechazo: string | null = null,
  ): PedidoDeColportor => ({
    id: `pedido-${numero.slice(1)}`,
    numero,
    colportorId: slug(colportor),
    colportorNombre: colportor,
    ciudadId,
    estado,
    enviadoEn,
    resueltoEn,
    motivoDeRechazo,
    lineas: lineas(items),
    cuenta: {
      deuda: cuenta.deuda,
      porCobrar: cuenta.porCobrar,
      librosPorEntregar: cuenta.librosPorEntregar,
      ultimoDeposito: dep(...cuenta.deposito),
    },
    stock: stock(enStock),
  });

  const pedidos: PedidoDeColportor[] = [
    pedido("#231", "Emiliano Sosa", "rivera", "POR_AUTORIZAR", haceHoras(3), null,
      [["La Gran Esperanza", 10, 1450], ["El Deseado de Todas las Gentes", 8, 1980], ["Revista Vida Feliz", 30, 190]],
      { deuda: 22_100, porCobrar: 12_600, librosPorEntregar: 4, deposito: [12, 9000] },
      [["La Gran Esperanza", 0], ["El Deseado", 2], ["revistas", 6]]),
    pedido("#230", "Lucía Fernández", "rivera", "POR_AUTORIZAR", haceHoras(5), null,
      [["Vida Sana · 3 tomos", 4, 2900], ["Historias para Niños", 3, 1650]],
      { deuda: 14_300, porCobrar: 8200, librosPorEntregar: 2, deposito: [5, 12_000] },
      [["Vida Sana", 1], ["Historias para Niños", 0]]),
    pedido("#229", "Sofía Cabral", "artigas", "POR_AUTORIZAR", ayerALasSiete, null,
      [["Jugos que curan", 10, 890], ["Alimentos saludables", 8, 950], ["Pamplona", 40, 120]],
      { deuda: 18_200, porCobrar: 6400, librosPorEntregar: 2, deposito: [8, 18_500] },
      [["Jugos", 1], ["Alimentos", 0], ["misioneros", 0]]),
    pedido("#228", "Rodrigo Cardozo", "bella-union", "POR_AUTORIZAR", haceHoras(30), null,
      [["La Gran Esperanza", 25, 792]],
      { deuda: 26_000, porCobrar: 9100, librosPorEntregar: 3, deposito: [9, 15_000] },
      [["La Gran Esperanza", 2]]),
    pedido("#224", "Valentina Silva", "rivera", "AUTORIZADO", haceDias(hoy, 7), haceDias(hoy, 7, "15:00"),
      [["La Gran Esperanza", 12, 1450]],
      { deuda: 31_000, porCobrar: 7300, librosPorEntregar: 0, deposito: [6, 10_000] },
      [["La Gran Esperanza", 3]]),
    pedido("#219", "Natalia Vidal", "artigas", "AUTORIZADO", haceDias(hoy, 10), haceDias(hoy, 10, "16:00"),
      [["El Deseado de Todas las Gentes", 15, 1980], ["Revista Salud y Hogar", 40, 190]],
      { deuda: 29_400, porCobrar: 5200, librosPorEntregar: 1, deposito: [4, 20_000] },
      [["El Deseado", 4], ["revistas", 12]]),
    pedido("#216", "Matías Rivero", "bella-union", "AUTORIZADO", haceDias(hoy, 11), haceDias(hoy, 11, "16:00"),
      [["Historias para Niños", 10, 1650]],
      { deuda: 21_000, porCobrar: 4300, librosPorEntregar: 0, deposito: [7, 8000] },
      [["Historias para Niños", 1]]),
    pedido("#214", "Julieta Moreira", "artigas", "RECIBIDO", haceDias(hoy, 14), haceDias(hoy, 12),
      [["Vida Sana · 3 tomos", 6, 2900]],
      { deuda: 19_800, porCobrar: 6100, librosPorEntregar: 0, deposito: [3, 14_000] },
      [["Vida Sana", 3]]),
    pedido("#210", "Martín Olivera", "rivera", "RECIBIDO", haceDias(hoy, 20), haceDias(hoy, 17),
      [["El Deseado de Todas las Gentes", 10, 1980]],
      { deuda: 16_900, porCobrar: 5800, librosPorEntregar: 0, deposito: [10, 9500] },
      [["El Deseado", 5]]),
    pedido("#205", "Gonzalo Méndez", "bella-union", "RECHAZADO", haceDias(hoy, 22), haceDias(hoy, 22, "18:00"),
      [["La Gran Esperanza", 30, 792]],
      { deuda: 41_200, porCobrar: 15_300, librosPorEntregar: 0, deposito: [30, 6000] },
      [["La Gran Esperanza", 8]],
      "Tenía un depósito pendiente de validar; volvé a pedirlo cuando se acredite."),
  ];

  // Lo que confirmó cada colportora al recibir (#227). #214 recibió todo; en #210 Martín contó 8 de los 10 que autorizaste: la
  // coordinadora decide si descuenta los 2 que no llegaron o espera. El canvas aprobado no los dibuja, así que no tocan lo que
  // compara `canvas-35.json` (estados, montos y textos).
  const recibido = (numero: string, recibidas: number[]) => {
    const p = pedidos.find((x) => x.numero === numero);
    if (p) p.lineas = p.lineas.map((l, i) => ({ ...l, cantidadRecibida: recibidas[i] ?? l.cantidad }));
  };
  recibido("#214", [6]);
  recibido("#210", [8]);

  const transferencias: TransferenciaDeStock[] = [
    {
      id: "transferencia-18",
      numero: "T-18",
      deId: slug("Valentina Silva"),
      deNombre: "Valentina Silva",
      aId: slug("Lucía Fernández"),
      aNombre: "Lucía Fernández",
      ciudadId: "rivera",
      estado: "POR_AUTORIZAR",
      pedidaEn: haceHoras(1),
      resueltaEn: null,
      motivoDeRechazo: null,
      lineas: [{ nombre: "La Gran Esperanza", cantidad: 2, costoUnitario: 1450, tieneQuienDa: 3, debeEntregarQuienRecibe: 2, tieneQuienRecibe: 0 }],
    },
    {
      id: "transferencia-17",
      numero: "T-17",
      deId: slug("Micaela Rodríguez"),
      deNombre: "Micaela Rodríguez",
      aId: slug("Joaquín Duarte"),
      aNombre: "Joaquín Duarte",
      ciudadId: "rivera",
      estado: "AUTORIZADA",
      pedidaEn: haceDias(hoy, 8),
      resueltaEn: haceDias(hoy, 8, "17:00"),
      motivoDeRechazo: null,
      lineas: [{ nombre: "Revista Vida Feliz", cantidad: 10, costoUnitario: 190, tieneQuienDa: 14, debeEntregarQuienRecibe: 0, tieneQuienRecibe: 2 }],
    },
  ];

  // A quién se le puede cargar un pedido: los colportores de los pedidos (con la cuenta que ya tienen) y dos que todavía no pidieron.
  const colportores: ColportorParaPedir[] = [];
  for (const p of pedidos) {
    if (colportores.some((c) => c.id === p.colportorId)) continue;
    colportores.push({ id: p.colportorId, nombre: p.colportorNombre, ciudadId: p.ciudadId, cuenta: { ...p.cuenta }, stock: p.stock.map((x) => ({ ...x })) });
  }
  colportores.push(
    {
      id: slug("Joaquín Duarte"),
      nombre: "Joaquín Duarte",
      ciudadId: "rivera",
      cuenta: { deuda: 12_400, porCobrar: 3900, librosPorEntregar: 2, ultimoDeposito: dep(2, 7000) },
      stock: stock([["La Gran Esperanza", 1], ["Revista Vida Feliz", 2]]),
    },
    {
      id: slug("Micaela Rodríguez"),
      nombre: "Micaela Rodríguez",
      ciudadId: "rivera",
      cuenta: { deuda: 9800, porCobrar: 2100, librosPorEntregar: 0, ultimoDeposito: null },
      stock: stock([["Revista Vida Feliz", 14]]),
    },
  );

  return {
    campaniaId: "campania-primavera-2026",
    campaniaNombre: "Primavera 2026",
    limiteDeDeuda: LIMITE_DE_EJEMPLO,
    ahora: ahora.toISOString(),
    ciudades: CIUDADES.map((c) => ({ ...c })),
    pedidos,
    transferencias,
    paraCargarPedido: { colportores, productos: PRODUCTOS.map((x) => ({ ...x })) },
  };
}

export const fuentePedidosSimulada: FuenteDatosPedidos = {
  async obtenerPedidos() {
    return crearDatosDePedidosSimulados();
  },
};

/**
 * Las decisiones del sitio de prueba y del panel sin conectar: se resuelven en el navegador y no se guardan. La fuente real
 * serán las RPC de la bandeja (backend-supabase#104), con las mismas respuestas.
 */
export function crearAccionesSimuladas(datos?: DatosDePedidos): AccionesPedidos {
  let ultimoNumero = 0;
  // Lo que ya se decidió sobre lo que no llegó: «descontar» es definitivo; «esperar» puede pasar a «descontar» (#241).
  const diferenciasDecididas = new Map<string, DecisionDeLaDiferencia>();
  for (const p of datos?.pedidos ?? []) if (p.decisionDeLaDiferencia) diferenciasDecididas.set(p.id, p.decisionDeLaDiferencia.decision);
  return {
    async cargarPedido(pedido) {
      // Las mismas reglas que la base: a nombre de alguien, con al menos un producto y cantidades enteras de 1 a 9.999.
      if (pedido.colportorId.trim() === "") return { ok: false, causa: "rechazado", mensaje: "Elegí a quién es el pedido." };
      const validas = pedido.lineas.every((l) => Number.isInteger(l.cantidad) && l.cantidad >= 1 && l.cantidad <= MAXIMO_DE_UNIDADES_POR_PRODUCTO);
      if (pedido.lineas.length === 0 || !validas) {
        return { ok: false, causa: "rechazado", mensaje: "Agregá al menos un producto, con cantidades de 1 a 9.999." };
      }
      if (pedido.nota !== null && pedido.nota.length > MAXIMO_DE_LA_NOTA_DEL_PEDIDO) {
        return { ok: false, causa: "rechazado", mensaje: `La nota es muy larga: usá hasta ${MAXIMO_DE_LA_NOTA_DEL_PEDIDO} caracteres.` };
      }
      ultimoNumero += 1;
      return {
        ok: true,
        valor: {
          id: pedido.id ?? `pedido-nuevo-${ultimoNumero}`,
          numero: `#${231 + ultimoNumero}`,
          estado: pedido.autorizar ? "AUTORIZADO" : "BORRADOR",
          cargadoEn: new Date().toISOString(),
        },
      };
    },
    async eliminarBorrador(id) {
      return { ok: true, valor: { id } };
    },
    async decidirDiferencia({ pedidoId, accion }) {
      const pedido = datos?.pedidos.find((p) => p.id === pedidoId);
      if (!pedido) return { ok: false, causa: "rechazado", mensaje: "No encontramos ese pedido. Actualizá la página y probá de nuevo." };
      if (accion !== "descontar" && accion !== "esperar") return { ok: false, causa: "rechazado", mensaje: "Elegí si descontás o esperás lo que no llegó." };
      const diferencia = diferenciaDeRecepcion(pedido);
      if (!diferencia) return { ok: false, causa: "rechazado", mensaje: "Este pedido no tiene nada que no haya llegado." };
      const previa = diferenciasDecididas.get(pedidoId);
      // Solo «descontar» es definitivo: un pedido en espera puede pasar a descontar (#241); uno descontado o ya en espera no se vuelve a decidir.
      if (previa === "DESCONTADA" || (previa === "EN_ESPERA" && accion === "esperar")) {
        return { ok: false, causa: "rechazado", yaDecidido: true, mensaje: "Ya se decidió qué pasa con lo que no llegó de este pedido." };
      }
      if (diferencia.unidadesSiguenFaltando === 0) {
        return { ok: false, causa: "rechazado", mensaje: "A este pedido no le falta nada: llegó todo lo autorizado, así que no hay nada que descontar ni esperar." };
      }
      const decision: DecisionDeLaDiferencia = accion === "descontar" ? "DESCONTADA" : "EN_ESPERA";
      diferenciasDecididas.set(pedidoId, decision);
      // Se descuenta solo lo que sigue faltando (lo que llegó antes o esperando no se descuenta).
      return { ok: true, valor: { pedidoId, decision, decididaEn: new Date().toISOString(), montoDescontado: accion === "descontar" ? diferencia.montoSigueFaltando : 0 } };
    },
    async decidir(decision) {
      const esPedido = decision.tipo === "pedido";
      if (decision.accion === "rechazar" && decision.motivo.trim() === "") {
        return { ok: false, causa: "rechazado", mensaje: "Escribí el motivo para rechazar." };
      }
      const cantidades = decision.accion === "autorizar" ? decision.cantidades : undefined;
      if (cantidades) {
        if (!esPedido) return { ok: false, causa: "rechazado", mensaje: "Solo un pedido se puede autorizar con cantidades menores." };
        const validas = cantidades.every((c) => Number.isInteger(c.cantidad) && c.cantidad >= 0);
        if (!validas || cantidades.every((c) => c.cantidad === 0)) {
          return { ok: false, causa: "rechazado", mensaje: "Las cantidades no son válidas: dejá al menos un producto con cantidad." };
        }
      }
      return {
        ok: true,
        valor: {
          tipo: decision.tipo,
          id: decision.id,
          estado: decision.accion === "autorizar" ? (esPedido ? "AUTORIZADO" : "AUTORIZADA") : esPedido ? "RECHAZADO" : "RECHAZADA",
          resueltoEn: new Date().toISOString(),
          motivoDeRechazo: decision.accion === "rechazar" ? decision.motivo.trim() : null,
          ...(cantidades ? { cantidades: cantidades.map((c) => ({ nombre: c.nombre, cantidad: c.cantidad })) } : {}),
        },
      };
    },
    async editarLimite(limite) {
      // `null` quita el límite y el 0 es un límite (cualquier pedido avisa), como en la base.
      if (limite === null) return { ok: true, valor: { limiteDeDeuda: null } };
      if (!Number.isInteger(limite) || limite < 0 || limite > LIMITE_DE_DEUDA_MAXIMO) {
        return { ok: false, causa: "rechazado", mensaje: "El límite tiene que ser un monto entero de cero o más." };
      }
      return { ok: true, valor: { limiteDeDeuda: limite } };
    },
  };
}
