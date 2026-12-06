import type { CiudadHoras, ColportorHoras, DatosHoras, EmbudoDelPeriodo, Fecha, VentasDelDia } from "@/datos/reportes/contrato";
import { diaDeSemana, sumarDias } from "@/datos/reportes/fechas";

/** Datos chicos y a mano para los tests de la vista 32: cada cifra se puede calcular de cabeza. */

/** Horas por día de trabajo (sin domingos) entre dos fechas, ambas incluidas. */
export function horasConstantes(desde: Fecha, hasta: Fecha, horas: number, salvo: Record<Fecha, number | null> = {}) {
  const resultado: Record<Fecha, number> = {};
  for (let d = desde; d <= hasta; d = sumarDias(d, 1)) {
    if (diaDeSemana(d) === 0) continue;
    const propio = salvo[d];
    if (propio === null) continue;
    resultado[d] = propio ?? horas;
  }
  return resultado;
}

/** Lo mismo que `horasConstantes`, para las ventas: el mismo día con las mismas cifras entre dos fechas. */
export function ventasConstantes(
  desde: Fecha,
  hasta: Fecha,
  dia: VentasDelDia,
  salvo: Record<Fecha, VentasDelDia | null> = {},
): Record<Fecha, VentasDelDia> {
  const resultado: Record<Fecha, VentasDelDia> = {};
  for (let d = desde; d <= hasta; d = sumarDias(d, 1)) {
    if (diaDeSemana(d) === 0) continue;
    const propio = salvo[d];
    if (propio === null) continue;
    resultado[d] = propio ?? dia;
  }
  return resultado;
}

export function colportor(
  id: string,
  nombre: string,
  horasPorDia: Record<Fecha, number>,
  sinDatosDesde: Fecha | null = null,
  ventasPorDia: Record<Fecha, VentasDelDia> = {},
  acompaniadasPorDia?: Record<Fecha, number>,
): ColportorHoras {
  // Sin acompañamientos dichos, cada día con horas figura con 0 acompañadas (mismo conjunto de días que las horas).
  const sinAcompanar = Object.fromEntries(Object.keys(horasPorDia).map((fecha) => [fecha, 0]));
  return { id, nombre, horasPorDia, acompaniadasPorDia: { ...sinAcompanar, ...acompaniadasPorDia }, ventasPorDia, sinDatosDesde };
}

/**
 * Campaña desde el lunes 05/10 hasta hoy, miércoles 21/10 (S1 = 5 al 10, S2 = 12 al 17, S3 = 19 al 21, en curso).
 *   Ana (Rivera): 6 h por día; hoy 3 h.            S1 36, S2 36.
 *   Beto (Rivera): 8 h hasta el jueves 15/10, después sin datos.   S1 48, S2 32.
 *   Carla (Artigas): 5 h por día.                  S1 30, S2 30.
 *   Dario (Bella Unión): 4 h por día.              S1 24, S2 24.
 */
export function datosDePrueba(): DatosHoras {
  const ciudades: CiudadHoras[] = [
    {
      id: "rivera",
      nombre: "Rivera",
      departamento: "Rivera",
      colportores: [
        colportor("ana", "Ana Silva", horasConstantes("2026-10-05", "2026-10-21", 6, { "2026-10-21": 3 })),
        colportor("beto", "Beto Techera", horasConstantes("2026-10-05", "2026-10-15", 8), "2026-10-15"),
      ],
    },
    {
      id: "artigas",
      nombre: "Artigas",
      departamento: "Artigas",
      colportores: [colportor("carla", "Carla Rey", horasConstantes("2026-10-05", "2026-10-21", 5))],
    },
    {
      id: "bella-union",
      nombre: "Bella Unión",
      departamento: "Artigas",
      colportores: [colportor("dario", "Darío Viera", horasConstantes("2026-10-05", "2026-10-21", 4))],
    },
  ];
  return { inicioCampania: "2026-10-05", finCampania: null, hoy: "2026-10-21", ciudades };
}

const dia = (presentaciones: number, ventas: number, monto: number, cobrado: number | null): VentasDelDia => ({
  presentaciones,
  ventas,
  monto,
  cobrado,
});

/**
 * Los mismos colportores de `datosDePrueba` con sus ventas. Cada día de trabajo (sin domingos) de una semana vale lo
 * mismo, así que cada total se hace de cabeza:
 *   Ana:   S1 = 6 días de 4 pres., 1 venta, $U 1.000 (cobró 800); S2 = 6 días de 5 / 2 / 1.500 (900);
 *          S3 = 19 y 20 de 5 / 2 / 1.500 (cobró 1.500); hoy, 21, 2 / 0 / 0 / 0.
 *   Beto:  S1 = 6 días de 3 / 1 / 800 (800); S2 = 12 al 15 de 3 / 1 / 800 (400); después sin datos.
 *   Carla: S1 = 6 días de 6 / 2 / 2.000 (1.000); S2 y S3 = 6 / 3 / 3.000 (1.500).
 *   Darío: S1 = 6 días de 2 / 1 / 500 (500); S2 y S3 = 3 / 1 / 600 (600).
 * Todas las ciudades: S1 = 90 pres., 30 ventas, $U 25.800 (cobró 18.600, 28 % por cobrar);
 *                     S2 = 96 pres., 40 ventas, $U 33.800 (cobró 19.600, 42 % por cobrar).
 */
