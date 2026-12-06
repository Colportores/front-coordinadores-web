import {
  BAJAS_SIMULADAS,
  CIUDADES,
  NOMBRES,
  QUITADOS_SIMULADOS,
  ZONAS,
} from "@/datos/equipo/equipo-simulado";
import type {
  CifrasDeFicha,
  ColportorDeFicha,
  FichaDelColportor,
  FilaDeFicha,
  FuenteDatosFicha,
  MapaDeFicha,
  PeriodoDeLaFicha,
} from "@/datos/equipo/ficha/contrato";
import {
  fuenteZonasSimulada,
  DATOS_ZONAS_SIMULADO,
} from "@/datos/equipo/zonas/simulado";
import type { EstadoJornada } from "@/datos/inicio/contrato";
import { fuenteInicioSimulada } from "@/datos/inicio/simulado";
import { diasDeTrabajo } from "@/datos/equipo/ficha/dias-de-trabajo";
import { lunesDe, sumarDias } from "@/lib/dias";

/**
 * Datos de ejemplo de la ficha del colportor (diseño «33 Equipo», sección F, canvas del 30/11). Lucía Fernández lleva las cifras
 * del canvas; cualquier otra persona de Equipo o de Inicio sale de un generador que depende de su nombre (los mismos datos en cada
 * arranque). Rocío Benítez, recién sumada y sin zona, es la ficha sin jornadas. El día de hoy es el del canvas (mar 20/10).
 */

export const HOY_DE_LA_FICHA = "2026-10-20";
const INICIO = "2026-09-01";
const CAMPANIA = "Primavera 2026";
/** La jornada de Lucía en el canvas: «En jornada · desde 08:40». */
const LUCIA = "Lucía Fernández";
const SIN_JORNADAS = "Rocío Benítez";

function semillaDe(texto: string): number {
  let h = 2166136261;
  for (let i = 0; i < texto.length; i++)
    h = Math.imul(h ^ texto.charCodeAt(i), 16777619);
  return h >>> 0;
}

