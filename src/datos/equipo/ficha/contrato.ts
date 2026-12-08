/**
 * Contrato de datos de la ficha del colportor (vista 33 · F, HU-CAM-008, front-coordinadores-web#82): lo que la ficha
 * necesita y la interfaz de la fuente. Lo implementan la fuente simulada (`simulado.ts`) y la de las RPC de Supabase
 * (`rpc.ts`, ADR-013: no hay BFF), que arma la ficha con las RPC que ya usan Equipo, Inicio y Reportes.
 *
 * Solo cifras, nombres de colportores y la dirección de la casa que se toca (decisión de Cristian, 30/11, «33F · 01»): nunca el
 * nombre ni el teléfono de un cliente (R-RP01, ADR-004).
 */

import type { EstadoJornada } from "@/datos/inicio/contrato";
import type {
  CasaDeCiudad,
  CiudadDeCampania,
  ZonaDeCiudad,
} from "@/datos/equipo/zonas/contrato";
import type { BajaDeCuenta } from "@/datos/supabase/baja-de-cuenta";

/** De dónde se abre la ficha: decide con qué período abre (decisión de Cristian, 30/11, «33F · 02»). */
export type OrigenDeFicha = "equipo" | "inicio";

/** «Esta semana» (la última semana completa) o «Campaña» (desde el primer día de la campaña). */
export type PeriodoDeFicha = "semana" | "campania";

/** A quién se le abre la ficha: el nombre ya se conoce por la fila que se tocó, así que la pantalla lo escribe mientras carga. */
export interface ColportorDeFicha {
  id: string;
  nombre: string;
}

/** Las cifras de un período contra las del anterior (solo «Esta semana»; la campaña no se compara). */
export interface CifrasAnteriores {
  casasVisitadas: number;
  visitas: number;
  presentaciones: number;
  ventas: number;
  /** `null` si ese período no tiene cobrado (V2). */
  porCobrarPorcentaje: number | null;
}

export interface CifrasDeFicha {
  /** Casas distintas visitadas en el período. */
  casasVisitadas: number;
  /** Todas las casas de su zona (el «212 casas en su zona»); `null` si no tiene zona o la fuente no la leyó. */
  casasEnLaZona: number | null;
  /** Visitas del período: las repetidas son `visitas - casasVisitadas`. */
  visitas: number;
  /** Visitas con la entrevista hecha (HU-VIS-005). */
  presentaciones: number;
  ventas: number;
  /** Lo vendido, en $U. */
  montoPesos: number;
  /**
   * Lo que falta cobrar de lo vendido, en $U, y su porcentaje (0-100): la misma cifra que Reportes, «% por cobrar»
   * (decisión de Cristian, 30/11, «33F · 02»). `null` mientras no haya cobros conectados (V2: la base manda `cobrado` en null).
   */
  porCobrarPesos: number | null;
  porCobrarPorcentaje: number | null;
  /** `null` si no hay período anterior con qué comparar. */
  anterior: CifrasAnteriores | null;
}

/** Una fila de la tabla de la derecha: un día («Últimas jornadas») o una semana («Por semana»). */
export interface FilaDeFicha {
  /** Primer día (`AAAA-MM-DD`): el día de la jornada o el lunes de la semana. */
  desde: string;
  /** Número de la semana (`S7`) solo en la tabla por semana. */
  semana?: number;
  /** El día de hoy o la semana en curso. */
  enCurso: boolean;
  /** El día sin jornada: la fila figura con guiones. */
  sinJornada: boolean;
  /** `null`: sin horas (jornada sin cerrar o sin jornada). */
  horas: number | null;
  casas: number;
  presentaciones: number;
  ventas: number;
  montoPesos: number;
  /** Solo la fila de hoy con la jornada abierta: «en jornada desde 08:40». */
  enJornadaDesde?: string;
}

export interface PeriodoDeLaFicha {
  cifras: CifrasDeFicha;
  filas: FilaDeFicha[];
  /**
   * Solo «Esta semana»: qué semana son las cifras (`S7`, de `desde` a `hasta`) y si es la que sigue en curso porque todavía
   * no cerró ninguna.
   */
  semana?: {
    numero: number;
    desde: string;
    hasta: string;
    enCurso: boolean;
    actual: number;
  };
}

/** La zona del colportor con su mapa: la forma, la ciudad que se dibuja y las casas de la zona. */
export interface MapaDeFicha {
  ciudad: CiudadDeCampania;
  zona: ZonaDeCiudad;
  /** Desde cuándo tiene esa zona (`AAAA-MM-DD`); `null` si no se sabe. */
  zonaDesde: string | null;
  casas: CasaDeCiudad[];
}

export interface FichaDelColportor {
  id: string;
  nombre: string;
  /** Ciudad y departamento de su zona; `null` sin zona. */
  ciudad: string | null;
  departamento: string | null;
  nombreDeLaCampania: string;
  /** El día en que se inscribió (`AAAA-MM-DD`). */
  enLaCampaniaDesde: string | null;
  /** Qué hizo hoy (el estado de Inicio: solo informa, no alerta). */
  estadoDeJornada: EstadoJornada;
  /** Hora local en que empezó la jornada de hoy (`08:40`), si la fuente la sabe. */
  jornadaDesde: string | null;
  /** Cuándo llegó su última sincronización (ISO 8601); `null` si todavía no llegó ninguna. */
  ultimoPushAt: string | null;
  /** La cuenta se dio de baja: la ficha es de solo lectura y lo dice (decisión de Cristian, 30/11, «33F · 07»). */
  cuentaDadaDeBaja: BajaDeCuenta | null;
  /**
   * Se la quitó de la campaña (`quitar_de_campania`; `inscripciones_dadas_de_baja_de_la_campania()`, 0224, backend-supabase#355): la ficha es de
   * solo lectura y dice «del 01/09 al 13/10». `alta` es el comienzo de su última etapa en la campaña y `baja` el día en que se la quitó
   * (`AAAA-MM-DD`). `null` o ausente: sigue en la campaña.
   */
  quitadoDeLaCampania?: { alta: string; baja: string } | null;
  /**
   * Solo si se la quitó de la campaña: la última zona que tuvo. `eliminada`: la zona se dio de baja después y ya no hay mapa que dibujar.
   * `null` si nunca tuvo zona.
   */
  ultimaZona?: { nombre: string; eliminada: boolean } | null;
  /** Todavía no tiene jornadas: no hay qué mostrar más que invitar a asignarle zona o a esperar. */
  sinJornadas: boolean;
  /** `null` sin zona (no hay mapa). */
  mapa: MapaDeFicha | null;
  semana: PeriodoDeLaFicha;
  campania: PeriodoDeLaFicha;
  /** Cuándo se armó (ISO 8601): «Ves la ficha como estaba hoy a las 14:20». */
  calculadaA: string;
}

export interface FuenteDatosFicha {
  /** `null` si ese colportor ya no está en la campaña. Una falla sale como excepción. */
  obtenerFicha(colportor: ColportorDeFicha): Promise<FichaDelColportor | null>;
}

/** Lo que recibe la pantalla al pedir la ficha: la ficha o por qué no se pudo traer (una server action tapa el mensaje de lo que tira). */
export type ResultadoFicha =
  | { ok: true; ficha: FichaDelColportor | null }
  | {
      ok: false;
      causa: "sin-conexion" | "error" | "rechazo";
      mensaje?: string;
    };

/** Cómo pide la pantalla la ficha: con una server action, o contra la fuente simulada en el sitio de prueba. */
export interface AccionesFicha {
  obtenerFicha(colportor: ColportorDeFicha): Promise<ResultadoFicha>;
}
