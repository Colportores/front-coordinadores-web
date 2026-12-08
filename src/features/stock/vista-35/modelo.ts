import {
  LIMITE_DE_DEUDA_MAXIMO,
  MAXIMO_DE_LA_NOTA_DEL_PEDIDO,
  MAXIMO_DE_UNIDADES_POR_PRODUCTO,
  type CantidadAutorizada,
  type ColportorParaPedir,
  type DatosDePedidos,
  type DecisionDeLaDiferencia,
  type DecisionDeSolicitud,
  type ParaCargarPedido,
  type PedidoCargado,
  type DiferenciaResuelta,
  type PedidoDeColportor,
  type PedidoNuevo,
  type ProductoParaPedir,
  type SolicitudResuelta,
  type TipoDeSolicitud,
  type TransferenciaDeStock,
} from "@/datos/stock/pedidos/contrato";
import { diferenciaDeRecepcion, type DiferenciaDeRecepcion } from "@/datos/stock/pedidos/diferencia";
import { diasEntre, diaYMes } from "@/lib/dias";

import {
  AMBITO_TODAS,
  claveDeDepartamento,
  formatearCantidad,
  mismoAmbito,
  pluralProductos,
  type Ambito,
  type GrupoLista,
  type ModeloLista,
  type NodoLista,
} from "../vista-34/modelo";

/**
 * Lo que arma la vista 35 (HU-STK-001 · HU-STK-003 · HU-STK-005) a partir de los datos: qué mira (todas las ciudades, un
 * departamento, una ciudad o los colportores sin ciudad), la lista de ciudades, las pestañas por estado, la bandeja y el
 * detalle de lo elegido con el contexto para decidir. Todo puro: cambiar de ciudad o de pestaña no pide nada al servidor.
 *
 * Las cuentas y los textos son los del canvas (`35 Pedidos y Transferencias.dc.html`, opción A):
 * - El límite es de deuda total con el pedido incluido, vale para toda la campaña y solo avisa («△ Supera el límite»).
 * - El «N por autorizar» de la lista de ciudades y del subtítulo cuenta pedidos y transferencias; la pestaña «Por autorizar» y las
 *   demás de estado muestran solo pedidos; «Transferencias», solo ellas. Cuando «Por autorizar» queda vacía y hay transferencias
 *   por autorizar, el vacío lo dice y lleva a «Transferencias» (decisión de la revisión, P1 §2).
 * - El costo unitario es el de la casa editora; la deuda de un pedido es lo que cuesta, y en una transferencia pasa del
 *   que da al que recibe.
 */

export { AMBITO_TODAS, mismoAmbito, type Ambito };

const ORDEN = new Intl.Collator("es", { sensitivity: "base" });

/** Cuántos caracteres admite el motivo de un rechazo: lo que llega al colportor tiene que ser corto de leer. */
export const MAXIMO_DEL_MOTIVO = 500;

export const money = (n: number): string => `$U ${formatearCantidad(n)}`;

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/** Una cantidad que no es un entero positivo (negativa, NaN) cuenta como cero: no hay pedidos ni stock negativos. */
function cantidad(n: number): number {
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

/** Un monto que no es un número positivo cuenta como cero. */
function monto(n: number): number {
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}

const aCentavos = (n: number): number => Math.round(n * 100) / 100;

const primerNombre = (nombre: string) => nombre.trim().split(/\s+/)[0] ?? nombre;

// ---------------------------------------------------------------------------------------------------------------------
// Fechas (hora de Montevideo, UTC-3 todo el año)
// ---------------------------------------------------------------------------------------------------------------------

const TRES_HORAS = 3 * 3_600_000;

function enMontevideo(instante: number): string {
  return new Date(instante - TRES_HORAS).toISOString();
}

/** El día de Montevideo de un instante ISO como AAAA-MM-DD; `null` si el texto no es una fecha. */
export function diaDeInstante(iso: string): string | null {
  const t = Date.parse(iso);
  return Number.isNaN(t) ? null : enMontevideo(t).slice(0, 10);
}

/** «02/10» (el día de Montevideo del instante); vacío si no es una fecha. */
export function diaYMesDeInstante(iso: string): string {
  const dia = diaDeInstante(iso);
  return dia === null ? "" : diaYMes(dia);
}

/**
 * Cuándo se envió, como lo dice el canvas: «hace 12 min», «hace 3 h», «ayer 19:20», «hace 3 días» y, pasada la semana, el día
 * («15/10»).
 */
export function textoDeCuando(iso: string, ahora: Date): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "";
  const minutos = Math.floor((ahora.getTime() - t) / 60_000);
  if (minutos < 1) return "hace un momento";
  if (minutos < 60) return `hace ${minutos} min`;
  const dias = diasEntre(enMontevideo(t).slice(0, 10), enMontevideo(ahora.getTime()).slice(0, 10));
  if (dias <= 0) return `hace ${Math.floor(minutos / 60)} h`;
  if (dias === 1) return `ayer ${enMontevideo(t).slice(11, 16)}`;
  if (dias < 7) return `hace ${dias} días`;
  return diaYMes(enMontevideo(t).slice(0, 10));
}

// ---------------------------------------------------------------------------------------------------------------------
// Las solicitudes (pedidos y transferencias) con el mismo molde
// ---------------------------------------------------------------------------------------------------------------------

/** Los estados de los dos: el de una transferencia autorizada o rechazada se llama como el de un pedido. */
export type Estado = "BOR" | "PEND" | "AUT" | "REC" | "RECH";

// «Despachado» queda en el sistema pero no se usa (Cristian, 03/12, docs#249): un pedido que la base traiga despachado se ve
// «Autorizado» (el colportor ya confirma lo recibido desde ahí) y no desaparece de la bandeja.
const ESTADO_DE_PEDIDO = { BORRADOR: "BOR", POR_AUTORIZAR: "PEND", AUTORIZADO: "AUT", DESPACHADO: "AUT", RECIBIDO: "REC", RECHAZADO: "RECH" } as const;
const ESTADO_DE_TRANSFERENCIA = { POR_AUTORIZAR: "PEND", AUTORIZADA: "AUT", RECHAZADA: "RECH" } as const;

export interface Linea {
  /** El producto de la base, si la fuente lo trae (lo que recibe `autorizar_pedido`). */
  productoId?: string;
  nombre: string;
  /** Lo que pidió el colportor. */
  pedida: number;
  /** Lo que cuenta: lo autorizado si el pedido se autorizó reducido, y si no lo pedido. */
  cantidad: number;
  costo: number;
}

/** Lo que no llegó de un pedido recibido y en qué está: sin decidir, descontado de la deuda o esperando lo que falta (#227). */
export interface DiferenciaDePedido extends DiferenciaDeRecepcion {
  estado: "PENDIENTE" | DecisionDeLaDiferencia;
  /** Instante ISO de la decisión; `null` mientras está sin decidir. */
  decididaEn: string | null;
  /** Cuándo confirmó la colportora lo último que llegó tarde (#233); `null` si no llegó nada o la fuente no lo trae. */
  llegoTardeEn: string | null;
  /** Lo que volvió a la deuda al llegar lo descontado, en pesos: el monto que guarda la base (#235) o, si la fuente no lo trae, el de lo que llegó. */
  montoVolvioALaDeuda: number;
  /**
   * Lo que llegó ANTES de que la coordinadora decidiera (#241, «Llegó antes»), a costo de la casa editora: lo que llegó menos lo que
   * volvió a la deuda. Solo tiene sentido con la diferencia descontada; en las demás es 0.
   */
  montoLlegoAntes: number;
  /** Lo que bajó la deuda al descontar: lo que seguía faltando en ese momento. 0 si no está descontada. */
  montoDescontado: number;
}

export interface Solicitud {
  /** Único entre pedidos y transferencias: `pedido:ID` / `transferencia:ID`. */
  clave: string;
  tipo: TipoDeSolicitud;
  id: string;
  numero: string;
  /** Quien pide (un pedido) o quien da (una transferencia). */
  colportor: string;
  ciudadId: string | null;
  ciudadNombre: string | null;
  estado: Estado;
  /** Cuándo se envió o se pidió (instante ISO). */
  desde: string;
  resueltoEn: string | null;
  motivoDeRechazo: string | null;
  lineas: Linea[];
  /** Lo que cuesta lo que cuenta (`cantidad`), no lo pedido. */
  total: number;
  /** Se autorizó con menos de lo que pidió (alguna línea con `cantidad` menor que `pedida`). */
  reducido: boolean;
  /** Solo en un pedido recibido al que le faltó algo (y la fuente lo sabe): lo que no llegó. */
  diferencia: DiferenciaDePedido | null;
  /** Solo en un pedido. */
  pedido: PedidoDeColportor | null;
  /** Solo en una transferencia. */
  transferencia: TransferenciaDeStock | null;
}

/**
 * Las líneas de un pedido o una transferencia. Con `conAutorizada`, lo autorizado reemplaza a lo pedido (nunca lo pasa); sin
 * él (un pedido que todavía no se autorizó, o rechazado) cuenta lo pedido.
 */
function lineasDe(
  xs: ReadonlyArray<{ productoId?: string; nombre: string; cantidad: number; costoUnitario: number; cantidadAutorizada?: number | null }>,
  conAutorizada = false,
): Linea[] {
  return xs.map((l) => {
    const pedida = cantidad(l.cantidad);
    const autorizada = conAutorizada && typeof l.cantidadAutorizada === "number" ? Math.min(cantidad(l.cantidadAutorizada), pedida) : pedida;
    return { ...(l.productoId === undefined ? {} : { productoId: l.productoId }), nombre: l.nombre, pedida, cantidad: autorizada, costo: monto(l.costoUnitario) };
  });
}

const totalDe = (lineas: Linea[]) => lineas.reduce((suma, l) => suma + l.cantidad * l.costo, 0);
const unidadesDe = (lineas: Linea[]) => lineas.reduce((suma, l) => suma + l.cantidad, 0);
const unidadesPedidasDe = (lineas: Linea[]) => lineas.reduce((suma, l) => suma + l.pedida, 0);
const hayReduccion = (lineas: Linea[]) => lineas.some((l) => l.cantidad < l.pedida);

export interface CiudadConSolicitudes {
  id: string;
  nombre: string;
  departamento: string | null;
  claveDepartamento: string | null;
  solicitudes: Solicitud[];
}

export interface Mundo {
  campaniaId: string;
  limite: number | null;
  /** La fuente no pudo leer el límite (`DatosDePedidos.limiteSinLeer`): `limite` no dice nada. */
  limiteSinLeer: boolean;
  ahora: Date;
  /** Departamento primero (A-Z), después ciudad (A-Z); las ciudades sin departamento, al final. */
  ciudades: CiudadConSolicitudes[];
  sinCiudad: Solicitud[];
  todas: Solicitud[];
}

