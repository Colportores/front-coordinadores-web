/**
 * Contrato de datos de Pedidos y transferencias (vista 35, HU-STK-001 · HU-STK-003 · HU-STK-005): los pedidos de libros a
 * la casa editora y las transferencias de stock entre colportores que el coordinador tiene que autorizar, y la situación de
 * cuenta de quien los pide para decidir con contexto. Es lo que después implementan las RPC de la bandeja
 * (backend-supabase#104, V2: se conecta después del 20/11); hasta entonces lo cumple la fuente simulada.
 *
 * Qué trae y qué no:
 * - Pedidos y transferencias de la campaña con su estado. El coordinador solo ve los de sus campañas (RLS).
 * - El coordinador también carga un pedido a nombre del colportor (HU-STK-001, vista 35 grupo B, decisiones de Cristian del
 *   03/12 y 04/12 en docs#249): lo autoriza en el mismo paso o lo deja en «Borrador», que solo ve quien lo cargó. Eso necesita
 *   `paraCargarPedido` (a quién y qué se puede pedir) y `AccionesPedidos.cargarPedido`; ninguna RPC los da todavía.
 * - El costo unitario es el de la casa editora (`precio_base_compra`, que carga administración a mano; C12 sigue abierto):
 *   con él la vista calcula el total del pedido y cómo queda la deuda. El pedido no se arma acá (lo arma el colportor desde
 *   su teléfono, HU-STK-009).
 * - La deuda, lo que tiene por cobrar y lo que tiene por entregar son los de HU-CTA: la vista no los calcula, los muestra.
 * - El límite de deuda es único para toda la campaña (así lo dibuja el canvas; la HU lo pone por colportor y por campaña:
 *   queda abierto) y solo avisa. `null` = sin límite fijado, y entonces no hay aviso.
 * - Un pedido se autoriza, se autoriza REDUCIDO (cantidades menores por línea, nunca mayores: guarda lo pedido y lo autorizado,
 *   HU-STK-003; canvas 42A·03) o se rechaza. El límite se edita desde la vista (42A·02).
 * - Lo que no llegó (#227, decisión de Cristian del 30/11, «No llegó»): cuando la colportora confirma lo recibido y es menos que
 *   lo autorizado, el pedido RECIBIDO trae `cantidadRecibida` por línea y la coordinadora decide si DESCUENTA la diferencia de la
 *   deuda o ESPERA lo que falta (`decidirDiferencia`). La deuda no cambia sola. Lo cumplen la fuente simulada y la real (`pedidos_de_campania`,
 *   `pedido_lineas` y `decidir_lo_que_no_llego`, backend-supabase#334, migración 0216; front-coordinadores-web#229).
 * - Lo que llegó tarde (#233, «Llegó tarde»): la colportora confirma desde el teléfono lo que llegó de la diferencia que se dejó en
 *   espera o se descontó (`cantidadLlegadaTarde` por línea y `llegoTardeEn`). La diferencia se ve cerrada («Llegó») y, si llegó una
 *   parte, lo que sigue faltando. Si estaba descontada, la deuda ya volvió a subir en la base con su propio movimiento (el descuento
 *   no se borra): la vista lo dice. La fuente real los lee de la 0217 (backend-supabase#341, front-coordinadores-web#235):
 *   `cantidad_recibida_tarde`, `recibido_tarde_en` y `monto_devuelto` (`montoDevueltoALaDeuda`).
 * - «Esperar» no es definitivo (#241, «Esperar fijo», 03/12): con la diferencia en espera la coordinadora puede elegir «Descontar» mientras
 *   no llegue todo, y descuenta solo lo que sigue faltando (`decidir_lo_que_no_llego` decide sobre `monto_faltante − monto_llegado_tarde`).
 *   Lo descontado sí es definitivo (`PE009`). «Llegó antes» (#241): lo que llegó antes de decidir no se descuenta ni se espera.
 * - Sin datos de clientes: es plata y stock del colportor.
 */