export function datosDePruebaConVentas(): DatosHoras {
  const base = datosDePrueba();
  const ventas: Record<string, Record<Fecha, VentasDelDia>> = {
    ana: {
      ...ventasConstantes("2026-10-05", "2026-10-10", dia(4, 1, 1000, 800)),
      ...ventasConstantes("2026-10-12", "2026-10-17", dia(5, 2, 1500, 900)),
      ...ventasConstantes("2026-10-19", "2026-10-21", dia(5, 2, 1500, 1500), { "2026-10-21": dia(2, 0, 0, 0) }),
    },
    beto: {
      ...ventasConstantes("2026-10-05", "2026-10-10", dia(3, 1, 800, 800)),
      ...ventasConstantes("2026-10-12", "2026-10-15", dia(3, 1, 800, 400)),
    },
    carla: {
      ...ventasConstantes("2026-10-05", "2026-10-10", dia(6, 2, 2000, 1000)),
      ...ventasConstantes("2026-10-12", "2026-10-21", dia(6, 3, 3000, 1500)),
    },
    dario: {
      ...ventasConstantes("2026-10-05", "2026-10-10", dia(2, 1, 500, 500)),
      ...ventasConstantes("2026-10-12", "2026-10-21", dia(3, 1, 600, 600)),
    },
  };
  return {
    ...base,
    ciudades: base.ciudades.map((ciudad) => ({
      ...ciudad,
      colportores: ciudad.colportores.map((c) => ({ ...c, ventasPorDia: ventas[c.id] ?? {} })),
    })),
  };
}

/**
 * Los colportores de `datosDePrueba` con jornadas acompañadas (issue #107): cada día con horas figura con 0 y estos con 1.
 *   Ana: martes 13/10, miércoles 14/10 y martes 20/10.   Beto: martes 13/10.   Darío: viernes 16/10.
 * Del 12 al 17/10 (S2): Ana 2, Beto 1, Darío 1 = 4. Toda la campaña: Ana 3, Beto 1, Darío 1 = 5.
 */
export function conAcompanamientos(base: DatosHoras = datosDePrueba()): DatosHoras {
  const dias: Record<string, Fecha[]> = {
    ana: ["2026-10-13", "2026-10-14", "2026-10-20"],
    beto: ["2026-10-13"],
    dario: ["2026-10-16"],
  };
  return {
    ...base,
    ciudades: base.ciudades.map((ciudad) => ({
      ...ciudad,
      colportores: ciudad.colportores.map((c) => ({
        ...c,
        acompaniadasPorDia: { ...c.acompaniadasPorDia, ...Object.fromEntries((dias[c.id] ?? []).map((d) => [d, 1])) },
      })),
    })),
  };
}

/**
 * Las columnas de la tabla de antes de las cifras del embudo (vista 32 · K): con ellas se escribieron los tests de HU-REP-001 y
 * HU-REP-002. Es lo que ve quien eligió exactamente estas columnas (el % por cobrar solo si el panel lo muestra).
 */
export const COLUMNAS_ANTERIORES = ["horas", "presentaciones", "ventas", "monto", "porCobrar"] as const;

/** Las props de `ReporteHoras` de quien eligió `COLUMNAS_ANTERIORES`: la tabla de antes, con los gráficos de todos. */
export const VISTA_ANTERIOR = { preferencias: { columnas: [...COLUMNAS_ANTERIORES], graficos: null, mostrarPromedio: false } };

export const embudo = (visitas: number, casas: number, rechazadas: number, noContestan: number, bonificables: number): EmbudoDelPeriodo => ({
  visitas,
  casas,
  rechazadas,
  noContestan,
  bonificables,
});

/**
 * Dos colportores de Rivera con las cifras del embudo (vista 32 · K), campaña desde el lunes 05/10 hasta hoy, miércoles 21/10:
 *   Ana  S1: 60 visitas, 40 casas (10 rechazos, 8 no contesta), 5 bonificables · S2: 66, 50 (20, 10), 6 · S3 (en curso): 20, 15 (3, 3), 2.
 *   Beto S1: 30 visitas, 20 casas (2, 4), 2 bonificables · S2 y S3: trabajó y no hubo visitas (ceros).
 */
export function datosDePruebaConEmbudo(): DatosHoras {
  const ana: ColportorHoras = {
    ...colportor("ana", "Ana Silva", horasConstantes("2026-10-05", "2026-10-21", 6)),
    embudoPorDia: { "2026-10-20": embudo(10, 8, 2, 1, 1), "2026-10-21": embudo(10, 7, 1, 2, 1) },
    embudoPorSemana: { "2026-10-05": embudo(60, 40, 10, 8, 5), "2026-10-12": embudo(66, 50, 20, 10, 6), "2026-10-19": embudo(20, 15, 3, 3, 2) },
    embudoPorMes: { "2026-10-01": embudo(146, 105, 33, 21, 13) },
  };
  const beto: ColportorHoras = {
    ...colportor("beto", "Beto Techera", horasConstantes("2026-10-05", "2026-10-21", 8)),
    embudoPorSemana: { "2026-10-05": embudo(30, 20, 2, 4, 2), "2026-10-12": embudo(0, 0, 0, 0, 0), "2026-10-19": embudo(0, 0, 0, 0, 0) },
    embudoPorMes: { "2026-10-01": embudo(30, 20, 2, 4, 2) },
  };
  return {
    inicioCampania: "2026-10-05",
    finCampania: null,
    hoy: "2026-10-21",
    ciudades: [{ id: "rivera", nombre: "Rivera", departamento: "Rivera", colportores: [ana, beto] }],
  };
}