function diferenciaDe(p: PedidoDeColportor): DiferenciaDePedido | null {
  const d = diferenciaDeRecepcion(p);
  if (!d) return null;
  const decision = p.decisionDeLaDiferencia;
  const estado = decision?.decision ?? "PENDIENTE";
  const montoVolvioALaDeuda = p.montoDevueltoALaDeuda ?? d.montoLlegoTarde;
  // Lo que llegó antes de descontar no vuelve a la deuda (nunca estuvo descontado): lo descontado es lo que seguía faltando entonces.
  const montoLlegoAntes = estado === "DESCONTADA" ? Math.max(0, aCentavos(d.montoLlegoTarde - montoVolvioALaDeuda)) : 0;
  return {
    ...d,
    estado,
    decididaEn: decision?.decididaEn ?? null,
    llegoTardeEn: d.unidadesLlegaronTarde > 0 ? (p.llegoTardeEn ?? null) : null,
    montoVolvioALaDeuda,
    montoLlegoAntes,
    montoDescontado: estado === "DESCONTADA" ? aCentavos(d.monto - montoLlegoAntes) : 0,
  };
}

export function construirMundo(datos: DatosDePedidos): Mundo {
  const ciudades: CiudadConSolicitudes[] = datos.ciudades.map((c) => {
    const departamento = c.departamento === null ? null : c.departamento.trim().replace(/\s+/g, " ");
    return {
      id: c.id,
      nombre: c.nombre,
      departamento,
      claveDepartamento: departamento === null || claveDeDepartamento(departamento) === "" ? null : claveDeDepartamento(departamento),
      solicitudes: [],
    };
  });
  ciudades.sort((a, b) => {
    if (a.claveDepartamento === null && b.claveDepartamento !== null) return 1;
    if (a.claveDepartamento !== null && b.claveDepartamento === null) return -1;
    return ORDEN.compare(a.departamento ?? "", b.departamento ?? "") || ORDEN.compare(a.nombre, b.nombre);
  });

  const solicitudes: Solicitud[] = [];
  const vistas = new Set<string>();
  const ubicar = (ciudadId: string | null) => (ciudadId === null ? undefined : ciudades.find((c) => c.id === ciudadId));
  const base = (clave: string) => !vistas.has(clave) && vistas.add(clave);

  for (const p of datos.pedidos) {
    // El mismo pedido dos veces cuenta una sola.
    if (!base(`pedido:${p.id}`)) continue;
    const ciudad = ubicar(p.ciudadId);
    // Lo autorizado solo cuenta cuando el pedido pasó por «Autorizado» (o más adelante): por autorizar o rechazado, vale lo pedido.
    const lineas = lineasDe(p.lineas, p.estado === "AUTORIZADO" || p.estado === "DESPACHADO" || p.estado === "RECIBIDO");
    solicitudes.push({
      clave: `pedido:${p.id}`,
      tipo: "pedido",
      id: p.id,
      numero: p.numero,
      colportor: p.colportorNombre,
      ciudadId: ciudad?.id ?? null,
      ciudadNombre: ciudad?.nombre ?? null,
      estado: ESTADO_DE_PEDIDO[p.estado] ?? "PEND",
      desde: p.enviadoEn,
      resueltoEn: p.resueltoEn,
      motivoDeRechazo: p.motivoDeRechazo,
      lineas,
      total: totalDe(lineas),
      reducido: hayReduccion(lineas),
      diferencia: diferenciaDe(p),
      pedido: p,
      transferencia: null,
    });
  }
  for (const t of datos.transferencias) {
    if (!base(`transferencia:${t.id}`)) continue;
    const ciudad = ubicar(t.ciudadId);
    const lineas = lineasDe(t.lineas);
    solicitudes.push({
      clave: `transferencia:${t.id}`,
      tipo: "transferencia",
      id: t.id,
      numero: t.numero,
      colportor: t.deNombre,
      ciudadId: ciudad?.id ?? null,
      ciudadNombre: ciudad?.nombre ?? null,
      estado: ESTADO_DE_TRANSFERENCIA[t.estado] ?? "PEND",
      desde: t.pedidaEn,
      resueltoEn: t.resueltaEn,
      motivoDeRechazo: t.motivoDeRechazo,
      lineas,
      total: totalDe(lineas),
      reducido: false,
      diferencia: null,
      pedido: null,
      transferencia: t,
    });
  }
  // Lo más nuevo arriba, como la bandeja del canvas. Empatadas, por número, para que el orden no dependa de cómo vengan.
  solicitudes.sort((a, b) => (Date.parse(b.desde) || 0) - (Date.parse(a.desde) || 0) || ORDEN.compare(b.numero, a.numero));

  const sinCiudad: Solicitud[] = [];
  for (const s of solicitudes) {
    const ciudad = ubicar(s.ciudadId);
    if (ciudad) ciudad.solicitudes.push(s);
    else sinCiudad.push(s);
  }
  // Solo `null` (o un valor que no es un monto) es «sin límite»: un límite en cero es un límite, y todo pedido con deuda lo supera.
  const limite = datos.limiteDeDeuda === null || !Number.isFinite(datos.limiteDeDeuda) || datos.limiteDeDeuda < 0 ? null : Math.round(datos.limiteDeDeuda);
  const ahora = new Date(datos.ahora);
  return {
    campaniaId: datos.campaniaId,
    limite,
    limiteSinLeer: datos.limiteSinLeer === true && limite === null,
    ahora: Number.isNaN(ahora.getTime()) ? new Date(0) : ahora,
    ciudades,
    sinCiudad,
    todas: solicitudes,
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Qué se mira
// ---------------------------------------------------------------------------------------------------------------------

export interface AmbitoResuelto {
  ambito: Ambito;
  titulo: string;
  subtitulo: string;
  /** «Rivera», «el departamento Artigas»: para completar «No hay pedidos … en ___». */
  lugar: string;
  solicitudes: Solicitud[];
}

export const porAutorizar = (solicitudes: Solicitud[]) => solicitudes.filter((s) => s.estado === "PEND").length;

/** Los departamentos con más de una ciudad: son los únicos que ofrecen «Todo el departamento». */
function departamentosConVarias(mundo: Mundo): Map<string, { etiqueta: string; ciudades: CiudadConSolicitudes[] }> {
  const porClave = new Map<string, { etiqueta: string; ciudades: CiudadConSolicitudes[] }>();
  for (const c of mundo.ciudades) {
    if (c.claveDepartamento === null || c.departamento === null) continue;
    const grupo = porClave.get(c.claveDepartamento) ?? { etiqueta: c.departamento, ciudades: [] };
    grupo.ciudades.push(c);
    porClave.set(c.claveDepartamento, grupo);
  }
  for (const [clave, grupo] of porClave) if (grupo.ciudades.length < 2) porClave.delete(clave);
  return porClave;
}

/** Un ámbito que ya no existe en los datos (la ciudad o el departamento desaparecieron) vuelve a «todas». */
export function resolverAmbito(mundo: Mundo, ambito: Ambito): AmbitoResuelto {
  const armar = (a: Ambito, titulo: string, lugar: string, solicitudes: Solicitud[]): AmbitoResuelto => ({
    ambito: a,
    titulo,
    lugar,
    solicitudes,
    subtitulo: `${porAutorizar(solicitudes)} por autorizar · ${solicitudes.length} en la campaña`,
  });
  if (ambito.tipo === "departamento") {
    const grupo = departamentosConVarias(mundo).get(ambito.clave);
    if (grupo) {
      const ids = new Set(grupo.ciudades.map((c) => c.id));
      return armar(ambito, `Departamento ${grupo.etiqueta}`, `el departamento ${grupo.etiqueta}`, mundo.todas.filter((s) => s.ciudadId !== null && ids.has(s.ciudadId)));
    }
  }
  if (ambito.tipo === "ciudad") {
    const ciudad = mundo.ciudades.find((c) => c.id === ambito.ciudadId);
    if (ciudad) return armar(ambito, ciudad.nombre, ciudad.nombre, ciudad.solicitudes);
  }
  if (ambito.tipo === "sin-ciudad" && mundo.sinCiudad.length > 0) {
    return armar(ambito, "Sin ciudad", "los colportores sin ciudad", mundo.sinCiudad);
  }
  return armar(AMBITO_TODAS, "Todas las ciudades", "la campaña", mundo.todas);
}

// ---------------------------------------------------------------------------------------------------------------------
// Lista de ciudades
// ---------------------------------------------------------------------------------------------------------------------

const detallePorAutorizar = (solicitudes: Solicitud[]) => {
  const n = porAutorizar(solicitudes);
  return n > 0 ? `${n} por autorizar` : "";
};

export function construirLista(mundo: Mundo, resuelto: AmbitoResuelto): ModeloLista {
  const nodo = (clave: string, ambito: Ambito, nombre: string, solicitudes: Solicitud[]): NodoLista => ({
    clave,
    ambito,
    nombre,
    detalle: detallePorAutorizar(solicitudes),
    seleccionado: mismoAmbito(ambito, resuelto.ambito),
  });
  const conVarias = departamentosConVarias(mundo);
  const grupos: GrupoLista[] = [];
  for (const ciudad of mundo.ciudades) {
    const claveGrupo = ciudad.claveDepartamento ?? "sin-departamento";
    let grupo = grupos.find((g) => g.clave === claveGrupo);
    if (!grupo) {
      grupo = { clave: claveGrupo, titulo: ciudad.departamento === null ? null : `DEPTO. ${ciudad.departamento.toLocaleUpperCase("es")}`, nodos: [] };
      grupos.push(grupo);
      const varias = ciudad.claveDepartamento === null ? undefined : conVarias.get(ciudad.claveDepartamento);
      if (ciudad.claveDepartamento !== null && varias) {
        const ids = new Set(varias.ciudades.map((c) => c.id));
        grupo.nodos.push(
          nodo(`departamento:${ciudad.claveDepartamento}`, { tipo: "departamento", clave: ciudad.claveDepartamento }, "Todo el departamento", mundo.todas.filter((s) => s.ciudadId !== null && ids.has(s.ciudadId))),
        );
      }
    }
    grupo.nodos.push(nodo(`ciudad:${ciudad.id}`, { tipo: "ciudad", ciudadId: ciudad.id }, ciudad.nombre, ciudad.solicitudes));
  }
  if (mundo.sinCiudad.length > 0) {
    grupos.push({ clave: "sin-ciudad", titulo: null, nodos: [nodo("sin-ciudad", { tipo: "sin-ciudad" }, "Sin ciudad", mundo.sinCiudad)] });
  }
  return { todas: nodo("todas", AMBITO_TODAS, "Todas las ciudades", mundo.todas), grupos };
}

// ---------------------------------------------------------------------------------------------------------------------
// Pestañas y bandeja
// ---------------------------------------------------------------------------------------------------------------------

export type Pestana = "ALL" | "BOR" | "PEND" | "AUT" | "REC" | "RECH" | "TRF";

export const PESTANAS: ReadonlyArray<{ id: Pestana; rotulo: string }> = [
  { id: "ALL", rotulo: "Todos" },
  { id: "BOR", rotulo: "Borradores" },
  { id: "PEND", rotulo: "Por autorizar" },
  { id: "AUT", rotulo: "Autorizados" },
  { id: "REC", rotulo: "Recibidos" },
  { id: "RECH", rotulo: "Rechazados" },
  { id: "TRF", rotulo: "Transferencias" },
];

export function estaEnPestana(s: Solicitud, pestana: Pestana): boolean {
  if (pestana === "TRF") return s.tipo === "transferencia";
  if (s.tipo !== "pedido") return false;
  return pestana === "ALL" || s.estado === pestana;
}

export const solicitudesDe = (resuelto: AmbitoResuelto, pestana: Pestana) => resuelto.solicitudes.filter((s) => estaEnPestana(s, pestana));

export function contarPestanas(resuelto: AmbitoResuelto): Array<{ id: Pestana; rotulo: string; n: number }> {
  return PESTANAS.map((p) => ({ ...p, n: solicitudesDe(resuelto, p.id).length }));
}

/** Lo que dice la lista cuando una pestaña está vacía: dice qué pasa, no solo que no hay nada. */
export function textoDePestanaVacia(pestana: Pestana, lugar: string, transferenciasPorAutorizar = 0): string {
  switch (pestana) {
    case "ALL":
      return `Todavía no hay pedidos en ${lugar}. Cuando un colportor arme uno desde su teléfono, aparece acá.`;
    case "BOR":
      return `No tenés borradores en ${lugar}. Un pedido que cargues y no termines queda acá, y solo lo ves vos.`;
    case "PEND":
      return transferenciasPorAutorizar > 0
        ? `No hay pedidos por autorizar en ${lugar}. Tenés ${transferenciasPorAutorizar} ${transferenciasPorAutorizar === 1 ? "transferencia" : "transferencias"} por autorizar.`
        : `No hay pedidos por autorizar en ${lugar}.`;
    case "AUT":
      return `No hay pedidos autorizados en ${lugar}.`;
    case "REC":
      return `No hay pedidos recibidos en ${lugar}.`;
    case "RECH":
      return `No hay pedidos rechazados en ${lugar}.`;
    case "TRF":
      return `No hay transferencias en ${lugar}.`;
  }
}

export type Tono = "neutro" | "alerta" | "info" | "exito" | "peligro";

export interface Etiqueta {
  texto: string;
  tono: Tono;
}

/** Un pedido por autorizar que con su total deja la deuda por encima del límite. Las transferencias no tienen límite. */
export function superaElLimite(s: Solicitud, limite: number | null): boolean {
  return limite !== null && s.tipo === "pedido" && s.estado === "PEND" && deudaConElPedido(s) > limite;
}

function deudaConElPedido(s: Solicitud): number {
  return monto(s.pedido?.cuenta.deuda ?? 0) + s.total;
}

export function etiquetaDe(s: Solicitud, limite: number | null): Etiqueta {
  if (superaElLimite(s, limite)) return { texto: "△ Supera el límite", tono: "alerta" };
  const femenino = s.tipo === "transferencia";
  switch (s.estado) {
    case "BOR":
      return { texto: "Borrador", tono: "neutro" };
    case "PEND":
      return { texto: "Por autorizar", tono: "alerta" };
    case "AUT":
      return { texto: femenino ? "Autorizada" : "Autorizado", tono: "info" };
    case "REC":
      return { texto: "Recibido", tono: "exito" };
    case "RECH":
      return { texto: femenino ? "Rechazada" : "Rechazado", tono: "peligro" };
  }
}

/**
 * La marca de un pedido recibido al que le faltó algo (#227): «Faltan 2» mientras la coordinadora no decidió y «Esperando 2» si
 * dejó esperar lo que falta; los dos cuentan solo lo que sigue sin llegar, si ya llegó una parte (#233, #241). «Esperando» queda hasta
 * que se descuente o llegue todo (#241). Si llegó todo antes de decidir, no hay marca. Si después llegó todo, «Llegó» (#233): la diferencia
 * se cerró y ya no hay nada que decidir ni esperar. Descontado (con o sin una parte que llegó tarde), ya no se marca: no queda nada
 * por hacer.
 */
export function marcaDe(s: Solicitud): Etiqueta | null {
  const d = s.diferencia;
  if (!d) return null;
  const cerrada = d.unidadesLlegaronTarde > 0 && d.unidadesSiguenFaltando === 0;
  // Llegó todo antes de que la coordinadora decidiera (#241): no queda nada por decidir ni por esperar, y tampoco hay marca.
  if (cerrada) return d.estado === "PENDIENTE" ? null : { texto: "Llegó", tono: "exito" };
  if (d.estado === "DESCONTADA") return null;
  return d.estado === "EN_ESPERA" ? { texto: `Esperando ${d.unidadesSiguenFaltando}`, tono: "info" } : { texto: `Faltan ${d.unidadesSiguenFaltando}`, tono: "alerta" };
}

export interface Fila {
  clave: string;
  numero: string;
  quien: string;
  que: string;
  monto: string;
  cuando: string;
  etiqueta: Etiqueta;
  /** Lo que le falta decidir o esperar a un pedido recibido con diferencia; `null` en el resto. */
  marca: Etiqueta | null;
}

function resumenDeLineas(s: Solicitud): string {
  const unidades = unidadesDe(s.lineas);
  if (s.tipo === "transferencia" && s.lineas.length === 1) return `${s.lineas[0].cantidad} × ${s.lineas[0].nombre}`;
  // Reducido (42A·01): «27 de 32 unidades · reducido», con los productos que de verdad se autorizaron.
  if (s.reducido) return `${pluralProductos(s.lineas.filter((l) => l.cantidad > 0).length)} · ${unidades} de ${unidadesPedidasDe(s.lineas)} unidades · reducido`;
  return `${pluralProductos(s.lineas.length)} · ${plural(unidades, "unidad", "unidades")}`;
}

export function construirFilas(mundo: Mundo, solicitudes: Solicitud[]): Fila[] {
  return solicitudes.map((s) => ({
    clave: s.clave,
    numero: s.numero,
    quien: s.transferencia ? `${s.transferencia.deNombre} → ${s.transferencia.aNombre}` : s.colportor,
    que: resumenDeLineas(s),
    monto: money(s.total),
    cuando: textoDeCuando(s.desde, mundo.ahora),
    etiqueta: etiquetaDe(s, mundo.limite),
    marca: marcaDe(s),
  }));
}

/** La solicitud que se ve abierta: la elegida si sigue en la lista, y si no la primera (el canvas abre siempre una). */
export function claveVigente(filas: Fila[], elegida: string | null): string | null {
  if (elegida !== null && filas.some((f) => f.clave === elegida)) return elegida;
  return filas[0]?.clave ?? null;
}

/** A quién pasa el foco cuando `clave` sale de la lista: el que queda en su lugar, o el anterior si era el último. */
export function claveQueLaReemplaza(filas: Fila[], clave: string): string | null {
  const i = filas.findIndex((f) => f.clave === clave);
  if (i < 0) return null;
  return filas[i + 1]?.clave ?? filas[i - 1]?.clave ?? null;
}

// ---------------------------------------------------------------------------------------------------------------------
// Detalle
// ---------------------------------------------------------------------------------------------------------------------

export interface Paso {
  rotulo: string;
  /** `hecho` lleva ✓; `actual` es el estado en que está; `pendiente`, lo que falta. */
  estado: "hecho" | "actual" | "pendiente";
  conLinea: boolean;
}

export interface ItemDelDetalle {
  nombre: string;
  cantidad: string;
  /** Lo mismo que `cantidad`, como número, para los botones de sumar y quitar. */
  cantidadNumero: number;
  /** Lo que pidió el colportor. */
  pedida: number;
  unidad: string;
  subtotal: string;
}

/** Cómo va un pedido que se está reduciendo antes de autorizarlo (42A·03). */
export interface EstadoDeReduccion {
  unidadesPedidas: number;
  unidadesAutorizadas: number;
  /** No se bajó nada: autorizar «reducido» sería autorizar sin más. */
  sinCambios: boolean;
  /** Todo en cero: no hay nada que autorizar. */
  sinNada: boolean;
}

export interface FilaDeContexto {
  rotulo: string;
  valor: string;
  nota: string | null;
  negrita: boolean;
}

/** Lo que no llegó de un pedido recibido, con lo que la coordinadora necesita para decidir (#227). */
export interface DiferenciaDelDetalle {
  estado: DiferenciaDePedido["estado"];
  /** El nombre de la región para quien lee con lector de pantalla («Lo que no llegó» o «Lo que llegó tarde»). */
  nombre: string;
  /** Llegó todo lo que faltaba (#233): la diferencia está cerrada y ya no se ve como pendiente. */
  cerrada: boolean;
  titulo: string;
  resumen: string;
  /** Una por producto al que le faltó algo. */
  lineas: string[];
  /** Qué pasa con cada botón mientras se puede decidir; lo que se decidió, después. */
  nota: string;
  /**
   * Se ofrece «Descontar lo que no llegó»: sin decidir o esperando, y todavía falta algo por llegar (#241, «Esperar fijo»). Un
   * pedido descontado, o al que ya le llegó todo, no ofrece nada.
   */
  puedeDescontar: boolean;
  /** Se ofrece «Esperar»: solo mientras no se decidió; un pedido que ya espera no lo vuelve a ofrecer. */
  puedeEsperar: boolean;
  /** Lo que dice el paso de confirmar «Descontar lo que no llegó» (cuánto baja la deuda, y que queda registrado). */
  confirmacion: string;
  nombreDescontar: string;
  nombreEsperar: string;
}

export interface Detalle {
  clave: string;
  tipo: TipoDeSolicitud;
  titulo: string;
  etiqueta: Etiqueta;
  quien: string;
  pasos: Paso[];
  aviso: string | null;
  /** `exito` cuando el aviso dice que ya no pasa el límite (ícono ✓ y verde); si no, `alerta` (△ y ámbar). */
  avisoTono: "alerta" | "exito";
  tituloItems: string;
  items: ItemDelDetalle[];
  rotuloDelTotal: string;
  total: string;
  tituloContexto: string;
  contexto: FilaDeContexto[];
  puedeDecidir: boolean;
  /** Es un borrador del coordinador: se autoriza, se edita o se elimina (no se rechaza: lo carga él). */
  esBorrador: boolean;
  /** Un pedido por autorizar se puede autorizar con menos cantidad («Reducir cantidades»); una transferencia, no. */
  puedeReducir: boolean;
  /** `null` salvo cuando se está reduciendo. */
  reduccion: EstadoDeReduccion | null;
  /** Solo en un pedido recibido al que le faltó algo. */
  diferencia: DiferenciaDelDetalle | null;
  notaDeAccion: string;
  nota: string | null;
  /** Para el aria-label de los botones: «el pedido #231 de Emiliano Sosa». */
  nombreCorto: string;
}

/** Lo cargó el coordinador a nombre del colportor: arranca en «Borrador» y no pasa por «Por autorizar». */
const cargadoPorElCoordinador = (s: Solicitud) => s.pedido?.cargadoPorElCoordinador === true;

function pasosDe(s: Solicitud): Paso[] {
  const secuencia: Array<[Estado, string]> =
    s.tipo === "transferencia"
      ? [["PEND", "Por autorizar"], s.estado === "RECH" ? ["RECH", "Rechazada"] : ["AUT", "Autorizada"]]
      : s.estado === "RECH"
        ? [["PEND", "Por autorizar"], ["RECH", "Rechazado"]]
        : [cargadoPorElCoordinador(s) ? ["BOR", "Borrador"] : ["PEND", "Por autorizar"], ["AUT", "Autorizado"], ["REC", "Recibido"]];
  // Un pedido autorizado espera lo único que falta: que el colportor confirme lo recibido desde el celular (docs#249).
  const espera = s.tipo === "pedido" && s.estado === "AUT";
  const actual = secuencia.findIndex(([k]) => k === s.estado) + (espera ? 1 : 0);
  return secuencia.map(([k, rotulo], i) => {
    const termino = k === "REC" || k === "RECH" || (s.tipo === "transferencia" && k === "AUT");
    const estado: Paso["estado"] = i < actual || (i === actual && termino && !(espera && k === "REC")) ? "hecho" : i === actual ? "actual" : "pendiente";
    const dicho = espera && i === actual ? `${rotulo} · lo confirma ${primerNombre(s.colportor)}` : rotulo;
    return { rotulo: dicho, estado, conLinea: i < secuencia.length - 1 };
  });
}

function contextoDeUnPedido(s: Solicitud, limite: number | null): FilaDeContexto[] {
  const p = s.pedido;
  if (!p) return [];
  const fila = (rotulo: string, valor: string, o: { nota?: string; negrita?: boolean } = {}): FilaDeContexto => ({
    rotulo,
    valor,
    nota: o.nota ?? null,
    negrita: o.negrita ?? false,
  });
  const deuda = monto(p.cuenta.deuda);
  const deposito = p.cuenta.ultimoDeposito;
  const enStock = p.stock.map((x) => `${x.nombre} ${cantidad(x.cantidad)}`).join(" · ");
  const porAutorizarAun = s.estado === "PEND" || s.estado === "BOR";
  return [
    // Una vez autorizado, la deuda de hoy ya lleva este pedido: «con este pedido» sería contarlo dos veces.
    fila("Deuda actual", money(deuda), s.estado === "AUT" || s.estado === "REC" ? { nota: "ya incluye este pedido" } : {}),
    // Los rótulos del retoque 42A (decisión del 24/11, P7 de #93: gana el canvas aprobado más reciente): el aviso de cuánto pasa
    // va en la fila de la deuda y el límite tiene su propia fila.
    ...(porAutorizarAun
      ? [
          fila("Deuda con el pedido", money(deuda + s.total), {
            negrita: true,
            nota: limite !== null && deuda + s.total > limite ? `Pasa el límite por ${money(deuda + s.total - limite)}` : undefined,
          }),
          ...(limite !== null ? [fila("Límite de la campaña", money(limite))] : []),
        ]
      : []),
    fila("Por cobrar", money(monto(p.cuenta.porCobrar))),
    fila("Libros por entregar", String(cantidad(p.cuenta.librosPorEntregar))),
    fila("Último depósito", deposito ? `${diaYMes(deposito.dia)} · ${money(monto(deposito.monto))}` : "Todavía no depositó"),
    fila("Stock de estos productos", enStock === "" ? "—" : "", enStock === "" ? {} : { nota: enStock }),
  ];
}

function contextoDeUnaTransferencia(s: Solicitud): FilaDeContexto[] {
  const t = s.transferencia;
  if (!t) return [];
  const de = primerNombre(t.deNombre);
  const a = primerNombre(t.aNombre);
  const varias = t.lineas.length > 1;
  const filas: FilaDeContexto[] = [];
  for (const l of t.lineas) {
    const sufijo = varias ? ` de ${l.nombre}` : "";
    const tiene = cantidad(l.tieneQuienDa);
    const pide = cantidad(l.cantidad);
    filas.push({
      rotulo: `${de} tiene${sufijo}`,
      valor: String(tiene),
      nota: tiene >= pide ? `le quedan ${tiene - pide}` : `le faltan ${pide - tiene}`,
      negrita: false,
    });
    filas.push({
      rotulo: `${a} debe entregar${sufijo}`,
      valor: String(cantidad(l.debeEntregarQuienRecibe)),
      nota: `tiene ${cantidad(l.tieneQuienRecibe)}`,
      negrita: false,
    });
  }
  filas.push({ rotulo: `Deuda que pasa a ${a}`, valor: money(s.total), nota: null, negrita: true });
  return filas;
}

function notaDeEstado(s: Solicitud): string | null {
  const fecha = s.resueltoEn ? diaYMesDeInstante(s.resueltoEn) : "";
  const el = fecha === "" ? "" : ` el ${fecha}`;
  if (s.tipo === "transferencia") {
    if (s.estado === "AUT") return `Autorizada${el}.`;
    if (s.estado === "RECH") return `Rechazada${el}.${s.motivoDeRechazo ? ` Motivo: “${s.motivoDeRechazo}”` : ""}`;
    return null;
  }
  const nombre = primerNombre(s.colportor);
  const propia = s.pedido?.nota ? ` Nota: “${s.pedido.nota}”.` : "";
  switch (s.estado) {
    case "BOR":
      return `Mientras sea borrador no suma deuda y ${nombre} no lo ve.${propia}`;
    case "AUT":
      return cargadoPorElCoordinador(s)
        ? `Lo cargaste y lo autorizaste vos.${propia} ${nombre} lo confirma como recibido desde el celular cuando le llegan los libros.`
        : `Autorizado${el}. ${nombre} lo marca como recibido desde el celular cuando le llegan los libros.`;
    case "REC":
      return `${nombre} lo recibió${el}.`;
    case "RECH":
      return `Rechazado${el}.${s.motivoDeRechazo ? ` Motivo: “${s.motivoDeRechazo}”` : ""}`;
    default:
      return null;
  }
}

const textoUnidades = (n: number) => `${n} ${n === 1 ? "unidad" : "unidades"}`;

/** ¿Se puede decidir algo sobre lo que no llegó? Sin decidir o esperando, y mientras falte algo por llegar (#241). */
export const sePuedeDescontar = (s: Solicitud): boolean =>
  s.diferencia !== null && s.diferencia.estado !== "DESCONTADA" && s.diferencia.unidadesSiguenFaltando > 0;

function detalleDeLaDiferencia(s: Solicitud): DiferenciaDelDetalle | null {
  const d = s.diferencia;
  if (!d || !s.pedido) return null;
  const nombre = primerNombre(s.colportor);
  const deuda = monto(s.pedido.cuenta.deuda);
  const fecha = d.decididaEn ? diaYMesDeInstante(d.decididaEn) : "";
  const el = fecha === "" ? "" : ` el ${fecha}`;
  const delDia = fecha === "" ? "" : ` del ${fecha}`;
  const no = d.unidadesFaltan === 1 ? "No llegó" : "No llegaron";
  // Algo llegó después de lo que no llegó (#233), antes o después de decidir (#241, «Llegó antes»).
  const llegoAlgo = d.unidadesLlegaronTarde > 0;
  const cerrada = llegoAlgo && d.unidadesSiguenFaltando === 0;
  const sinDecidir = d.estado === "PENDIENTE";
  // Una vez decidida se cuenta como lo que llegó tarde; sin decidir, solo si no queda nada por decidir.
  const tarde = llegoAlgo && (!sinDecidir || cerrada);
  const puedeDescontar = sePuedeDescontar(s);
  const resumenOriginal = `${nombre} confirmó que le llegaron ${d.unidadesRecibidas} de las ${textoUnidades(d.unidadesAutorizadas)} que autorizaste. ${no} ${textoUnidades(d.unidadesFaltan)}, por ${money(d.monto)}.`;
  const dia = d.llegoTardeEn ? diaYMesDeInstante(d.llegoTardeEn) : "";
  const llego = dia === "" ? "" : ` el ${dia}`;
  let resumen = resumenOriginal;
  let nota: string;
  if (tarde) {
    // Lo que llegó después (#233): la colportora lo confirma desde su teléfono; en el panel solo se ve cómo quedó la diferencia.
    const descontada = d.estado === "DESCONTADA";
    const antesDeDecidir = sinDecidir ? " antes de que decidieras" : "";
    resumen = cerrada
      ? `Llegó${llego} lo que faltaba${antesDeDecidir}: ${nombre} confirmó ${textoUnidades(d.unidadesLlegaronTarde)}, por ${money(d.montoLlegoTarde)}. ${resumenOriginal}`
      : `Llegó una parte${llego}: ${nombre} confirmó ${d.unidadesLlegaronTarde} de las ${textoUnidades(d.unidadesFaltan)} que no habían llegado. Siguen faltando ${textoUnidades(d.unidadesSiguenFaltando)}, por ${money(d.montoSigueFaltando)}. ${resumenOriginal}`;
    if (sinDecidir) {
      nota = `La deuda de ${nombre} no cambia: ya estaba cargada y no queda nada por decidir.`;
    } else if (descontada) {
      // Lo que llegó antes de descontar no vuelve a la deuda (nunca se descontó); lo que llegó después, sí, con su propio movimiento.
      const antes = d.montoLlegoAntes > 0 ? ` Lo que llegó antes de descontar (${money(d.montoLlegoAntes)}) no se descontó.` : "";
      if (d.montoVolvioALaDeuda <= 0) {
        nota = `Descontaste ${money(d.montoDescontado)} de la deuda de ${nombre}${el}: solo lo que seguía faltando.${antes} Quedó en el registro.`;
      } else {
        nota = cerrada
          ? `El descuento de ${money(d.montoDescontado)}${delDia} sigue en el registro. Al llegar, la deuda de ${nombre} volvió a subir ${money(d.montoVolvioALaDeuda)}, con su propio movimiento.${antes}`
          : `El descuento de ${money(d.montoDescontado)}${delDia} sigue en el registro. Al llegar una parte, la deuda de ${nombre} volvió a subir ${money(d.montoVolvioALaDeuda)}, con su propio movimiento. Lo que sigue faltando (${money(d.montoSigueFaltando)}) queda descontado.${antes}`;
      }
    } else {
      nota = cerrada
        ? `Lo que dejaste esperando${el} ya llegó. La deuda de ${nombre} no cambia: ya estaba cargada.`
        : `Seguís esperando lo que falta (${textoUnidades(d.unidadesSiguenFaltando)})${el ? `, como dejaste${el}` : ""}. La deuda de ${nombre} sigue como estaba. Si no llega, podés descontar lo que sigue faltando (${money(d.montoSigueFaltando)}).`;
    }
  } else if (d.estado === "DESCONTADA") nota = `Descontaste ${money(d.montoDescontado)} de la deuda de ${nombre}${el}. Quedó en el registro.`;
  else if (d.estado === "EN_ESPERA") nota = `Dejaste el pedido esperando lo que falta por llegar (${textoUnidades(d.unidadesFaltan)})${el}. La deuda de ${nombre} sigue como estaba. Si no llega, podés descontarlo de la deuda.`;
  else if (llegoAlgo) {
    // Llegó una parte antes de decidir (#241): se decide solo sobre lo que sigue faltando.
    resumen = `${nombre} confirmó que le llegaron ${d.unidadesRecibidas} de las ${textoUnidades(d.unidadesAutorizadas)} que autorizaste y después ${d.unidadesLlegaronTarde} de las ${textoUnidades(d.unidadesFaltan)} que no habían llegado${llego}. Siguen sin llegar ${textoUnidades(d.unidadesSiguenFaltando)}, por ${money(d.montoSigueFaltando)}.`;
    nota = `La deuda de ${nombre} no cambia sola: «Descontar lo que no llegó» la baja en ${money(d.montoSigueFaltando)}, solo por lo que sigue faltando; «Esperar» deja el pedido con lo que falta por llegar y la deuda como está.`;
  } else nota = `La deuda de ${nombre} no cambia sola: «Descontar lo que no llegó» la baja en ${money(d.monto)}; «Esperar» deja el pedido con lo que falta por llegar y la deuda como está.`;
  const quedaLaDeuda = Math.max(0, deuda - d.montoSigueFaltando);
  return {
    estado: d.estado,
    nombre: tarde ? "Lo que llegó tarde" : "Lo que no llegó",
    cerrada,
    titulo: tarde ? (cerrada ? "LLEGÓ" : "LLEGÓ UNA PARTE") : "LO QUE NO LLEGÓ",
    resumen,
    lineas: d.lineas.map((l) => {
      const base = `${l.nombre}: llegaron ${l.recibida} de ${l.autorizada}`;
      if (!llegoAlgo || l.llegaronTarde === 0) return `${base} · faltan ${l.faltan} · ${money(l.monto)}`;
      return l.siguenFaltando === 0 ? `${base} · después llegaron ${l.llegaronTarde} · ya llegó todo` : `${base} · después llegaron ${l.llegaronTarde} · siguen faltando ${l.siguenFaltando}`;
    }),
    nota,
    puedeDescontar,
    puedeEsperar: puedeDescontar && sinDecidir,
    confirmacion: llegoAlgo
      ? `La deuda de ${nombre} baja de ${money(deuda)} a ${money(quedaLaDeuda)}: se descuenta solo lo que sigue faltando (${textoUnidades(d.unidadesSiguenFaltando)}) y queda en el registro con tu nombre y la fecha. Después no se cambia.`
      : `La deuda de ${nombre} baja de ${money(deuda)} a ${money(quedaLaDeuda)} y queda en el registro con tu nombre y la fecha. Después no se cambia.`,
    nombreDescontar: `Descontar lo que no llegó del pedido ${s.numero} de ${s.colportor}`,
    nombreEsperar: `Esperar lo que falta del pedido ${s.numero} de ${s.colportor}`,
  };
}

/** Un pedido que todavía se puede autorizar con menos: está por autorizar y pidió algo. */
export const sePuedeReducir = (s: Solicitud) => s.tipo === "pedido" && s.estado === "PEND" && s.lineas.some((l) => l.pedida > 0);

/** Las cantidades con las que arranca «Reducir cantidades»: lo pedido, línea por línea. */
export const cantidadesPedidas = (s: Solicitud): number[] => s.lineas.map((l) => l.pedida);

/** Una cantidad elegida, dentro de lo posible: entera, no negativa y nunca más de lo que pidió. */
export const acotarCantidad = (elegida: number, pedida: number) => Math.min(cantidad(elegida), cantidad(pedida));

/** Lo que se manda al autorizar reducido: cada producto con lo que se le autoriza. */
export function cantidadesAutorizadas(s: Solicitud, elegidas: ReadonlyArray<number>): CantidadAutorizada[] {
  return s.lineas.map((l, i) => ({
    nombre: l.nombre,
    ...(l.productoId === undefined ? {} : { productoId: l.productoId }),
    cantidad: acotarCantidad(elegidas[i] ?? l.pedida, l.pedida),
  }));
}

/** El pedido como quedaría con esas cantidades (el total, la deuda con el pedido y el aviso salen de acá). */
function conCantidades(s: Solicitud, elegidas: ReadonlyArray<number>): Solicitud {
  const lineas = s.lineas.map((l, i) => ({ ...l, cantidad: acotarCantidad(elegidas[i] ?? l.pedida, l.pedida) }));
  return { ...s, lineas, total: totalDe(lineas), reducido: hayReduccion(lineas) };
}

/**
 * El detalle de lo elegido. Con `elegidas` (una cantidad por línea) y un pedido por autorizar, es el detalle de «Reducir
 * cantidades» (42A·03): lo que se autorizaría, el monto y la deuda recalculados y si todavía pasa el límite.
 */
export function construirDetalle(mundo: Mundo, original: Solicitud, elegidas: ReadonlyArray<number> | null = null): Detalle {
  const { limite, ahora } = mundo;
  const reduciendo = elegidas !== null && sePuedeReducir(original) && elegidas.length === original.lineas.length;
  const s = reduciendo ? conCantidades(original, elegidas) : original;
  const etiqueta = etiquetaDe(s, limite);
  const lugar = s.ciudadNombre ?? "Sin ciudad";
  const autorizadoYReducido = s.tipo === "pedido" && s.estado !== "PEND" && s.estado !== "RECH" && s.reducido;
  const items: ItemDelDetalle[] = s.lineas.map((l) => ({
    nombre: l.nombre,
    cantidad: String(l.cantidad),
    cantidadNumero: l.cantidad,
    pedida: l.pedida,
    unidad: `${money(l.costo)} c/u${autorizadoYReducido && l.cantidad < l.pedida ? ` · pidió ${l.pedida}` : ""}`,
    subtotal: money(l.cantidad * l.costo),
  }));
  const pasos = pasosDe(s);
  const pendiente = s.estado === "PEND";
  const borrador = s.estado === "BOR";
  const unidadesPedidas = unidadesPedidasDe(s.lineas);
  const unidadesAutorizadas = unidadesDe(s.lineas);
  const reduccion: EstadoDeReduccion | null = reduciendo
    ? { unidadesPedidas, unidadesAutorizadas, sinCambios: !s.reducido, sinNada: unidadesAutorizadas === 0 }
    : null;
  const notaDeReduccion = autorizadoYReducido ? `Reducido: autorizaste ${unidadesAutorizadas} de los ${unidadesPedidas} que pidió.` : null;
  const notaDeEstadoDe = notaDeEstado(s);
  const comun = {
    clave: s.clave,
    tipo: s.tipo,
    etiqueta,
    pasos,
    items,
    total: money(s.total),
    puedeDecidir: pendiente,
    esBorrador: borrador,
    puedeReducir: sePuedeReducir(original),
    reduccion,
    diferencia: detalleDeLaDiferencia(s),
    nota: [notaDeReduccion, notaDeEstadoDe].filter((x) => x !== null).join(" ") || null,
  };

  if (s.transferencia) {
    const de = primerNombre(s.transferencia.deNombre);
    const a = primerNombre(s.transferencia.aNombre);
    return {
      ...comun,
      titulo: `Transferencia ${s.numero}`,
      quien: `${s.transferencia.deNombre} → ${s.transferencia.aNombre} · ${lugar} · pedida ${textoDeCuando(s.desde, ahora)}`,
      aviso: null,
      avisoTono: "alerta",
      tituloItems: "LO QUE SE TRANSFIERE",
      rotuloDelTotal: "Deuda que se transfiere",
      tituloContexto: "STOCK DE LOS DOS",
      contexto: contextoDeUnaTransferencia(s),
      notaDeAccion: `Al autorizar, la deuda de ${money(s.total)} pasa de ${de} a ${a}.`,
      nombreCorto: `la transferencia ${s.numero} de ${s.transferencia.deNombre} a ${s.transferencia.aNombre}`,
    };
  }
  const con = deudaConElPedido(s);
  const nombre = primerNombre(s.colportor);
  // El aviso del límite también va en el borrador (el canvas lo dibuja); la etiqueta de la fila no: ahí dice «Borrador».
  const supera = limite !== null && (superaElLimite(s, limite) || (borrador && con > limite));
  let aviso: string | null = supera
    ? `Con este pedido la deuda queda en ${money(con)} y supera el límite de ${money(limite)} por ${money(con - limite)}. Podés autorizarlo igual.`
    : null;
  let avisoTono: "alerta" | "exito" = "alerta";
  let notaDeAccion = `Al autorizar se suma ${money(s.total)} a la deuda de ${nombre}.`;
  if (reduccion) {
    notaDeAccion = `No se puede subir por encima de lo pedido. Al autorizar se suman ${money(s.total)} a la deuda de ${nombre}.`;
    if (reduccion.sinNada) {
      aviso = "No queda nada para autorizar: subí alguna cantidad, o cancelá y rechazá el pedido.";
      notaDeAccion = "Dejá al menos un producto con cantidad para autorizar.";
    } else if (reduccion.sinCambios) {
      notaDeAccion = "Bajá alguna cantidad para autorizar reducido; no se puede subir por encima de lo pedido.";
    } else {
      const resumen = `Reducido a ${unidadesAutorizadas} de ${unidadesPedidas}.`;
      if (supera) {
        aviso = `${resumen} La deuda con el pedido todavía pasa el límite por ${money(con - limite)}.`;
      } else {
        aviso = limite === null ? `${resumen} Con este monto la deuda queda en ${money(con)}.` : `${resumen} Con este monto la deuda queda en ${money(con)} y ya no pasa el límite de ${money(limite)}.`;
        avisoTono = "exito";
      }
    }
  }
  return {
    ...comun,
    titulo: `Pedido ${s.numero}`,
    quien: `${s.colportor} · ${lugar} · ${cargadoPorElCoordinador(s) ? "cargado por vos" : "enviado"} ${textoDeCuando(s.desde, ahora)}`,
    aviso,
    avisoTono,
    tituloItems: reduccion ? "LO QUE AUTORIZÁS" : autorizadoYReducido ? "LO QUE AUTORIZASTE" : "LO QUE PIDE",
    rotuloDelTotal: reduccion ? "Monto reducido" : autorizadoYReducido ? "Monto autorizado" : "Total del pedido",
    tituloContexto: `CUENTA DE ${nombre.toLocaleUpperCase("es")}`,
    contexto: contextoDeUnPedido(s, limite),
    notaDeAccion,
    nombreCorto: `el pedido ${s.numero} de ${s.colportor}`,
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Decidir
// ---------------------------------------------------------------------------------------------------------------------

/** El motivo del rechazo, listo para mandar, o por qué no se puede mandar. */
export function validarMotivo(texto: string, tipo: TipoDeSolicitud): { ok: true; motivo: string } | { ok: false; error: string } {
  const motivo = texto.trim();
  if (motivo === "") {
    return { ok: false, error: `Escribí el motivo para rechazar ${tipo === "pedido" ? "el pedido" : "la transferencia"}.` };
  }
  if (motivo.length > MAXIMO_DEL_MOTIVO) {
    return { ok: false, error: `El motivo es muy largo: usá hasta ${MAXIMO_DEL_MOTIVO} caracteres.` };
  }
  return { ok: true, motivo };
}

/** `cantidades` solo cuenta al autorizar un pedido reducido: sin ellas se autoriza lo pedido. */
export function decisionDe(s: Solicitud, accion: "autorizar" | "rechazar", motivo = "", cantidades?: CantidadAutorizada[]): DecisionDeSolicitud {
  if (accion === "rechazar") return { tipo: s.tipo, id: s.id, accion, motivo };
  return cantidades ? { tipo: s.tipo, id: s.id, accion, cantidades } : { tipo: s.tipo, id: s.id, accion };
}

/** Mueve la deuda de un colportor en todas las cuentas que lo muestran (cada pedido trae la suya). Nunca baja de cero. */
function conDeudaDe(pedidos: PedidoDeColportor[], colportorId: string, delta: number): PedidoDeColportor[] {
  if (delta === 0) return pedidos;
  return pedidos.map((p) => (p.colportorId === colportorId ? { ...p, cuenta: { ...p.cuenta, deuda: monto(monto(p.cuenta.deuda) + delta) } } : p));
}

/**
 * Los datos después de una decisión que el servidor aceptó. Lo que ya no está por autorizar no se vuelve a tocar.
 * Al autorizar, la deuda se mueve en todas las cuentas que la muestran: la de quien pidió el pedido sube lo que cuesta, y en
 * una transferencia baja la de quien da y sube la de quien recibe. Así el «Deuda actual» del detalle y el aviso del límite de
 * los otros pedidos por autorizar de esos colportores no quedan con la deuda de antes.
 */
export function aplicarResolucion(datos: DatosDePedidos, r: SolicitudResuelta): DatosDePedidos {
  if (r.tipo === "pedido") {
    const estado = r.estado === "AUTORIZADO" ? "AUTORIZADO" : r.estado === "RECHAZADO" ? "RECHAZADO" : null;
    if (estado === null) return datos;
    const pedido = datos.pedidos.find((p) => p.id === r.id && p.estado === "POR_AUTORIZAR");
    if (!pedido) return datos;
    // Autorizado reducido: se guarda lo autorizado junto a lo pedido, y a la deuda se suma solo lo autorizado.
    const lineasResueltas: PedidoDeColportor["lineas"] =
      estado === "AUTORIZADO" && r.cantidades
        ? pedido.lineas.map((l) => ({ ...l, cantidadAutorizada: acotarCantidad(r.cantidades?.find((c) => c.nombre === l.nombre)?.cantidad ?? l.cantidad, l.cantidad) }))
        : pedido.lineas;
    const resueltos: PedidoDeColportor[] = datos.pedidos.map((p) =>
      p === pedido ? { ...p, estado, resueltoEn: r.resueltoEn, motivoDeRechazo: r.motivoDeRechazo, lineas: lineasResueltas } : p,
    );
    const costo = estado === "AUTORIZADO" ? totalDe(lineasDe(lineasResueltas, true)) : 0;
    return { ...datos, pedidos: conDeudaDe(resueltos, pedido.colportorId, costo) };
  }
  const estado = r.estado === "AUTORIZADA" ? "AUTORIZADA" : r.estado === "RECHAZADA" ? "RECHAZADA" : null;
  if (estado === null) return datos;
  const transferencia = datos.transferencias.find((t) => t.id === r.id && t.estado === "POR_AUTORIZAR");
  if (!transferencia) return datos;
  const transferencias: TransferenciaDeStock[] = datos.transferencias.map((t) => (t === transferencia ? { ...t, estado, resueltaEn: r.resueltoEn, motivoDeRechazo: r.motivoDeRechazo } : t));
  if (estado === "RECHAZADA") return { ...datos, transferencias };
  const deuda = totalDe(lineasDe(transferencia.lineas));
  const pedidos = conDeudaDe(conDeudaDe(datos.pedidos, transferencia.deId, -deuda), transferencia.aId, deuda);
  return { ...datos, pedidos, transferencias };
}

/** El estado en que queda lo que se decidió, en los términos de la bandeja. */
export function estadoDeResolucion(r: SolicitudResuelta): Estado {
  return r.estado === "AUTORIZADO" || r.estado === "AUTORIZADA" ? "AUT" : "RECH";
}

// ---------------------------------------------------------------------------------------------------------------------
// «Deshacer» de 8 s de las decisiones (transferencias: HU-STK-005, «Deshacer tr.» del 27/10; pedidos: HU-STK-003, «Reducir ped.» del
// 25/10; canvas 42A·04)
// ---------------------------------------------------------------------------------------------------------------------

/**
 * Lo que la bandeja muestra durante los 8 s de «Deshacer», antes de que la decisión salga al servidor: la misma respuesta que
 * daría una decisión aceptada, con el instante de ahora. Vale para pedidos (con las cantidades si se redujeron) y transferencias.
 */
export function resolucionProvisional(
  s: Solicitud,
  accion: "autorizar" | "rechazar",
  motivo: string,
  instante: string,
  cantidades?: CantidadAutorizada[],
): SolicitudResuelta {
  const pedido = s.tipo === "pedido";
  return {
    tipo: s.tipo,
    id: s.id,
    estado: accion === "autorizar" ? (pedido ? "AUTORIZADO" : "AUTORIZADA") : pedido ? "RECHAZADO" : "RECHAZADA",
    resueltoEn: instante,
    motivoDeRechazo: accion === "rechazar" ? motivo : null,
    ...(accion === "autorizar" && cantidades ? { cantidades } : {}),
  };
}

/** Cuánto cambió la deuda de cada pedido al decidir (id del pedido → después menos antes), para poder devolverla tal cual. */
export type EfectoEnLaDeuda = Readonly<Record<string, number>>;

/**
 * `aplicarResolucion` más lo que movió: la deuda no baja de cero, así que lo que se descontó puede ser menos que el costo, y
 * deshacer tiene que devolver lo que realmente se descontó (no el costo entero).
 */
export function aplicarResolucionConEfecto(datos: DatosDePedidos, r: SolicitudResuelta): { datos: DatosDePedidos; efecto: EfectoEnLaDeuda } {
  const despues = aplicarResolucion(datos, r);
  const antes = new Map(datos.pedidos.map((p) => [p.id, p.cuenta.deuda]));
  const efecto: Record<string, number> = {};
  for (const p of despues.pedidos) {
    const cambio = p.cuenta.deuda - (antes.get(p.id) ?? p.cuenta.deuda);
    if (cambio !== 0) efecto[p.id] = cambio;
  }
  return { datos: despues, efecto };
}

/**
 * Vuelve un pedido o una transferencia autorizados o rechazados a «por autorizar» (lo inverso de `aplicarResolucion`): si estaba
 * autorizado, a cada pedido se le saca el cambio de deuda que le hizo (`efecto`, de `aplicarResolucionConEfecto`) y un pedido
 * pierde lo autorizado; si estaba rechazado, se borra el motivo. Uno que ya está por autorizar, o que no existe, no se toca.
 * Solo mueve lo suyo: lo que se decidió en el medio con los mismos colportores queda como está.
 */
export function deshacerResolucion(datos: DatosDePedidos, tipo: TipoDeSolicitud, id: string, efecto: EfectoEnLaDeuda = {}): DatosDePedidos {
  const sinElEfecto = (pedidos: PedidoDeColportor[]) =>
    pedidos.map((p) => {
      const cambio = efecto[p.id];
      return cambio === undefined ? p : { ...p, cuenta: { ...p.cuenta, deuda: monto(p.cuenta.deuda - cambio) } };
    });
  if (tipo === "pedido") {
    const pedido = datos.pedidos.find((p) => p.id === id && (p.estado === "AUTORIZADO" || p.estado === "RECHAZADO"));
    if (!pedido) return datos;
    const vuelto: PedidoDeColportor[] = datos.pedidos.map((p) =>
      p === pedido ? { ...p, estado: "POR_AUTORIZAR", resueltoEn: null, motivoDeRechazo: null, lineas: p.lineas.map((l) => ({ ...l, cantidadAutorizada: null })) } : p,
    );
    return { ...datos, pedidos: pedido.estado === "AUTORIZADO" ? sinElEfecto(vuelto) : vuelto };
  }
  const transferencia = datos.transferencias.find((t) => t.id === id && t.estado !== "POR_AUTORIZAR");
  if (!transferencia) return datos;
  const transferencias: TransferenciaDeStock[] = datos.transferencias.map((t) => (t === transferencia ? { ...t, estado: "POR_AUTORIZAR", resueltaEn: null, motivoDeRechazo: null } : t));
  if (transferencia.estado !== "AUTORIZADA") return { ...datos, transferencias };
  return { ...datos, pedidos: sinElEfecto(datos.pedidos), transferencias };
}

/** Cuánto cuesta lo que se autoriza del pedido con esas cantidades. */
function totalAutorizado(s: Solicitud, cantidades: ReadonlyArray<CantidadAutorizada> | undefined): number {
  if (!cantidades) return s.total;
  return s.lineas.reduce((suma, l) => suma + acotarCantidad(cantidades.find((c) => c.nombre === l.nombre)?.cantidad ?? l.pedida, l.pedida) * l.costo, 0);
}

/**
 * El aviso con «Deshacer»: dice qué se decidió y cómo queda, en pasado y con lo que todavía no es firme en futuro.
 * `cantidades` son las de un pedido autorizado reducido.
 */
export function textoDeDecisionDiferida(s: Solicitud, accion: "autorizar" | "rechazar", cantidades?: ReadonlyArray<CantidadAutorizada>): string {
  if (s.tipo === "pedido") {
    const quien = primerNombre(s.colportor);
    const que = `el pedido ${s.numero} de ${s.colportor}`;
    if (accion === "rechazar") return `Rechazaste ${que}. Cuando se cierre este aviso, ${quien} recibe el motivo.`;
    const reducido = cantidades ? `, reducido a ${cantidades.reduce((suma, c) => suma + cantidad(c.cantidad), 0)} de ${unidadesPedidasDe(s.lineas)} unidades` : "";
    return `Autorizaste ${que}${reducido}: se suman ${money(totalAutorizado(s, cantidades))} a la deuda de ${quien} cuando se cierre este aviso.`;
  }
  const de = s.transferencia?.deNombre ?? s.colportor;
  const que = `la transferencia ${s.numero} de ${de}`;
  if (accion === "rechazar") return `Rechazaste ${que}. Cuando se cierre este aviso, el colportor recibe el motivo.`;
  return `Autorizaste ${que}: la deuda de ${money(s.total)} pasa a ${primerNombre(s.transferencia?.aNombre ?? "")} cuando se cierre este aviso.`;
}

/** Lo que cuenta el botón de «Deshacer» para el lector de pantalla, para distinguirlo de otros avisos abiertos. */
export function nombreDeDeshacer(s: Solicitud, accion: "autorizar" | "rechazar"): string {
  const que = s.tipo === "pedido" ? `del pedido ${s.numero}` : `de la transferencia ${s.numero}`;
  return `Deshacer · 8 s: ${accion === "autorizar" ? "autorización" : "rechazo"} ${que}`;
}

// ---------------------------------------------------------------------------------------------------------------------
// Lo que no llegó (#227)
// ---------------------------------------------------------------------------------------------------------------------

/**
 * Los datos después de que el servidor aceptó la decisión sobre lo que no llegó. Un pedido descontado no se vuelve a tocar; uno en
 * espera puede pasar a descontado (#241). «Descontar» baja la deuda de la colportora en todas las cuentas que la muestran, por lo que el servidor
 * dice que descontó (la deuda no baja de cero); «esperar» no la mueve.
 */
export function aplicarDiferenciaDecidida(datos: DatosDePedidos, r: DiferenciaResuelta): DatosDePedidos {
  const pedido = datos.pedidos.find((p) => p.id === r.pedidoId && p.estado === "RECIBIDO");
  if (!pedido) return datos;
  // Solo «descontar» es definitivo (#241): un pedido en espera puede pasar a descontado; uno descontado, o ya en espera, no cambia.
  const previa = pedido.decisionDeLaDiferencia?.decision;
  if (previa === "DESCONTADA" || (previa === "EN_ESPERA" && r.decision === "EN_ESPERA")) return datos;
  const decidido: PedidoDeColportor[] = datos.pedidos.map((p) =>
    p === pedido
      ? {
          ...p,
          decisionDeLaDiferencia: { decision: r.decision, decididaEn: r.decididaEn },
          // Lo que llegó hasta ahora llegó antes de descontar: nada volvió a la deuda.
          ...(r.decision === "DESCONTADA" ? { montoDevueltoALaDeuda: 0 } : {}),
        }
      : p,
  );
  return { ...datos, pedidos: conDeudaDe(decidido, pedido.colportorId, -monto(r.montoDescontado)) };
}

/**
 * Los datos con un pedido que se volvió a leer de la base (#241: otra coordinadora ya había decidido lo que no llegó). Reemplaza el
 * pedido y pone la deuda que trae en las demás cuentas del mismo colportor, que quedaron con la de antes. Un pedido que ya no está
 * en la lista no se agrega.
 */
export function aplicarPedidoLeido(datos: DatosDePedidos, leido: PedidoDeColportor): DatosDePedidos {
  const previo = datos.pedidos.find((p) => p.id === leido.id);
  if (!previo) return datos;
  const reemplazado = datos.pedidos.map((p) => (p === previo ? leido : p));
  const otros = reemplazado.map((p) => (p === leido ? p : p.colportorId === leido.colportorId ? { ...p, cuenta: { ...p.cuenta, deuda: leido.cuenta.deuda } } : p));
  return { ...datos, pedidos: otros };
}

/** El aviso de lo que se acaba de decidir: qué pasó y cómo queda. */
export function textoDeDiferenciaDecidida(s: Solicitud, r: DiferenciaResuelta): string {
  const nombre = primerNombre(s.colportor);
  if (r.decision === "DESCONTADA") return `Descontaste ${money(monto(r.montoDescontado))} de la deuda de ${nombre} por lo que no llegó del pedido ${s.numero}. Quedó en el registro.`;
  return `El pedido ${s.numero} de ${s.colportor} queda esperando lo que falta por llegar. La deuda de ${nombre} sigue como estaba.`;
}

// ---------------------------------------------------------------------------------------------------------------------
// El límite de deuda de la campaña (42A·02)
// ---------------------------------------------------------------------------------------------------------------------

/** El límite que escribió, en pesos enteros: acepta «35000», «35.000», «$U 35.000» o «$ 35 000». El 0 es un límite (cualquier pedido avisa). */
export function validarLimite(texto: string): { ok: true; limite: number } | { ok: false; error: string } {
  const limpio = texto.replace(/\$\s*U?/gi, "").replace(/\s+/g, "");
  if (limpio === "") return { ok: false, error: "Escribí el límite por colportor, en pesos." };
  const digitos = /^\d{1,3}(\.\d{3})+$/.test(limpio) ? limpio.replace(/\./g, "") : limpio;
  if (!/^\d+$/.test(digitos)) return { ok: false, error: "Escribí solo el monto, en pesos enteros y sin centavos. Por ejemplo: 35.000." };
  const limite = Number(digitos);
  if (limite > LIMITE_DE_DEUDA_MAXIMO) return { ok: false, error: `El límite es demasiado alto: usá hasta ${money(LIMITE_DE_DEUDA_MAXIMO)}.` };
  return { ok: true, limite };
}

/**
 * Lo que pasa con los pedidos por autorizar de TODA la campaña (el límite es uno solo) con el límite de hoy y con el nuevo:
 * «Hoy 1 pedido por autorizar pasa el límite de $U 30.000. Con $U 35.000 lo sigue pasando, por $U 5.360.»
 */
export function notaDelLimite(mundo: Mundo, nuevo: number): string {
  const porAutorizar = mundo.todas.filter((s) => s.tipo === "pedido" && s.estado === "PEND");
  const deudas = porAutorizar.map(deudaConElPedido);
  const pasan = (limite: number) => deudas.filter((d) => d > limite);
  const actual = mundo.limite;
  const hoy =
    mundo.limiteSinLeer
      ? "Hoy no se puede mostrar el límite de la campaña."
      : actual === null
      ? "Hoy no hay límite fijado, así que ningún pedido avisa."
      : pasan(actual).length === 0
        ? `Hoy ningún pedido por autorizar pasa el límite de ${money(actual)}.`
        : pasan(actual).length === 1
          ? `Hoy 1 pedido por autorizar pasa el límite de ${money(actual)}.`
          : `Hoy ${pasan(actual).length} pedidos por autorizar pasan el límite de ${money(actual)}.`;
  const despues = pasan(nuevo);
  const antes = actual === null ? 0 : pasan(actual).length;
  const con =
    despues.length === 0
      ? `Con ${money(nuevo)} ninguno lo pasa.`
      : despues.length === 1
        ? `Con ${money(nuevo)} ${antes === 1 ? "lo sigue pasando" : "1 lo pasa"}, por ${money(despues[0] - nuevo)}.`
        : `Con ${money(nuevo)} lo pasan ${despues.length}, el que más por ${money(Math.max(...despues) - nuevo)}.`;
  return `${hoy} ${con}`;
}

// ---------------------------------------------------------------------------------------------------------------------
// Cargar un pedido a nombre del colportor (HU-STK-001, vista 35 grupo B; Cristian 03/12 y 04/12, docs#249)
// ---------------------------------------------------------------------------------------------------------------------

/**
 * Lo que el coordinador va armando en «Nuevo pedido a nombre de un colportor». `colportorId` vacío = sin elegir; `cantidades`
 * son unidades por producto (`ProductoParaPedir.id`), y un producto en cero no está en el pedido. `borradorId` es el pedido
 * que se está editando (uno ya guardado como borrador); `null` si es nuevo.
 */
export interface Formulario {
  borradorId: string | null;
  colportorId: string;
  nota: string;
  cantidades: Readonly<Record<string, number>>;
}

export const FORMULARIO_VACIO: Formulario = { borradorId: null, colportorId: "", nota: "", cantidades: {} };

/** Una cantidad escrita o sumada, dentro de lo posible: entera, de cero al tope. */
export const acotarUnidades = (n: number): number => Math.min(cantidad(n), MAXIMO_DE_UNIDADES_POR_PRODUCTO);

export const formularioEstaVacio = (f: Formulario): boolean =>
  f.colportorId === "" && f.nota.trim() === "" && Object.values(f.cantidades).every((c) => cantidad(c) === 0);

/** Los productos con cantidad, en el orden del catálogo: lo que de verdad se pide. */
export function lineasDelFormulario(f: Formulario, para: ParaCargarPedido): Array<{ producto: ProductoParaPedir; cantidad: number }> {
  return para.productos.flatMap((producto) => {
    const c = acotarUnidades(f.cantidades[producto.id] ?? 0);
    return c > 0 ? [{ producto, cantidad: c }] : [];
  });
}

export interface CuentaDelFormulario {
  colportor: ColportorParaPedir | null;
  unidades: number;
  total: number;
  /** Lo que debe hoy y cómo queda con el pedido; `null` mientras no se elige a quién. */
  deuda: number | null;
  deudaConElPedido: number | null;
  /** El aviso de que con este pedido pasa el límite (solo avisa: se puede autorizar igual). */
  aviso: string | null;
}

export function cuentaDelFormulario(f: Formulario, para: ParaCargarPedido, limite: number | null): CuentaDelFormulario {
  const colportor = para.colportores.find((c) => c.id === f.colportorId) ?? null;
  const lineas = lineasDelFormulario(f, para);
  const total = lineas.reduce((suma, l) => suma + l.cantidad * monto(l.producto.costoUnitario), 0);
  const unidades = lineas.reduce((suma, l) => suma + l.cantidad, 0);
  const deuda = colportor ? monto(colportor.cuenta.deuda) : null;
  const con = deuda === null ? null : deuda + total;
  const aviso =
    colportor && con !== null && limite !== null && con > limite
      ? `Con este pedido la deuda de ${primerNombre(colportor.nombre)} queda en ${money(con)} y supera el límite de ${money(limite)} por ${money(con - limite)}. Podés autorizarlo igual.`
      : null;
  return { colportor, unidades, total, deuda, deudaConElPedido: con, aviso };
}

export interface FaltaDelFormulario {
  colportor: boolean;
  productos: boolean;
  /** «Falta elegir el colportor y agregar al menos un producto.»; `null` si no falta nada. */
  texto: string | null;
}

export function faltaDelFormulario(f: Formulario, para: ParaCargarPedido): FaltaDelFormulario {
  const colportor = !para.colportores.some((c) => c.id === f.colportorId);
  const productos = lineasDelFormulario(f, para).length === 0;
  const partes = [colportor && "elegir el colportor", productos && "agregar al menos un producto"].filter(Boolean);
  return { colportor, productos, texto: partes.length === 0 ? null : `Falta ${partes.join(" y ")}.` };
}

export const textoDeNotaMuyLarga = (nota: string): string | null =>
  nota.trim().length > MAXIMO_DE_LA_NOTA_DEL_PEDIDO ? `La nota es muy larga: usá hasta ${MAXIMO_DE_LA_NOTA_DEL_PEDIDO} caracteres.` : null;

/** Lo que se le manda a la base: solo ids, cantidades y la nota (el costo y la deuda los pone ella). */
export function pedidoNuevoDe(f: Formulario, para: ParaCargarPedido, autorizar: boolean): PedidoNuevo {
  const nota = f.nota.trim();
  return {
    ...(f.borradorId === null ? {} : { id: f.borradorId }),
    colportorId: f.colportorId,
    nota: nota === "" ? null : nota,
    lineas: lineasDelFormulario(f, para).map((l) => ({ productoId: l.producto.id, nombre: l.producto.nombre, cantidad: l.cantidad })),
    autorizar,
  };
}

/** El formulario con lo que tiene un borrador, para «Editar». Una línea que ya no está en el catálogo no se puede editar y se pierde de la vista. */
export function formularioDeBorrador(p: PedidoDeColportor, para: ParaCargarPedido): Formulario {
  const cantidades: Record<string, number> = {};
  for (const l of p.lineas) {
    const producto = para.productos.find((x) => (l.productoId !== undefined ? x.id === l.productoId : x.nombre === l.nombre));
    if (producto) cantidades[producto.id] = acotarUnidades(l.cantidad);
  }
  return { borradorId: p.id, colportorId: p.colportorId, nota: p.nota ?? "", cantidades };
}

/** El número que sigue al más alto de los pedidos de la bandeja («#232»): el que ve el coordinador mientras la base no contesta. */
export function numeroProvisional(datos: DatosDePedidos): string {
  const mayor = datos.pedidos.reduce((m, p) => Math.max(m, Number(/^#(\d+)$/.exec(p.numero)?.[1] ?? 0)), 0);
  return `#${mayor + 1}`;
}

/**
 * El pedido cargado como lo muestra la bandeja. Un borrador que se vuelve a guardar o se autoriza conserva su número; uno nuevo
 * toma el que dio la base (`cargado.numero`) o, mientras no contesta, el que sigue.
 */
export function pedidoDelFormulario(
  datos: DatosDePedidos,
  f: Formulario,
  estado: "BORRADOR" | "AUTORIZADO",
  instante: string,
  cargado?: PedidoCargado,
  /** El id con que se ve un pedido nuevo mientras la base no contesta: distinto en cada uno, aunque se carguen en el mismo instante. */
  idProvisional = `pedido-nuevo-${instante}`,
): PedidoDeColportor | null {
  const para = datos.paraCargarPedido;
  const colportor = para?.colportores.find((c) => c.id === f.colportorId);
  if (!para || !colportor) return null;
  const anterior = f.borradorId === null ? undefined : datos.pedidos.find((p) => p.id === f.borradorId);
  const lineas = lineasDelFormulario(f, para);
  const nota = f.nota.trim();
  return {
    id: cargado?.id ?? f.borradorId ?? idProvisional,
    numero: cargado?.numero ?? anterior?.numero ?? numeroProvisional(datos),
    colportorId: colportor.id,
    colportorNombre: colportor.nombre,
    ciudadId: colportor.ciudadId,
    estado,
    enviadoEn: anterior?.enviadoEn ?? cargado?.cargadoEn ?? instante,
    resueltoEn: estado === "AUTORIZADO" ? (cargado?.cargadoEn ?? instante) : null,
    motivoDeRechazo: null,
    lineas: lineas.map((l) => ({ productoId: l.producto.id, nombre: l.producto.nombre, cantidad: l.cantidad, costoUnitario: monto(l.producto.costoUnitario) })),
    cuenta: { ...colportor.cuenta },
    stock: lineas.map((l) => ({ nombre: l.producto.nombre, cantidad: cantidad(colportor.stock.find((x) => x.nombre === l.producto.nombre)?.cantidad ?? 0) })),
    cargadoPorElCoordinador: true,
    nota: nota === "" ? null : nota,
  };
}

/** Mueve la deuda de un colportor en las cuentas de los pedidos y en la de la lista de a quién se le puede cargar. */
function conDeudaMovida(datos: DatosDePedidos, colportorId: string, delta: number): DatosDePedidos {
  const para = datos.paraCargarPedido;
  return {
    ...datos,
    pedidos: conDeudaDe(datos.pedidos, colportorId, delta),
    ...(para
      ? {
          paraCargarPedido: {
            ...para,
            colportores: para.colportores.map((c) => (c.id === colportorId ? { ...c, cuenta: { ...c.cuenta, deuda: monto(monto(c.cuenta.deuda) + delta) } } : c)),
          },
        }
      : {}),
  };
}

/**
 * Deja el pedido cargado en la bandeja, en lugar del borrador que reemplaza si lo hay. Un pedido autorizado suma lo que cuesta a
 * la deuda de quien lo pidió (en todas las cuentas que la muestran): lo que se sumó va en `efecto`, para devolverlo exacto.
 */
export function conPedidoCargado(datos: DatosDePedidos, pedido: PedidoDeColportor): { datos: DatosDePedidos; efecto: number } {
  const sin = datos.pedidos.filter((p) => p.id !== pedido.id);
  const base: DatosDePedidos = { ...datos, pedidos: [pedido, ...sin] };
  if (pedido.estado !== "AUTORIZADO") return { datos: base, efecto: 0 };
  const costo = totalDe(lineasDe(pedido.lineas));
  return { datos: conDeudaMovida(base, pedido.colportorId, costo), efecto: costo };
}

/** Quita el pedido cargado y, si se había sumado a la deuda, la devuelve; con `anterior` el borrador que reemplazó vuelve a estar. */
export function sinPedidoCargado(datos: DatosDePedidos, id: string, efecto: number, anterior?: PedidoDeColportor): DatosDePedidos {
  const pedido = datos.pedidos.find((p) => p.id === id);
  if (!pedido) return anterior ? { ...datos, pedidos: [anterior, ...datos.pedidos] } : datos;
  // La deuda vuelve primero, sin el borrador que reemplazaba: ese ya traía la deuda de antes y no se toca.
  const sin: DatosDePedidos = { ...datos, pedidos: datos.pedidos.filter((p) => p.id !== id) };
  const devuelta = efecto === 0 ? sin : conDeudaMovida(sin, pedido.colportorId, -efecto);
  return anterior ? { ...devuelta, pedidos: [anterior, ...devuelta.pedidos] } : devuelta;
}

/** Cambia el id y el número provisionales por los que dio la base, sin tocar nada más. */
export function conPedidoConfirmado(datos: DatosDePedidos, idProvisional: string, cargado: PedidoCargado): DatosDePedidos {
  return { ...datos, pedidos: datos.pedidos.map((p) => (p.id === idProvisional ? { ...p, id: cargado.id, numero: cargado.numero } : p)) };
}

/** Un borrador que se eliminó ya no está en la bandeja (nunca toca uno que no sea borrador). */
export function sinBorrador(datos: DatosDePedidos, id: string): DatosDePedidos {
  return { ...datos, pedidos: datos.pedidos.filter((p) => !(p.id === id && p.estado === "BORRADOR")) };
}

/** El aviso con «Deshacer» de un pedido que el coordinador cargó y autorizó en el mismo paso. */
export function textoDeAltaDiferida(colportor: string, total: number): string {
  return `Autorizaste el pedido de ${primerNombre(colportor)}: se suman ${money(total)} a su deuda cuando se cierre este aviso.`;
}

/** El borrador se puede autorizar tal cual solo si todos sus productos siguen en el catálogo: si no, se perdería una línea en silencio. */
export const borradorCompleto = (p: PedidoDeColportor, para: ParaCargarPedido): boolean =>
  p.lineas.length > 0 && p.lineas.every((l) => para.productos.some((x) => (l.productoId !== undefined ? x.id === l.productoId : x.nombre === l.nombre)));

/**
 * Qué se mira para que un pedido recién cargado se vea: el mismo ámbito si ya lo incluye, y si no la ciudad del pedido (o «sin
 * ciudad»). Así «Autorizar» o «Guardar borrador» nunca deja al coordinador mirando una lista donde el pedido no está.
 */
export function ambitoParaVer(mundo: Mundo, ambito: Ambito, ciudadId: string | null): Ambito {
  const ciudad = ciudadId === null ? undefined : mundo.ciudades.find((c) => c.id === ciudadId);
  if (ambito.tipo === "todas") return ambito;
  if (ambito.tipo === "ciudad" && ciudad?.id === ambito.ciudadId) return ambito;
  if (ambito.tipo === "departamento" && ciudad?.claveDepartamento === ambito.clave) return ambito;
  if (ambito.tipo === "sin-ciudad" && !ciudad) return ambito;
  return ciudad ? { tipo: "ciudad", ciudadId: ciudad.id } : { tipo: "sin-ciudad" };
}