/**
 * Los estados de un pedido, en el orden en que avanza (RECHAZADO sale del primero). BORRADOR es el del pedido que el
 * coordinador carga y todavía no autorizó. DESPACHADO queda en el sistema pero no se usa (Cristian, 03/12, docs#249): la
 * vista lo muestra como «Autorizado» para que ningún pedido desaparezca de la bandeja.
 */
export type EstadoDePedido = "BORRADOR" | "POR_AUTORIZAR" | "AUTORIZADO" | "DESPACHADO" | "RECIBIDO" | "RECHAZADO";

/** Una transferencia se autoriza (y ahí se ejecuta) o se rechaza. */
export type EstadoDeTransferencia = "POR_AUTORIZAR" | "AUTORIZADA" | "RECHAZADA";

export interface CiudadDePedidos {
  id: string;
  nombre: string;
  /** `null` cuando la ciudad no tiene departamento cargado. */
  departamento: string | null;
}

export interface LineaDePedido {
  /**
   * El producto del catálogo, para decirle a la base cuál es (`autorizar_pedido` recibe `producto_id`, no el nombre). Lo trae
   * la fuente real; la simulada no lo necesita.
   */
  productoId?: string;
  /** Producto del catálogo (nunca un combo: se piden sus productos). */
  nombre: string;
  /** Lo que pidió el colportor. */
  cantidad: number;
  /** Lo que cuesta de la casa editora, en pesos, por unidad. */
  costoUnitario: number;
}

/**
 * Una línea de un pedido. `cantidadAutorizada` es lo que se autorizó cuando el coordinador lo REDUJO (menor o igual a
 * `cantidad`, y 0 si se sacó el producto); sin ella (`null` o ausente) se autorizó lo pedido, o todavía no se decidió.
 */
export interface LineaDeUnPedido extends LineaDePedido {
  cantidadAutorizada?: number | null;
  /**
   * Lo que la colportora confirmó que le llegó (de 0 a lo autorizado). `null` o ausente = todavía no se recibió o la fuente no lo
   * trae: sin ese dato el pedido no se marca con diferencia.
   */
  cantidadRecibida?: number | null;
  /**
   * Lo que llegó DESPUÉS de lo que no llegó (#233, decisión de Cristian del 02/12, «Llegó tarde»): la segunda recepción, que
   * confirma la colportora desde su teléfono, solo por la diferencia que la coordinadora dejó en espera o descontó. De 0 a lo que
   * faltó en esta línea; `null` o ausente = no llegó nada más (o la fuente no lo trae). Cuenta también si llegó ANTES de que la
   * coordinadora decidiera (#241, decisión de Cristian del 03/12, «Llegó antes»): lo que se decide después es solo lo que sigue
   * faltando.
   */
  cantidadLlegadaTarde?: number | null;
}

/** Lo que decidió la coordinadora sobre lo que no llegó de un pedido recibido. */
export type DecisionDeLaDiferencia = "DESCONTADA" | "EN_ESPERA";

/** Cuánto tiene del producto quien pide, para ver si le falta. */
export interface StockDelProducto {
  /** Producto, o categoría cuando se cuentan juntos («revistas»). */
  nombre: string;
  cantidad: number;
}

export interface CuentaDelColportor {
  /** Lo que debe hoy (HU-CTA). Al autorizar el pedido se le suma el total. */
  deuda: number;
  porCobrar: number;
  /** Libros vendidos que todavía no entregó. */
  librosPorEntregar: number;
  /** El último depósito validado, con su día AAAA-MM-DD (hora de Montevideo); `null` si todavía no depositó. */
  ultimoDeposito: { dia: string; monto: number } | null;
}

