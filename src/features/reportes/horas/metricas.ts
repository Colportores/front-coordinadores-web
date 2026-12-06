import type { EmbudoDelPeriodo } from "@/datos/reportes/contrato";
import {
  CIFRA_SIN_DATOS,
  cifraDeDias,
  embudoDelPeriodo,
  esPorcentajeDeCasas,
  porcentajeDeCasas,
  porCobrarDe,
  serieDeColportor,
  serieSuma,
  tendenciaDe,
  tendenciaEnPuntos,
  type Agregar,
  type Cifra,
  type ColumnaDeReporte,
  type DiasDeColportor,
  type Granularidad,
  type Medida,
  type Tendencia,
} from "./calculo";

/**
 * Las cifras de la vista 32 (HU-REP-001 y HU-REP-002): cuáles son, cómo se llaman en la tabla y en las tarjetas, y
 * cómo se juntan los días de uno o de varios colportores en la cifra de un período.
 */

/**
 * El % por cobrar es V2: depende de los cobros y de Cuentas (HU-COB-005 y HU-CTA-005) y se conecta después del 20/11
 * (plan-sprints §5). Hasta entonces la tarjeta y la columna no se muestran. Al conectarlo, cambiar esta línea.
 */
export const MOSTRAR_POR_COBRAR = false;

export interface DefinicionDeCifra {
  clave: ColumnaDeReporte;
  /** Encabezado de la columna de la tabla. */
  columna: string;
  /** Nombre en la tarjeta (en mayúsculas) y en la frase que describe el gráfico; `null` si no tiene tarjeta (el monto va con las ventas). */
  tarjeta: { etiqueta: string; nombre: string } | null;
  /** Cómo se nombra en la descripción de la tabla. */
  nombre: string;
}

const CIFRAS_DEL_DISENO: DefinicionDeCifra[] = [
  { clave: "horas", columna: "HORAS", tarjeta: { etiqueta: "HORAS", nombre: "Horas" }, nombre: "horas" },
  { clave: "visitas", columna: "VISITAS", tarjeta: { etiqueta: "VISITAS", nombre: "Visitas" }, nombre: "visitas" },
  { clave: "casas", columna: "CASAS", tarjeta: { etiqueta: "CASAS", nombre: "Casas visitadas" }, nombre: "casas" },
  { clave: "presentaciones", columna: "PRESENTACIONES", tarjeta: { etiqueta: "PRESENTACIONES", nombre: "Presentaciones" }, nombre: "presentaciones" },
  { clave: "porcentajeRechazo", columna: "% RECHAZO", tarjeta: { etiqueta: "% RECHAZO", nombre: "% de rechazo" }, nombre: "% de rechazo" },
  { clave: "porcentajeNoContesta", columna: "% NO CONTESTA", tarjeta: { etiqueta: "% NO CONTESTA", nombre: "% de «no contesta»" }, nombre: "% de «no contesta»" },
  { clave: "ventas", columna: "VENTAS", tarjeta: { etiqueta: "VENTAS", nombre: "Ventas" }, nombre: "ventas" },
  { clave: "bonificables", columna: "BONIFICABLES", tarjeta: { etiqueta: "BONIFICABLES", nombre: "Libros bonificables" }, nombre: "libros bonificables" },
  { clave: "monto", columna: "MONTO", tarjeta: { etiqueta: "MONTO", nombre: "Monto" }, nombre: "monto" },
  { clave: "porCobrar", columna: "% POR COBRAR", tarjeta: { etiqueta: "% POR COBRAR", nombre: "% por cobrar" }, nombre: "% por cobrar" },
];

/** Las cifras de Días, Semanas y Meses, en el orden del embudo del diseño (vista 32 · K · 01): las columnas de todos. */
export const COLUMNAS_DE_TODOS: readonly ColumnaDeReporte[] = CIFRAS_DEL_DISENO.map((c) => c.clave);

