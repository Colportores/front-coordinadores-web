import type {
  CiudadHoras,
  ColportorHoras,
  DatosHoras,
  EmbudoDelPeriodo,
  Fecha,
  FuenteDatosReportes,
  ResultadoDeGuardado,
  VentasDelDia,
} from "@/datos/reportes/contrato";
import { errorDePreferencias, type PreferenciasDeReporte } from "@/datos/reportes/preferencias";
import { bajaDeCuentaDe, type BajaDeCuenta } from "@/datos/supabase/baja-de-cuenta";
import { campaniaProvisoriaConFechas } from "@/datos/supabase/campania-provisoria";
import { causaDe, ErrorSupabase, type ClienteRpc } from "@/datos/supabase/cliente";
import {
  cadena,
  cadenaONula,
  filas,
  nombreVisible,
  numero,
  type Objeto,
  RespuestaInesperada,
} from "@/datos/supabase/respuesta";
import { llamarRpcPorPaginas } from "@/datos/supabase/paginas";
import { diasEntre, esDiaIso, hoyEnMontevideo, lunesDe, primeroDelMes, sumarDias } from "@/lib/dias";
import { MENSAJE_SESION_VENCIDA } from "@/lib/mensajes";

/**
 * Fuente de la vista 32 (Reportes, HU-REP-001) contra las RPC de Supabase (ADR-013): `horas_por_ciudad_y_colportor()`
 * (migración 0060, backend-supabase#95) y `ciudades_de_campania()` (0066) para el departamento de cada ciudad, que la
 * primera no trae. Habla con un `ClienteRpc`, o sea con el JWT del coordinador.
 *
 * Se pide **por día** (`p_agrupar = 'dia'`) desde el primer día de la campaña hasta hoy (o hasta su último día, si
 * terminó): las semanas y los meses, y la tendencia contra el período anterior, las arma el panel en el navegador con
 * la misma regla que la RPC (`calculo.ts`), así que cambiar de «Días» a «Semanas» no pide nada. La RPC redondea a
 * períodos completos solo en semanas y meses; en días el rango es exacto.
 *
 * Qué se hace con lo que devuelve:
 *   · Una fila por día × colportor. Las filas con `jornadas = 0` existen solo para la comparación del servidor (ayer sí
 *     trabajó, hoy no): en el panel un día sin jornadas cerradas es un día **sin datos**, no un día de 0 horas, así que
 *     no entra en `horasPorDia`.
 *   · La ciudad es la de la zona **actual** del colportor. Los que no tienen zona (`ciudad_id` nulo) van una sola vez, en
 *     el grupo «Sin zona asignada» al final de la lista, que suma en «Todas las ciudades» y no en ninguna ciudad
 *     (decisión de Cristian del 23/10).
 *   · `departamento` sale de `ciudades_de_campania()` por `ciudad_id`; una ciudad que ya no figura ahí (o una campaña
 *     terminada, que no deja leerlas: `CZ011`) queda con `departamento: null` y va sin título.
 *
 *   · `jornadas_acompaniadas` (cuántas de las jornadas del día tienen acompañante) se guarda por día junto a las horas, para
 *     «jornadas con acompañamiento» del rango libre de la vista 32 (issue #107, sin parámetros nuevos en la RPC).
 *
 *   · Las presentaciones, las ventas y el monto de cada día salen de `ventas_por_ciudad_y_colportor()` (0061, la hermana de
 *     la de horas: mismos parámetros, mismo rango, misma ciudad), pedida igual, por día y partida igual (issue #167: antes
 *     no se pedía y la vista mostraba «—» aunque hubiera ventas). `monto_total` viene en centavos y acá va en $U. Una fila
 *     con 0 ventas y 0 presentaciones existe solo para la comparación del servidor: no es un día con datos. Un día con horas
 *     y sin ventas sí lo es: trabajó y no vendió, así que va con ceros (como en el diseño, donde cada día con horas tiene
 *     sus ventas). Lo cobrado es V2 y la RPC lo manda en `null`: queda en `null` y el panel no muestra el % por cobrar.
 *   · La RPC solo devuelve a quienes tienen horas, así que la lista se completa con `zonas_por_colportor()` (0047/0062, la
 *     que usa Equipo): quien está inscripto y todavía no cerró ninguna jornada figura igual, con guion, en su ciudad o en
 *     «Sin zona asignada» (decisión del 25/10, P2 de los pendientes de #60). Quien ya figura por sus horas no se toca.
 *   · Esa misma lista dice quién tiene la cuenta dada de baja (0219, backend-supabase#343): sigue en el reporte y lleva
 *     `cuentaDadaDeBaja` (cuándo y quién la dio) para el aviso «<nombre> eliminó su cuenta» (front-coordinadores-web#242).
 *
 * `sinDatosDesde` (decisión de Cristian del 25/10, «Sin datos»): el último día con horas, cuando pasaron `DIAS_SIN_DATOS`
 * o más días de trabajo seguidos (lunes a sábado) sin horas desde ese día, sin contar hoy; si no, `null`. Quien nunca
 * tuvo horas queda en `null`.
 *
 * **El pedido se parte para que ninguna respuesta llegue al tope de filas.** PostgREST corta en silencio las respuestas de
 * una función que devuelve `table` en `max_rows` (1000 por defecto y en `config.toml`): un 200 con las primeras 1000
 * filas, sin error. La RPC ordena por período y esas filas son por día × colportor, así que el corte se comería los
 * días más nuevos justo donde se miran. Por eso `leerHoras` pide el rango entero y, si la respuesta trae `TOPE_FILAS`
 * o más (puede estar cortada), lo parte a la mitad por fechas y pide cada mitad, y así hasta que ninguna respuesta
 * llegue al tope. Un rango de más de 366 días (que la RPC rechaza con `22023`) se parte antes de pedirlo. Partir por
 * fechas no cambia lo que se arma: las filas con `jornadas = 0` dependen del día anterior pero el panel las ignora para
 * `horasPorDia`. Un solo día con `TOPE_FILAS` filas o más no se puede partir por fechas: sale como error, nunca como
 * datos a medias.
 *
 * Una falla de conexión, de servicio o de sesión, y un rechazo de la base (`42501`, `22023`), salen como excepción: la
 * página la atrapa `error.tsx` y ofrece reintentar. **Ninguna falla se toma por «sin horas».** Solo una campaña que ya no
 * existe (`CZ001`, `CZ011`) o que todavía no empezó es «sin campaña que consultar» (`null`).
 */