export interface PedidoDeColportor {
  id: string;
  /** Como lo ve el coordinador: «#231». */
  numero: string;
  colportorId: string;
  colportorNombre: string;
  /** La ciudad de su zona; `null` si todavía no tiene zona asignada. */
  ciudadId: string | null;
  estado: EstadoDePedido;
  /** Cuándo lo envió el colportor (instante ISO). */
  enviadoEn: string;
  /**
   * Cuándo pasó al estado en que está (autorizado, despachado, recibido o rechazado); `null` mientras está por autorizar. En un
   * pedido despachado o recibido, la fuente real trae la hora de la entrega (`despachado_en`, `recibido_en`: la que confirmó la
   * colportora en su teléfono) y, si la base no la tiene (un pedido cargado ya recibido), la de la autorización.
   */
  resueltoEn: string | null;
  /** Lo que escribió quien lo rechazó; solo en RECHAZADO. */
  motivoDeRechazo: string | null;
  lineas: LineaDeUnPedido[];
  cuenta: CuentaDelColportor;
  /** El stock actual de los productos que pide. */
  stock: StockDelProducto[];
  /** Lo cargó el coordinador a nombre del colportor (origen COORDINADOR): no pasa por «Por autorizar». Ausente = lo armó el colportor. */
  cargadoPorElCoordinador?: boolean;
  /** La nota opcional de quien lo cargó («me lo pidió por teléfono»); solo en lo que carga el coordinador. */
  nota?: string | null;
  /**
   * Qué se decidió sobre lo que no llegó (#227); `null` o ausente = todavía no se decidió (o no hay diferencia). `decididaEn` es
   * `null` si la fuente no lo trae (la lista de la base no devuelve cuándo se decidió) y la vista no pone fecha.
   */
  decisionDeLaDiferencia?: { decision: DecisionDeLaDiferencia; decididaEn: string | null } | null;
  /**
   * Cuándo confirmó la colportora lo último que llegó tarde (instante ISO, #233); `null` o ausente si no lo trae la fuente (la
   * vista no pone fecha) o no llegó nada.
   */
  llegoTardeEn?: string | null;
  /**
   * Lo que volvió a la deuda del colportor al llegar lo que se había descontado (`monto_devuelto` de la 0217, #235), en pesos. Lo
   * guarda la base: el panel no lo calcula. Ausente = la fuente no lo trae (la simulada) y la vista usa el valor de lo que llegó.
   */
  montoDevueltoALaDeuda?: number | null;
}

export interface LineaDeTransferencia extends LineaDePedido {
  /** Unidades de este producto que tiene quien da. */
  tieneQuienDa: number;
  /** Unidades de este producto que quien recibe debe entregar. */
  debeEntregarQuienRecibe: number;
  /** Unidades de este producto que ya tiene quien recibe. */
  tieneQuienRecibe: number;
}

export interface TransferenciaDeStock {
  id: string;
  /** Como lo ve el coordinador: «T-18». */
  numero: string;
  deId: string;
  deNombre: string;
  aId: string;
  aNombre: string;
  /** La ciudad de quien da; `null` si no tiene zona. */
  ciudadId: string | null;
  estado: EstadoDeTransferencia;
  pedidaEn: string;
  resueltaEn: string | null;
  motivoDeRechazo: string | null;
  lineas: LineaDeTransferencia[];
}

/** El límite de deuda más alto que se acepta (nueve cifras): lo que pasa de ahí es un error de tipeo. */
export const LIMITE_DE_DEUDA_MAXIMO = 999_999_999;

/** Un colportor al que el coordinador le puede cargar un pedido, con su cuenta para ver cómo queda con el pedido. */
export interface ColportorParaPedir {
  id: string;
  nombre: string;
  /** La ciudad de su zona; `null` si todavía no tiene zona. */
  ciudadId: string | null;
  cuenta: CuentaDelColportor;
  /** Cuánto tiene de cada producto (por `nombre`); el que no figura cuenta como cero. */
  stock: StockDelProducto[];
}

/** Un producto que se puede pedir (nunca un combo: se piden sus productos), con el costo de la casa editora. */
export interface ProductoParaPedir {
  id: string;
  nombre: string;
  categoria: "LIBRO" | "REVISTA";
  /** El costo de la casa editora, en pesos, por unidad (dato del producto: nadie lo tipea en el pedido). */
  costoUnitario: number;
}

/** A quién y qué se puede pedir al cargar un pedido a nombre del colportor. */
export interface ParaCargarPedido {
  colportores: ColportorParaPedir[];
  productos: ProductoParaPedir[];
}