function generador(semilla: number): () => number {
  let estado = semilla >>> 0;
  return () => {
    estado = (Math.imul(estado ^ (estado >>> 15), 1 | estado) + 0x6d2b79f5) | 0;
    let t = estado;
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Celdas = [
  horas: number | null,
  casas: number,
  presentaciones: number,
  ventas: number,
  montoPesos: number,
];

/** Las jornadas de Lucía en el canvas: de hoy hacia atrás (mar 20/10 … mar 13/10, con «sin jornada» el mié 14/10). */
const DIAS_DE_LUCIA: Celdas[] = [
  [3.5, 14, 5, 2, 4600],
  [5.8, 19, 7, 3, 7150],
  [4.9, 16, 6, 1, 2300],
  [6.1, 21, 8, 2, 4150],
  [5.2, 17, 6, 1, 1900],
  [null, 0, 0, 0, 0],
  [5.5, 18, 7, 2, 4300],
];
/** Las semanas de Lucía en el canvas: S8 (en curso) a S2. */
const SEMANAS_DE_LUCIA: Celdas[] = [
  [9.3, 33, 12, 5, 11750],
  [27.1, 64, 29, 9, 21400],
  [28.4, 59, 30, 9, 20150],
  [26.0, 52, 27, 8, 18900],
  [25.2, 49, 25, 7, 16300],
  [24.8, 47, 22, 6, 14100],
  [22.0, 44, 18, 7, 16300],
];

function celdasGeneradas(
  r: () => number,
  cantidad: number,
  escala: number,
): Celdas[] {
  return Array.from({ length: cantidad }, (_, i) => {
    if (r() < 0.12 && i > 0) return [null, 0, 0, 0, 0] as Celdas;
    const casas = Math.round((10 + r() * 14) * escala);
    const presentaciones = Math.round(casas * (0.3 + r() * 0.15));
    const ventas = Math.min(
      presentaciones,
      Math.round(presentaciones * (0.2 + r() * 0.2)),
    );
    return [
      Math.round((3.2 + r() * 3) * 10 * escala) / 10,
      casas,
      presentaciones,
      ventas,
      ventas * (1500 + Math.round(r() * 1200)),
    ] as Celdas;
  });
}

function filaDe(
  desde: string,
  [horas, casas, presentaciones, ventas, montoPesos]: Celdas,
  extra: Partial<FilaDeFicha> = {},
): FilaDeFicha {
  return {
    desde,
    enCurso: false,
    sinJornada: horas === null,
    horas,
    casas,
    presentaciones,
    ventas,
    montoPesos,
    ...extra,
  };
}

function cifrasDeLucia(campania: boolean): CifrasDeFicha {
  return campania
    ? {
        casasVisitadas: 188,
        casasEnLaZona: 212,
        visitas: 412,
        presentaciones: 163,
        ventas: 52,
        montoPesos: 118_900,
        porCobrarPesos: 34_500,
        porCobrarPorcentaje: 29,
        anterior: null,
      }
    : {
        casasVisitadas: 64,
        casasEnLaZona: 212,
        visitas: 81,
        presentaciones: 29,
        ventas: 9,
        montoPesos: 21_400,
        porCobrarPesos: 4_700,
        porCobrarPorcentaje: 22,
        anterior: {
          casasVisitadas: 59,
          visitas: 77,
          presentaciones: 30,
          ventas: 9,
          porCobrarPorcentaje: 26,
        },
      };
}

function cifrasGeneradas(
  r: () => number,
  casasEnLaZona: number,
  campania: boolean,
): CifrasDeFicha {
  const casasVisitadas = Math.round(
    (campania ? 0.7 : 0.25) * casasEnLaZona * (0.8 + r() * 0.3),
  );
  const visitas = Math.round(casasVisitadas * (1.1 + r() * 0.3));
  const presentaciones = Math.round(visitas * (0.3 + r() * 0.15));
  const ventas = Math.round(presentaciones * (0.2 + r() * 0.2));
  const montoPesos = ventas * (1800 + Math.round(r() * 1000));
  const porCobrarPorcentaje = 15 + Math.round(r() * 20);
  const anterior = campania
    ? null
    : {
        casasVisitadas: Math.round(casasVisitadas * (0.85 + r() * 0.3)),
        visitas: Math.round(visitas * (0.85 + r() * 0.3)),
        presentaciones: Math.round(presentaciones * (0.85 + r() * 0.3)),
        ventas: Math.round(ventas * (0.85 + r() * 0.3)),
        porCobrarPorcentaje: Math.min(100, 12 + Math.round(r() * 24)),
      };
  return {
    casasVisitadas,
    casasEnLaZona,
    visitas,
    presentaciones,
    ventas,
    montoPesos,
    porCobrarPesos: Math.round((montoPesos * porCobrarPorcentaje) / 100),
    porCobrarPorcentaje,
    anterior,
  };
}

function ciudadDe(
  nombre: string,
): { ciudad: (typeof CIUDADES)[number]; indice: number } | null {
  for (const ciudad of CIUDADES) {
    const indice = NOMBRES[ciudad.id].indexOf(nombre);
    if (indice >= 0) return { ciudad, indice };
  }
  return null;
}

async function mapaSimulado(
  nombre: string,
  zonaNombre: string,
  zonaDesde: string,
): Promise<MapaDeFicha | null> {
  const ciudades = DATOS_ZONAS_SIMULADO.ciudades.filter(
    (c) => c.zonas.length > 0,
  );
  const delegida = ciudades.flatMap((c) =>
    c.zonas.map((zona) => ({ ciudad: c, zona })),
  );
  const { ciudad, zona } = delegida[semillaDe(nombre) % delegida.length];
  const todas = await fuenteZonasSimulada.casasDeLaCiudad(
    DATOS_ZONAS_SIMULADO.campaniaId,
    ciudad.id,
  );
  const casas = todas.filter((c) => c.zonaIds.includes(zona.id));
  return {
    ciudad: {
      ...ciudad,
      zonas: [{ ...zona, nombre: zonaNombre }],
      colportores: [],
    },
    zona: { ...zona, nombre: zonaNombre },
    zonaDesde,
    casas,
  };
}

/**
 * La ficha de quien se quitó de la campaña (33F·07 del canvas, «Agustín Barreto»: «del 01/09 al 13/10»): de solo lectura, con sus cifras
 * hasta el día en que se lo quitó (S7 «hasta el 13/10») y el mapa de su última zona.
 */
async function fichaDeQuitado(
  base: Pick<FichaDelColportor, "id" | "nombre" | "nombreDeLaCampania" | "calculadaA" | "cuentaDadaDeBaja">,
  nombre: string,
  quitado: (typeof QUITADOS_SIMULADOS)[string],
): Promise<FichaDelColportor> {
  const ciudad = CIUDADES.find((c) => c.id === quitado.ciudadId) ?? CIUDADES[0];
  const r = generador(semillaDe(nombre));
  const mapa = await mapaSimulado(nombre, quitado.zona, quitado.alta);
  const casasEnLaZona = mapa ? mapa.casas.length : null;
  const dias = diasDeTrabajo(quitado.baja, quitado.alta).slice(0, 7);
  const filasDeDias = celdasGeneradas(r, dias.length, 1).map((c, i) => filaDe(dias[i], c));
  const lunesDeLaBaja = lunesDe(quitado.baja);
  const filasDeSemanas = celdasGeneradas(r, 6, 2.6).map((c, i) =>
    filaDe(sumarDias(lunesDeLaBaja, -7 * i), c, { semana: 7 - i }),
  );
  const semana: PeriodoDeLaFicha = {
    cifras: cifrasGeneradas(r, casasEnLaZona ?? 200, false),
    filas: filasDeDias,
    semana: {
      numero: 7,
      desde: lunesDeLaBaja,
      hasta: sumarDias(lunesDeLaBaja, 5),
      enCurso: false,
      actual: 7,
    },
  };
  const campania: PeriodoDeLaFicha = {
    cifras: cifrasGeneradas(r, casasEnLaZona ?? 200, true),
    filas: filasDeSemanas,
  };
  return {
    ...base,
    ciudad: ciudad.nombre,
    departamento: ciudad.departamento,
    enLaCampaniaDesde: quitado.alta,
    estadoDeJornada: "finalizada",
    jornadaDesde: null,
    ultimoPushAt: null,
    quitadoDeLaCampania: { alta: quitado.alta, baja: quitado.baja },
    ultimaZona: { nombre: quitado.zona, eliminada: false },
    sinJornadas: false,
    mapa,
    semana,
    campania,
  };
}

export function crearFuenteFichaSimulada(
  ahora: () => Date = () => new Date(),
): FuenteDatosFicha {
  return {
    async obtenerFicha({
      id,
      nombre,
    }: ColportorDeFicha): Promise<FichaDelColportor | null> {
      const lugar =
        ciudadDe(nombre) ??
        (nombre === SIN_JORNADAS
          ? { ciudad: CIUDADES[1], indice: -1 }
          : { ciudad: CIUDADES[0], indice: 0 });
      const tablero = await fuenteInicioSimulada.obtenerTablero();
      const delDia =
        (tablero?.ciudades ?? [])
          .flatMap((c) => c.colportores)
          .find((c) => c.nombre === nombre) ?? null;
      const sinZona =
        nombre === SIN_JORNADAS ||
        (tablero?.sinZona ?? []).some((c) => c.nombre === nombre && c.id === id);
      const base = {
        id,
        nombre,
        ciudad: lugar.ciudad.nombre,
        departamento: lugar.ciudad.departamento,
        nombreDeLaCampania: CAMPANIA,
        cuentaDadaDeBaja: BAJAS_SIMULADAS[nombre] ?? null,
        calculadaA: ahora().toISOString(),
      };
      const estadoDeJornada: EstadoJornada = sinZona
        ? "sin-iniciar"
        : (delDia?.estado ?? "finalizada");

      if (sinZona) {
        const vacio: PeriodoDeLaFicha = {
          cifras: {
            casasVisitadas: 0,
            casasEnLaZona: null,
            visitas: 0,
            presentaciones: 0,
            ventas: 0,
            montoPesos: 0,
            porCobrarPesos: null,
            porCobrarPorcentaje: null,
            anterior: null,
          },
          filas: [],
        };
        return {
          ...base,
          enLaCampaniaDesde: HOY_DE_LA_FICHA,
          estadoDeJornada,
          jornadaDesde: null,
          ultimoPushAt: null,
          sinJornadas: true,
          mapa: null,
          semana: vacio,
          campania: vacio,
        };
      }

      const quitado = QUITADOS_SIMULADOS[nombre];
      if (quitado) return fichaDeQuitado(base, nombre, quitado);

      const r = generador(semillaDe(nombre));
      const esLucia = nombre === LUCIA;
      const diasCeldas = esLucia ? DIAS_DE_LUCIA : celdasGeneradas(r, 7, 1);
      const semanasCeldas = esLucia
        ? SEMANAS_DE_LUCIA
        : celdasGeneradas(r, 7, 2.6);
      const casasEnLaZona = esLucia ? 212 : 150 + Math.floor(r() * 120);
      const zonaNombre =
        lugar.indice >= 0 ? ZONAS[lugar.ciudad.id][lugar.indice] : "Centro";
      const mapa = await mapaSimulado(nombre, zonaNombre, INICIO);

      // Los últimos siete días de trabajo (lunes a sábado), como el canvas: mar 20/10 … mar 13/10.
      const diasDeLaTabla = diasDeTrabajo(HOY_DE_LA_FICHA, INICIO);
      const filasDeDias = diasCeldas.map((c, i) =>
        filaDe(
          diasDeLaTabla[i],
          c,
          i === 0
            ? {
                enCurso: true,
                ...(estadoDeJornada === "en-jornada"
                  ? { enJornadaDesde: "08:40" }
                  : {}),
              }
            : {},
        ),
      );
      // La semana S8 empieza el lunes 19/10 y cada semana anterior, siete días antes.
      const filasDeSemanas = semanasCeldas.map((c, i) =>
        filaDe(
          sumarDias("2026-10-19", -7 * i),
          c,
          i === 0 ? { enCurso: true, semana: 8 - i } : { semana: 8 - i },
        ),
      );

      const semana: PeriodoDeLaFicha = {
        cifras: esLucia
          ? cifrasDeLucia(false)
          : {
              ...cifrasGeneradas(r, casasEnLaZona, false),
              casasEnLaZona: mapa ? mapa.casas.length : casasEnLaZona,
            },
        filas: filasDeDias,
        semana: {
          numero: 7,
          desde: "2026-10-12",
          hasta: "2026-10-17",
          enCurso: false,
          actual: 8,
        },
      };
      const campania: PeriodoDeLaFicha = {
        cifras: esLucia
          ? cifrasDeLucia(true)
          : {
              ...cifrasGeneradas(r, casasEnLaZona, true),
              casasEnLaZona: mapa ? mapa.casas.length : casasEnLaZona,
            },
        filas: filasDeSemanas,
      };

      return {
        ...base,
        enLaCampaniaDesde: INICIO,
        estadoDeJornada,
        jornadaDesde: estadoDeJornada === "en-jornada" ? "08:40" : null,
        ultimoPushAt: delDia?.ultimoPushAt ?? null,
        sinJornadas: false,
        mapa,
        semana,
        campania,
      };
    },
  };
}

export const fuenteFichaSimulada: FuenteDatosFicha = crearFuenteFichaSimulada();