const RPC = "horas_por_ciudad_y_colportor";
const RPC_VENTAS = "ventas_por_ciudad_y_colportor";
const RPC_CIUDADES = "ciudades_de_campania";
const RPC_INSCRIPTOS = "zonas_por_colportor";
const RPC_LEER_PREFERENCIAS = "preferencias_de_reporte";
const RPC_GUARDAR_PREFERENCIAS = "guardar_preferencias_reporte";

export const ID_SIN_ZONA = "sin-zona";
export const NOMBRE_SIN_ZONA = "Sin zona asignada";

/** Filas a partir de las cuales una respuesta puede estar cortada por PostgREST (`max_rows`, config.toml). */
export const TOPE_FILAS = 1000;
/** Lo más largo que acepta la RPC por pedido (`22023` si se pasa). */
export const TOPE_DIAS = 366;
/** Lo más largo que se pide por vez según cómo se agrupe: en semanas y meses la RPC redondea el rango por los dos lados. */
const TOPES_DE_RANGO = { dia: TOPE_DIAS, semana: TOPE_DIAS - 13, mes: TOPE_DIAS - 60 } as const;

/** Días de trabajo (lunes a sábado) seguidos sin horas a partir de los cuales se avisa «sin datos desde». */
export const DIAS_SIN_DATOS = 2;

const COLLATOR = new Intl.Collator("es", { sensitivity: "base" });

function dia(rpc: string, fila: Objeto, campo: string): Fecha {
  const valor = cadena(rpc, fila, campo);
  if (!esDiaIso(valor)) throw new RespuestaInesperada(rpc, `\`${campo}\` no es un día (${valor})`);
  return valor;
}

/** La campaña se terminó o se dio de baja entre una llamada y la siguiente. */
function campaniaYaNoVigente(error: unknown): boolean {
  return error instanceof ErrorSupabase && (error.codigo === "CZ001" || error.codigo === "CZ011");
}