/** Las cifras que la vista muestra, en el orden del diseño. */
export function cifrasVisibles(porCobrar: boolean): DefinicionDeCifra[] {
  return CIFRAS_DEL_DISENO.filter((c) => c.clave !== "porCobrar" || porCobrar);
}

/** La definición de una cifra de Días, Semanas y Meses (todas las que el panel conoce, menos las tres del rango libre). */
export function definicionDe(clave: ColumnaDeReporte): DefinicionDeCifra {
  const cifra = [...CIFRAS_DEL_DISENO, ...CIFRAS_DEL_RANGO].find((c) => c.clave === clave);
  if (!cifra) throw new Error(`Cifra desconocida: ${clave}`);
  return cifra;
}

/** «horas», «horas y presentaciones», «horas, presentaciones y ventas». */
export function listarNombres(cifras: DefinicionDeCifra[]): string {
  const nombres = cifras.map((c) => c.nombre);
  if (nombres.length <= 1) return nombres.join("");
  return `${nombres.slice(0, -1).join(", ")} y ${nombres[nombres.length - 1]}`;
}

/**
 * Las cifras del rango libre (issue #107, «Rango horas»): las horas con sus tres cifras nuevas —días trabajados, promedio
 * de horas por día trabajado y jornadas con acompañamiento— y, después, las de ventas de siempre.
 */
const CIFRAS_DEL_RANGO: DefinicionDeCifra[] = [
  { clave: "horas", columna: "HORAS", tarjeta: { etiqueta: "HORAS", nombre: "Horas" }, nombre: "horas" },
  { clave: "diasTrabajados", columna: "DÍAS TRABAJADOS", tarjeta: null, nombre: "días trabajados" },
  { clave: "promedio", columna: "PROMEDIO POR DÍA", tarjeta: { etiqueta: "PROMEDIO POR DÍA", nombre: "Promedio por día trabajado" }, nombre: "promedio por día trabajado" },
  { clave: "acompaniadas", columna: "CON ACOMPAÑAMIENTO", tarjeta: { etiqueta: "JORNADAS CON ACOMPAÑAMIENTO", nombre: "Jornadas con acompañamiento" }, nombre: "jornadas con acompañamiento" },
  // Las de ventas de siempre. Las del embudo (visitas, casas, porcentajes, bonificables) no están en el rango libre: las casas y los
  // porcentajes no se arman sumando días, y el diseño (32 · K) las dibuja en Días, Semanas y Meses. El monto va con las ventas.
  ...CIFRAS_DEL_DISENO.filter((c) => ["presentaciones", "ventas", "monto", "porCobrar"].includes(c.clave)).map((c) =>
    c.clave === "monto" ? { ...c, tarjeta: null } : c,
  ),
];

/** Las cifras que muestra el rango libre, en orden: las del reporte de horas primero. */
export function cifrasDelRango(porCobrar: boolean): DefinicionDeCifra[] {
  return CIFRAS_DEL_RANGO.filter((c) => c.clave !== "porCobrar" || porCobrar);
}

/** Cómo se junta la cifra de un conjunto de días, para cada cifra que se muestra. */
export type Agregadores = Record<ColumnaDeReporte, Agregar>;