export interface DatosDePedidos {
  campaniaId: string;
  /** Límite de deuda por colportor, con el pedido incluido; `null` si no hay. Solo avisa. Único para toda la campaña. */
  limiteDeDeuda: number | null;
  /**
   * La fuente no pudo leer el límite (hoy ninguna RPC se lo da al panel: front-coordinadores-web#215, pendiente P1): `limiteDeDeuda`
   * no dice nada y la vista no afirma «sin límite fijado» ni avisa de nada con él. Ausente = el límite se leyó.
   */
  limiteSinLeer?: boolean;
  /** El nombre de la campaña («Primavera 2026»), para el aviso de quien edita el límite; ausente si no se sabe. */
  campaniaNombre?: string | null;
  /** El instante en que se armaron estos datos (ISO): de acá salen los «hace 3 h» y los «ayer». */
  ahora: string;
  ciudades: CiudadDePedidos[];
  pedidos: PedidoDeColportor[];
  transferencias: TransferenciaDeStock[];
  /** Con esto la vista ofrece «+ Cargar pedido»; ausente = la fuente no puede cargarlo y el botón queda como acción no disponible. */
  paraCargarPedido?: ParaCargarPedido;
}

export interface FuenteDatosPedidos {
  /** `null` cuando el coordinador no tiene una campaña en curso ni por empezar. */
  obtenerPedidos(): Promise<DatosDePedidos | null>;
}

// ---------------------------------------------------------------------------------------------------------------------
// Escrituras
// ---------------------------------------------------------------------------------------------------------------------

export type TipoDeSolicitud = "pedido" | "transferencia";

/** Cuánto se autoriza de un producto de un pedido reducido (0 = se saca del pedido). */
export interface CantidadAutorizada {
  nombre: string;
  /** El producto (`producto_id`) de la línea, si la fuente lo trae: es lo que recibe `autorizar_pedido`. */
  productoId?: string;
  cantidad: number;
}

/**
 * La decisión del coordinador sobre algo que está por autorizar. `cantidades` solo va en un pedido autorizado REDUCIDO (una
 * por cada línea del pedido); sin ella se autoriza lo pedido.
 */
export type DecisionDeSolicitud =
  | { tipo: TipoDeSolicitud; id: string; accion: "autorizar"; cantidades?: CantidadAutorizada[] }
  | { tipo: TipoDeSolicitud; id: string; accion: "rechazar"; motivo: string };

/** Cómo quedó después de la decisión. */
export interface SolicitudResuelta {
  tipo: TipoDeSolicitud;
  id: string;
  /** El estado nuevo: AUTORIZADO / RECHAZADO en un pedido, AUTORIZADA / RECHAZADA en una transferencia. */
  estado: "AUTORIZADO" | "AUTORIZADA" | "RECHAZADO" | "RECHAZADA";
  /** Instante ISO de la decisión. */
  resueltoEn: string;
  motivoDeRechazo: string | null;
  /** Lo que se autorizó de cada producto, solo en un pedido autorizado reducido. */
  cantidades?: CantidadAutorizada[];
}

/** El tope de unidades de un producto en un pedido que se carga: lo que pasa de ahí es un error de tipeo. */
export const MAXIMO_DE_UNIDADES_POR_PRODUCTO = 9999;

/** La nota opcional de un pedido que carga el coordinador: igual de corta que el motivo de un rechazo. */
export const MAXIMO_DE_LA_NOTA_DEL_PEDIDO = 500;

/**
 * Un pedido que el coordinador carga a nombre del colportor. Sin `id` es uno nuevo; con `id` es un borrador que se vuelve a
 * guardar o se autoriza. `autorizar` lo autoriza en el mismo paso (la autorización es solo para lo que pide el colportor,
 * Cristian 04/12); sin él queda en BORRADOR, que no suma deuda y el colportor no ve. Solo ids y cantidades: el costo y la deuda
 * los pone la base.
 */
export interface PedidoNuevo {
  id?: string;
  colportorId: string;
  nota: string | null;
  lineas: Array<{ productoId: string; nombre: string; cantidad: number }>;
  autorizar: boolean;
}