/** Los departamentos por id de ciudad. Una campaña terminada no deja leerlos (`CZ011`): sus ciudades quedan sin departamento. */
async function departamentos(cliente: ClienteRpc, campaniaId: string): Promise<Map<string, string | null>> {
  try {
    const ciudades = await llamarRpcPorPaginas(cliente, RPC_CIUDADES, { p_campania_id: campaniaId });
    return new Map(ciudades.map((c) => [cadena(RPC_CIUDADES, c, "ciudad_id"), cadenaONula(RPC_CIUDADES, c, "departamento")]));
  } catch (error) {
    if (error instanceof ErrorSupabase && error.codigo === "CZ011") return new Map();
    throw error;
  }
}

/**
 * Las filas de `horas_por_ciudad_y_colportor` (o de `ventas_por_ciudad_y_colportor`, `rpc`) por día entre `desde` y
 * `hasta` (ambos incluidos), partiendo el pedido a la mitad mientras el rango pase de `TOPE_DIAS` o la respuesta pueda
 * estar cortada (`TOPE_FILAS`). Los tramos no se superponen, así que no hay filas repetidas.
 */
async function leerPorDia(
  rpc: string,
  cliente: ClienteRpc,
  campaniaId: string,
  desde: Fecha,
  hasta: Fecha,
  agrupar: "dia" | "semana" | "mes" = "dia",
): Promise<Objeto[]> {
  const dias = diasEntre(desde, hasta) + 1;
  const partir = async (): Promise<Objeto[]> => {
    const mitad = sumarDias(desde, Math.floor(dias / 2) - 1);
    const [primera, segunda] = await Promise.all([
      leerPorDia(rpc, cliente, campaniaId, desde, mitad, agrupar),
      leerPorDia(rpc, cliente, campaniaId, sumarDias(mitad, 1), hasta, agrupar),
    ]);
    return [...primera, ...segunda];
  };

  // La RPC redondea el rango a semanas o a meses completos antes de medir el tope de 366 días: se parte antes.
  if (dias > TOPES_DE_RANGO[agrupar]) return partir();

  const leidas = filas(
    rpc,
    await cliente.llamarRpc(rpc, {
      p_campania_id: campaniaId,
      p_desde: desde,
      p_hasta: hasta,
      p_agrupar: agrupar,
      p_ciudad_id: null,
      p_colportor_ids: null,
    }),
  );
  if (leidas.length < TOPE_FILAS) return leidas;
  if (dias === 1) throw new RespuestaInesperada(rpc, `el día ${desde} trae ${leidas.length} filas o más y la respuesta puede estar cortada`);
  return partir();
}

interface ColportorAcumulado {
  id: string;
  nombre: string;
  apellido: string;
  nombreSolo: string;
  horasPorDia: Record<Fecha, number>;
  acompaniadasPorDia: Record<Fecha, number>;
  ventasPorDia: Record<Fecha, VentasDelDia>;
  embudoPorDia: Record<Fecha, EmbudoDelPeriodo>;
  embudoPorSemana: Record<Fecha, EmbudoDelPeriodo>;
  embudoPorMes: Record<Fecha, EmbudoDelPeriodo>;
}

interface CiudadAcumulada {
  id: string;
  nombre: string;
  colportores: Map<string, ColportorAcumulado>;
}

/**
 * El último día con horas, si desde entonces pasaron `DIAS_SIN_DATOS` o más días de trabajo (lunes a sábado) sin horas,
 * sin contar `hoy` ni lo que quede después de `ultimoDia` (el último día de una campaña terminada); si no, `null`.
 */
export function sinDatosDesde(horasPorDia: Record<Fecha, number>, hoy: Fecha, ultimoDia: Fecha): Fecha | null {
  const conHoras = Object.keys(horasPorDia).sort((a, b) => a.localeCompare(b)); // fechas ISO: mismo orden que el .sort() previo
  const ultimoConHoras = conHoras[conHoras.length - 1];
  if (ultimoConHoras === undefined) return null;
  const hasta = sumarDias(hoy, -1) < ultimoDia ? sumarDias(hoy, -1) : ultimoDia;
  let sinHoras = 0;
  for (let dia = sumarDias(ultimoConHoras, 1); dia <= hasta; dia = sumarDias(dia, 1)) {
    const esDomingo = diasEntre(lunesDe(dia), dia) === 6;
    if (!esDomingo && !(dia in horasPorDia)) sinHoras++;
  }
  return sinHoras >= DIAS_SIN_DATOS ? ultimoConHoras : null;
}