/** Los agregadores de un colportor, o de varios juntos (la suma de lo que cada uno tenga en cada día). */
export function agregadoresDe(colportores: DiasDeColportor[], granularidad?: Granularidad): Agregadores {
  const suma = (medida: Medida): Agregar => {
    const serie = serieSuma(colportores.map((c) => serieDeColportor(c, medida)));
    return (dias) => cifraDeDias(serie, dias);
  };
  const monto = suma("monto");
  const cobrado = suma("cobrado");
  const horas = suma("horas");
  // Las casas y los rechazos de un período son los que la base contó para ese período (y no la suma de sus días): de un colportor
  // se suman entre colportores. Sin granularidad (el rango libre) o de un tramo del período no se saben: sin datos.
  const delEmbudo =
    (campo: keyof EmbudoDelPeriodo): Agregar =>
    (dias, parcial) => {
      let cuenta = 0;
      let hayDatos = false;
      for (const colportor of colportores) {
        const embudo = embudoDelPeriodo(colportor, granularidad, dias, parcial);
        if (!embudo) continue;
        cuenta += embudo[campo];
        hayDatos = true;
      }
      return hayDatos ? { valor: cuenta, hayDatos } : CIFRA_SIN_DATOS;
    };
  // Las visitas y los bonificables sí se suman entre días: si la base no trajo el período entero (o es un tramo de un mes en curso),
  // se suman los días que haya.
  const delPeriodoOSumaDeDias =
    (campo: "visitas" | "bonificables", sumaDeDias: Agregar): Agregar =>
    (dias, parcial) => {
      const delPeriodo = delEmbudo(campo)(dias, parcial);
      return delPeriodo.hayDatos ? delPeriodo : sumaDeDias(dias);
    };
  const casas = delEmbudo("casas");
  const rechazadas = delEmbudo("rechazadas");
  const noContestan = delEmbudo("noContestan");
  // Los días trabajados son los días con horas de cada colportor sumados: dos colportores el mismo día son dos.
  const diasTrabajados: Agregar = (dias) => {
    let cuenta = 0;
    for (const colportor of colportores) for (const dia of dias) if (colportor.horasPorDia[dia] !== undefined) cuenta++;
    return cuenta > 0 ? { valor: cuenta, hayDatos: true } : CIFRA_SIN_DATOS;
  };
  const acompaniadas: Agregar = (dias) => {
    let cuenta = 0;
    let hayDatos = false;
    for (const colportor of colportores) {
      for (const dia of dias) {
        const del = colportor.acompaniadasPorDia?.[dia];
        if (del === undefined) continue;
        cuenta += del;
        hayDatos = true;
      }
    }
    return hayDatos ? { valor: cuenta, hayDatos } : CIFRA_SIN_DATOS;
  };
  return {
    horas,
    diasTrabajados,
    // Horas ÷ días trabajados de los mismos días: lo que dice la RPC (`horas / dias_trabajados`) sumando las filas.
    promedio: (dias) => {
      const total = horas(dias);
      const trabajados = diasTrabajados(dias);
      return total.hayDatos && trabajados.hayDatos ? { valor: total.valor / trabajados.valor, hayDatos: true } : CIFRA_SIN_DATOS;
    },
    acompaniadas,
    visitas: delPeriodoOSumaDeDias("visitas", suma("visitas")),
    casas,
    // Los porcentajes se calculan con las casas del período, nunca promediando los de cada colportor.
    porcentajeRechazo: (dias, parcial) => porcentajeDeCasas(rechazadas(dias, parcial), casas(dias, parcial)),
    porcentajeNoContesta: (dias, parcial) => porcentajeDeCasas(noContestan(dias, parcial), casas(dias, parcial)),
    presentaciones: suma("presentaciones"),
    ventas: suma("ventas"),
    bonificables: delPeriodoOSumaDeDias("bonificables", suma("bonificables")),
    monto,
    // No es una suma de días: se calcula con el monto y lo cobrado de todo el período.
    porCobrar: (dias) => porCobrarDe(monto(dias), cobrado(dias)),
  };
}

/** Tendencia de una cifra contra el período anterior: en porcentaje, salvo el % por cobrar, que se dice en puntos. */
export function tendenciaDeCifra(clave: ColumnaDeReporte, actual: Cifra, base: Cifra | null): Tendencia | null {
  if (clave === "porCobrar") return tendenciaEnPuntos(actual, base);
  if (esPorcentajeDeCasas(clave)) return tendenciaEnPuntos(actual, base, clave === "porcentajeRechazo" ? "de rechazo" : "de «no contesta»");
  return tendenciaDe(actual, base);
}