/** Cómo quedó lo que se cargó: el número que le dio la base y el estado en que quedó. */
export interface PedidoCargado {
  id: string;
  numero: string;
  estado: "BORRADOR" | "AUTORIZADO";
  /** Instante ISO en que quedó cargado. */
  cargadoEn: string;
}

/** Por qué no se pudo guardar: sin conexión (se reintenta igual) o rechazado por el servidor (trae su texto). */
export type CausaDeFalla = "sin-conexion" | "rechazado";

export type ResultadoDeAccion<T> =
  | { ok: true; valor: T }
  | {
      ok: false;
      causa: CausaDeFalla;
      mensaje?: string;
      /**
       * Lo que no llegó de este pedido ya estaba decidido por otra persona (la base dice `PE009`, #241): la vista cierra la
       * confirmación y, si la fuente puede (`releerPedido`), vuelve a leer el pedido para mostrarlo como quedó.
       */
      yaDecidido?: boolean;
    };

/** La decisión sobre lo que no llegó de un pedido recibido: descontarlo de la deuda o esperar lo que falta. */
export interface DecisionDeDiferencia {
  pedidoId: string;
  accion: "descontar" | "esperar";
}

/** Cómo quedó: `montoDescontado` es lo que bajó la deuda ($U, solo lo que seguía faltando; 0 si se espera). */
export interface DiferenciaResuelta {
  pedidoId: string;
  decision: DecisionDeLaDiferencia;
  /** Instante ISO de la decisión. */
  decididaEn: string;
  montoDescontado: number;
}

/** Escrituras de la vista. La fuente simulada las resuelve en el navegador; la real serán server actions. */
export interface AccionesPedidos {
  decidir(decision: DecisionDeSolicitud): Promise<ResultadoDeAccion<SolicitudResuelta>>;
  /**
   * Cambia el límite de deuda por colportor, único para toda la campaña (42A·02), o lo quita con `null` («Quitar el límite»; el
   * 0 es un límite: cualquier pedido avisa). Devuelve el límite que quedó (`null` = sin límite). Si la fuente no lo trae, la vista
   * deja «Editar» como una acción no disponible. `campaniaId` es la campaña que la vista tiene abierta: la fuente real cambia el
   * límite de ESA campaña, no de la que haya elegido después en el topbar.
   */
  editarLimite?(limite: number | null, campaniaId?: string): Promise<ResultadoDeAccion<{ limiteDeDeuda: number | null }>>;
  /**
   * Carga un pedido a nombre del colportor (HU-STK-001): lo guarda como borrador o lo autoriza en el mismo paso, según
   * `autorizar`. Si la fuente no lo trae, la vista deja «+ Cargar pedido» como una acción no disponible.
   */
  cargarPedido?(pedido: PedidoNuevo): Promise<ResultadoDeAccion<PedidoCargado>>;
  /** Borra un borrador que cargó el coordinador (nunca uno que ya se autorizó). */
  eliminarBorrador?(id: string): Promise<ResultadoDeAccion<{ id: string }>>;
  /**
   * Decide qué pasa con lo que no llegó de un pedido recibido (#227): «descontar» baja la deuda por lo que sigue faltando y queda en
   * el registro de la base; «esperar» deja el pedido con lo pendiente de llegar. Solo «descontar» es definitivo: un pedido en espera
   * puede pasar a «descontar» mientras no llegue todo (#241); uno ya descontado no se cambia. Si la fuente no la trae, la vista deja
   * los botones como acciones no disponibles.
   */
  decidirDiferencia?(decision: DecisionDeDiferencia): Promise<ResultadoDeAccion<DiferenciaResuelta>>;
  /**
   * Vuelve a leer UN pedido de la base (#241): lo usa la vista cuando otra coordinadora ya decidió lo que no llegó (`yaDecidido`),
   * para mostrarlo como quedó sin recargar toda la lista. Si la fuente no la trae, la vista pide recargar la lista.
   */
  releerPedido?(pedidoId: string): Promise<ResultadoDeAccion<PedidoDeColportor>>;
}