/** Las ventas de cada día con datos: las que trajo la RPC y, en cada día con horas sin ventas, ceros (trabajó y no vendió). */
function ventasConDiasTrabajados(a: ColportorAcumulado): Record<Fecha, VentasDelDia> {
  const ventas: Record<Fecha, VentasDelDia> = { ...a.ventasPorDia };
  for (const fecha of Object.keys(a.horasPorDia)) {
    ventas[fecha] ??= { presentaciones: 0, ventas: 0, monto: 0, cobrado: null };
  }
  return ventas;
}

const EMBUDO_VACIO: EmbudoDelPeriodo = { visitas: 0, casas: 0, rechazadas: 0, noContestan: 0, bonificables: 0 };

/**
 * El embudo de una fila de `ventas_por_ciudad_y_colportor` (0215), o `null` si la base todavía no devuelve esas columnas (una
 * base sin 0215: el panel muestra «—», no ceros). Los dos porcentajes (con un decimal, sobre las casas visitadas, `null` sin casas)
 * vuelven a ser cantidades de casas, que sí se pueden sumar entre colportores.
 */
function embudoDeFila(rpc: string, fila: Objeto): EmbudoDelPeriodo | null {
  if (typeof fila.visitas !== "number") return null;
  const casas = numero(rpc, fila, "casas");
  const casasDe = (campo: string): number => {
    const porcentaje = fila[campo];
    if (porcentaje === null || porcentaje === undefined) return 0;
    if (typeof porcentaje !== "number" || !Number.isFinite(porcentaje)) throw new RespuestaInesperada(rpc, `\`${campo}\` no es un número ni null`);
    return Math.min(casas, Math.round((porcentaje * casas) / 100));
  };
  return {
    visitas: numero(rpc, fila, "visitas"),
    casas,
    rechazadas: casasDe("porcentajeRechazo"),
    noContestan: casasDe("porcentajeNoContesta"),
    bonificables: numero(rpc, fila, "bonificables"),
  };
}

/**
 * Un período con horas y sin visitas es un período de ceros (trabajó y no visitó), no «sin datos»: las cantidades van en 0 y los
 * porcentajes, sin casas, salen «—». Solo si la base trae el embudo.
 */
function completarConCeros(a: ColportorAcumulado): void {
  for (const fecha of Object.keys(a.horasPorDia)) {
    a.embudoPorDia[fecha] ??= EMBUDO_VACIO;
    a.embudoPorSemana[lunesDe(fecha)] ??= EMBUDO_VACIO;
    a.embudoPorMes[primeroDelMes(fecha)] ??= EMBUDO_VACIO;
  }
}

function ordenarColportores(
  colportores: Map<string, ColportorAcumulado>,
  hoy: Fecha,
  ultimoDia: Fecha,
  bajas: ReadonlyMap<string, BajaDeCuenta>,
  conEmbudo: boolean,
): ColportorHoras[] {
  return [...colportores.values()]
    .sort((a, b) => COLLATOR.compare(a.apellido, b.apellido) || COLLATOR.compare(a.nombreSolo, b.nombreSolo))
    .map(
      (a): ColportorHoras => ({
        id: a.id,
        nombre: a.nombre,
        horasPorDia: a.horasPorDia,
        acompaniadasPorDia: a.acompaniadasPorDia,
        ventasPorDia: ventasConDiasTrabajados(a),
        ...(conEmbudo ? { embudoPorDia: a.embudoPorDia, embudoPorSemana: a.embudoPorSemana, embudoPorMes: a.embudoPorMes } : {}),
        sinDatosDesde: sinDatosDesde(a.horasPorDia, hoy, ultimoDia),
        // Quien figura por sus horas o sus ventas y tiene la cuenta dada de baja (0219, #343) lleva la marca igual.
        ...(bajas.has(a.id) ? { cuentaDadaDeBaja: bajas.get(a.id) } : {}),
      }),
    );
}

/**
 * La elección que devuelve `preferencias_de_reporte()` / `guardar_preferencias_reporte()` (0223): una fila con las columnas, los
 * gráficos (`null` = sin elegir, `[]` = ninguno) y el interruptor del promedio, validados.
 */
function preferenciasDe(rpc: string, respuesta: unknown): PreferenciasDeReporte {
  const [fila] = filas(rpc, respuesta);
  if (!fila) throw new RespuestaInesperada(rpc, "no trajo la fila de preferencias");
  const { columnas, graficos, mostrar_promedio_del_grupo: mostrarPromedio } = fila;
  // Lo que la base devuelve se valida igual que lo que se manda: nunca se muestra una elección a medias. Una base sin la 0223 no trae el
  // interruptor y en ella `[]` quiere decir «los de todos»: no se lee a medias (la página avisa y muestra lo de todos).
  if (errorDePreferencias(columnas, graficos, mostrarPromedio) !== null) {
    throw new RespuestaInesperada(rpc, "las columnas, los gráficos o el promedio del grupo no son los conocidos");
  }
  return { columnas, graficos, mostrarPromedio } as PreferenciasDeReporte;
}

export function crearFuenteReportesRpc(
  cliente: ClienteRpc,
  campaniaElegida: () => Promise<string | null> = async () => null,
  ahora: () => Date = () => new Date(),
): Pick<FuenteDatosReportes, "obtenerHoras" | "obtenerPreferencias" | "guardarPreferencias"> {
  /** Cómo ve Reportes quien llama; `[]`, `null` y `false` si nunca guardó nada. Una falla sale como excepción (la página avisa y muestra lo de todos). */
  async function obtenerPreferencias(): Promise<PreferenciasDeReporte> {
    return preferenciasDe(RPC_LEER_PREFERENCIAS, await cliente.llamarRpc(RPC_LEER_PREFERENCIAS, {}));
  }

  /** Guarda las tres cosas enteras (columnas, gráficos y promedio). Nunca tira: una server action de producción tapa el mensaje de lo que tira. */
  async function guardarPreferencias(preferencias: PreferenciasDeReporte): Promise<ResultadoDeGuardado> {
    // El mismo control que hace la base: una elección que no se puede guardar no sale del panel.
    const invalida = errorDePreferencias(preferencias.columnas, preferencias.graficos, preferencias.mostrarPromedio);
    if (invalida !== null) {
      return { ok: false, causa: "rechazado", mensaje: "Esa elección de columnas o gráficos no se puede guardar. Tocá «Restablecer» y elegí de nuevo." };
    }
    try {
      const guardadas = preferenciasDe(
        RPC_GUARDAR_PREFERENCIAS,
        await cliente.llamarRpc(RPC_GUARDAR_PREFERENCIAS, {
          p_columnas: preferencias.columnas,
          p_graficos: preferencias.graficos,
          p_mostrar_promedio_del_grupo: preferencias.mostrarPromedio,
        }),
      );
      return { ok: true, preferencias: guardadas };
    } catch (error) {
      if (error instanceof ErrorSupabase) {
        const causa = causaDe(error);
        if (causa === "sesion-vencida") return { ok: false, causa: "rechazado", mensaje: MENSAJE_SESION_VENCIDA };
        // 42501 y los PR001 a PR004 traen su texto, ya escrito para la persona; sin él, el panel usa el suyo.
        if (causa === "rechazo") return { ok: false, causa: "rechazado", ...(error.message ? { mensaje: error.message } : {}) };
      }
      // Sin red, 5xx, límite de tráfico o una respuesta que no se entiende: no se pudo guardar y se puede reintentar.
      return { ok: false, causa: "sin-conexion" };
    }
  }

  async function obtenerHoras(): Promise<DatosHoras | null> {
    const campania = await campaniaProvisoriaConFechas(cliente, await campaniaElegida());
    if (!campania) return null;

    const hoy = hoyEnMontevideo(ahora());
    // Una campaña por empezar no tiene horas que leer (la RPC rechazaría un rango al revés).
    if (campania.fechaInicio > hoy) return null;
    const hasta = campania.fechaFin !== null && campania.fechaFin < hoy ? campania.fechaFin : hoy;

    let filasDeHoras: Objeto[];
    let filasDeVentas: Objeto[];
    let filasPorSemana: Objeto[];
    let filasPorMes: Objeto[];
    let inscriptos: unknown;
    let departamentoDe: Map<string, string | null>;
    try {
      [filasDeHoras, filasDeVentas, filasPorSemana, filasPorMes, inscriptos, departamentoDe] = await Promise.all([
        leerPorDia(RPC, cliente, campania.id, campania.fechaInicio, hasta),
        leerPorDia(RPC_VENTAS, cliente, campania.id, campania.fechaInicio, hasta),
        // Las casas y los porcentajes no se arman sumando días: se piden también por semana y por mes (0215).
        leerPorDia(RPC_VENTAS, cliente, campania.id, campania.fechaInicio, hasta, "semana"),
        leerPorDia(RPC_VENTAS, cliente, campania.id, campania.fechaInicio, hasta, "mes"),
        llamarRpcPorPaginas(cliente, RPC_INSCRIPTOS, { p_campania_id: campania.id }),
        departamentos(cliente, campania.id),
      ]);
    } catch (error) {
      if (campaniaYaNoVigente(error)) return null;
      throw error;
    }

    const ciudades = new Map<string, CiudadAcumulada>();
    const sinZona: CiudadAcumulada = { id: ID_SIN_ZONA, nombre: NOMBRE_SIN_ZONA, colportores: new Map() };

    const grupoDe = (rpc: string, fila: Objeto): CiudadAcumulada => {
      const ciudadId = cadenaONula(rpc, fila, "ciudad_id");
      if (ciudadId === null) return sinZona;
      let existente = ciudades.get(ciudadId);
      if (!existente) {
        existente = { id: ciudadId, nombre: cadenaONula(rpc, fila, "ciudad_nombre") ?? "Ciudad sin nombre", colportores: new Map() };
        ciudades.set(ciudadId, existente);
      }
      return existente;
    };

    const colportorDe = (rpc: string, ciudad: CiudadAcumulada, fila: Objeto): ColportorAcumulado => {
      const colportorId = cadena(rpc, fila, "colportor_id");
      let acumulado = ciudad.colportores.get(colportorId);
      if (!acumulado) {
        const nombre = cadenaONula(rpc, fila, "nombre") ?? "";
        const apellido = cadenaONula(rpc, fila, "apellido") ?? "";
        acumulado = {
          id: colportorId,
          nombre: nombreVisible(nombre, apellido, "Colportor sin nombre"),
          apellido,
          nombreSolo: nombre,
          horasPorDia: {},
          acompaniadasPorDia: {},
          ventasPorDia: {},
          embudoPorDia: {},
          embudoPorSemana: {},
          embudoPorMes: {},
        };
        ciudad.colportores.set(colportorId, acumulado);
      }
      return acumulado;
    };

    const presentes = new Set<string>();
    for (const fila of filasDeHoras) {
      const acumulado = colportorDe(RPC, grupoDe(RPC, fila), fila);
      presentes.add(acumulado.id);

      // El colportor figura aunque este día no tenga jornadas; el día solo entra si tuvo alguna cerrada.
      const horas = numero(RPC, fila, "horas");
      if (numero(RPC, fila, "jornadas") > 0) {
        const fecha = dia(RPC, fila, "periodo_inicio");
        acumulado.horasPorDia[fecha] = Math.round(((acumulado.horasPorDia[fecha] ?? 0) + horas) * 100) / 100;
        // Las jornadas con acompañante del día (HU-REP-001): el mismo día con datos que las horas, aunque sean 0.
        acumulado.acompaniadasPorDia[fecha] = (acumulado.acompaniadasPorDia[fecha] ?? 0) + numero(RPC, fila, "jornadas_acompaniadas");
      }
    }

    // Las ventas del día. Una fila con 0 ventas y 0 presentaciones es solo para la comparación del servidor: no es un día con datos.
    let conEmbudo = false;
    for (const fila of filasDeVentas) {
      const acumulado = colportorDe(RPC_VENTAS, grupoDe(RPC_VENTAS, fila), fila);
      presentes.add(acumulado.id);
      // El embudo del día: antes del descarte de abajo, porque un día de solo rechazos tiene visitas y ninguna venta.
      const embudo = embudoDeFila(RPC_VENTAS, fila);
      if (embudo) {
        conEmbudo = true;
        acumulado.embudoPorDia[dia(RPC_VENTAS, fila, "periodo_inicio")] = embudo;
      }
      const ventas = numero(RPC_VENTAS, fila, "ventas");
      const presentaciones = numero(RPC_VENTAS, fila, "presentaciones");
      const centavos = numero(RPC_VENTAS, fila, "monto_total");
      if (ventas === 0 && presentaciones === 0 && centavos === 0) continue;
      const fecha = dia(RPC_VENTAS, fila, "periodo_inicio");
      const antes = acumulado.ventasPorDia[fecha];
      acumulado.ventasPorDia[fecha] = {
        presentaciones: (antes?.presentaciones ?? 0) + presentaciones,
        ventas: (antes?.ventas ?? 0) + ventas,
        // La base guarda centavos; el contrato de la vista, $U.
        monto: Math.round(((antes?.monto ?? 0) + centavos / 100) * 100) / 100,
        // V2: lo cobrado todavía no se calcula (la RPC lo manda en null).
        cobrado: null,
      };
    }

    // El embudo por semana (clave: su lunes) y por mes (clave: su día 1): los mismos colportores que ya figuran por sus horas o sus
    // ventas, y los que solo tienen visitas. Un tramo partido puede traer la misma semana dos veces, con las mismas cifras.
    for (const [filasDelPeriodo, destino] of [
      [filasPorSemana, "embudoPorSemana"],
      [filasPorMes, "embudoPorMes"],
    ] as const) {
      for (const fila of filasDelPeriodo) {
        const embudo = embudoDeFila(RPC_VENTAS, fila);
        if (!embudo) continue;
        conEmbudo = true;
        const acumulado = colportorDe(RPC_VENTAS, grupoDe(RPC_VENTAS, fila), fila);
        presentes.add(acumulado.id);
        acumulado[destino][dia(RPC_VENTAS, fila, "periodo_inicio")] = embudo;
      }
    }
    if (conEmbudo) {
      for (const ciudad of [...ciudades.values(), sinZona]) for (const colportor of ciudad.colportores.values()) completarConCeros(colportor);
    }

    // Los inscriptos que todavía no tienen ninguna jornada cerrada figuran sin horas (guion), en su ciudad o sin zona.
    // `zonas_por_colportor()` también dice quién tiene la cuenta dada de baja (0219): la marca va a todos los que figuran.
    const bajas = new Map<string, BajaDeCuenta>();
    for (const fila of filas(RPC_INSCRIPTOS, inscriptos)) {
      const baja = bajaDeCuentaDe(RPC_INSCRIPTOS, fila);
      if (baja) bajas.set(cadena(RPC_INSCRIPTOS, fila, "colportor_id"), baja);
      if (presentes.has(cadena(RPC_INSCRIPTOS, fila, "colportor_id"))) continue;
      colportorDe(RPC_INSCRIPTOS, grupoDe(RPC_INSCRIPTOS, fila), fila);
    }

    const aCiudad = (c: CiudadAcumulada, departamento: string | null): CiudadHoras => ({
      id: c.id,
      nombre: c.nombre,
      departamento,
      colportores: ordenarColportores(c.colportores, hoy, hasta, bajas, conEmbudo),
    });

    const lista = [...ciudades.values()]
      .sort((a, b) => COLLATOR.compare(a.nombre, b.nombre))
      .map((c) => aCiudad(c, departamentoDe.get(c.id) ?? null));
    if (sinZona.colportores.size > 0) lista.push(aCiudad(sinZona, null));

    return { inicioCampania: campania.fechaInicio, finCampania: campania.fechaFin, hoy, ciudades: lista };
  }

  return { obtenerHoras, obtenerPreferencias, guardarPreferencias };
}
