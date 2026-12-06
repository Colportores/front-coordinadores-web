import type {
  CifrasDeFicha,
  FichaDelColportor,
  FilaDeFicha,
  PeriodoDeFicha,
  PeriodoDeLaFicha,
} from "@/datos/equipo/ficha/contrato";
import type { EstadoJornada } from "@/datos/inicio/contrato";
import { diaConSemana, diaYMes } from "@/lib/dias";
import { conPuntosDeMiles } from "@/lib/texto";

/** «$U 21.400»: la ficha redondea a pesos enteros, como Reportes. */
export function pesosTexto(pesos: number): string {
  return `$U ${conPuntosDeMiles(String(Math.round(pesos)))}`;
}

/** «3,5 h». */
export function horasDeFicha(horas: number): string {
  return `${horas.toFixed(1).replace(".", ",")} h`;
}

export function primerNombre(nombre: string): string {
  return nombre.trim().split(/\s+/)[0] ?? nombre;
}

/**
 * Cómo cambió una cifra contra la del período anterior: flecha y número, sin verde ni rojo (como Reportes). Sin período anterior,
 * o con un anterior en cero del que no se puede sacar un porcentaje, no se escribe nada.
 */
export function cambioEnPorcentaje(
  valor: number,
  anterior: number | null | undefined,
): string {
  if (anterior === null || anterior === undefined) return "";
  if (anterior === 0) return valor === 0 ? "= 0%" : "";
  const cambio = Math.round(((valor - anterior) / anterior) * 100);
  if (cambio === 0) return "= 0%";
  return `${cambio > 0 ? "▲" : "▼"} ${Math.abs(cambio)}%`;
}

/** «▼ 4 pts»: el «% por cobrar» se compara en puntos. */
export function cambioEnPuntos(
  valor: number | null,
  anterior: number | null | undefined,
): string {
  if (valor === null || anterior === null || anterior === undefined) return "";
  const cambio = valor - anterior;
  if (cambio === 0) return "= 0 pts";
  return `${cambio > 0 ? "▲" : "▼"} ${Math.abs(cambio)} ${Math.abs(cambio) === 1 ? "pt" : "pts"}`;
}

export interface Kpi {
  clave: string;
  rotulo: string;
  valor: string;
  cambio: string;
  nota: string;
}

/** Las cinco cifras de arriba de la ficha (vista 33 · F · 01 y 02). */
export function kpisDe(
  periodo: PeriodoDeFicha,
  p: PeriodoDeLaFicha,
  desde: string | null,
): Kpi[] {
  const c: CifrasDeFicha = p.cifras;
  const ant = c.anterior;
  const semanaAnterior = p.semana ? `S${p.semana.numero - 1}` : "la anterior";
  const contra = (resto: string) =>
    ant ? `contra ${semanaAnterior} · ${resto}` : resto;
  const repetidas = Math.max(c.visitas - c.casasVisitadas, 0);
  const enLaZona =
    c.casasEnLaZona === null ? null : `${c.casasEnLaZona} casas en su zona`;
  const esSemana = periodo === "semana";

  const porCobrar =
    c.porCobrarPorcentaje === null
      ? {
          valor: "—",
          cambio: "",
          nota: "Se muestra cuando se conecten los cobros",
        }
      : {
          valor: `${c.porCobrarPorcentaje}%`,
          cambio: esSemana
            ? cambioEnPuntos(c.porCobrarPorcentaje, ant?.porCobrarPorcentaje)
            : "",
          nota:
            c.porCobrarPesos === null
              ? ""
              : `${pesosTexto(c.porCobrarPesos)} de ${pesosTexto(c.montoPesos)}`,
        };

  return [
    {
      clave: "casas",
      rotulo: "CASAS VISITADAS",
      valor: String(c.casasVisitadas),
      cambio: esSemana
        ? cambioEnPorcentaje(c.casasVisitadas, ant?.casasVisitadas)
        : "",
      nota: esSemana
        ? contra(enLaZona ?? "casas distintas")
        : c.casasEnLaZona === null
          ? "casas distintas"
          // «188 casas visitadas · 212 en su zona», no «188 de 212»: N cuenta todas las casas que visitó, también las de fuera de su zona actual.
          : `casas visitadas · ${c.casasEnLaZona} en su zona`,
    },
    {
      clave: "visitas",
      rotulo: "VISITAS",
      valor: String(c.visitas),
      cambio: esSemana ? cambioEnPorcentaje(c.visitas, ant?.visitas) : "",
      nota: esSemana
        ? contra(`${repetidas} repetidas`)
        : desde
          ? `desde el ${diaYMes(desde)}`
          : "desde el inicio",
    },
    {
      clave: "presentaciones",
      rotulo: "PRESENTACIONES",
      valor: String(c.presentaciones),
      cambio: esSemana
        ? cambioEnPorcentaje(c.presentaciones, ant?.presentaciones)
        : "",
      nota: esSemana ? contra("entrevistas hechas") : "entrevistas hechas",
    },
    {
      clave: "ventas",
      rotulo: "VENTAS",
      valor: String(c.ventas),
      cambio: esSemana ? cambioEnPorcentaje(c.ventas, ant?.ventas) : "",
      nota: esSemana
        ? contra(pesosTexto(c.montoPesos))
        : pesosTexto(c.montoPesos),
    },
    { clave: "por-cobrar", rotulo: "% POR COBRAR", ...porCobrar },
  ];
}

/** «S8 en curso: las cifras son de la última semana completa, S7 (12/10 a 17/10)». */
export function notaDelPeriodo(
  periodo: PeriodoDeFicha,
  p: PeriodoDeLaFicha,
  campania: string,
  desde: string | null,
  hasta: string | null,
  /** Se la quitó de la campaña: «Esta semana» es lo último que hizo, no una semana en curso. */
  quitado = false,
): string {
  if (periodo === "campania") {
    return `${campania} · ${desde ? `del ${diaYMes(desde)}` : "desde el inicio"} ${hasta ? `al ${diaYMes(hasta)}` : "a hoy"}`;
  }
  const s = p.semana;
  if (!s) return "";
  if (quitado) {
    const ultimoDia = hasta !== null && hasta < s.hasta ? hasta : s.hasta;
    return `Su última semana en la campaña: S${s.numero} (${diaYMes(s.desde)} a ${diaYMes(ultimoDia)})`;
  }
  if (s.enCurso)
    return `S${s.numero} en curso: todavía no cerró ninguna semana, las cifras son parciales (${diaYMes(s.desde)} a ${diaYMes(s.hasta)})`;
  return `S${s.actual} en curso: las cifras son de la última semana completa, S${s.numero} (${diaYMes(s.desde)} a ${diaYMes(s.hasta)})`;
}

export const CABECERAS_DE_DIAS = [
  "DÍA",
  "HORAS",
  "CASAS",
  "PRESENT.",
  "VENTAS",
  "MONTO",
] as const;
export const CABECERAS_DE_SEMANAS = [
  "SEMANA",
  "HORAS",
  "CASAS",
  "PRESENT.",
  "VENTAS",
  "MONTO",
] as const;

export interface FilaDeTabla {
  clave: string;
  nombre: string;
  nota: string;
  celdas: string[];
  enCurso: boolean;
}

const GUION = "—";

/** Cada fila con su texto: «mar 20/10 · hoy», «S8 · 19/10» y «—» en lo que no hubo (un día sin jornada no es un día de cero). */
export function filasDeTabla(
  filas: readonly FilaDeFicha[],
  periodo: PeriodoDeFicha,
  diaDeBaja: string | null,
): FilaDeTabla[] {
  return filas.map((f) => {
    const esSemana = periodo === "campania";
    const nombre = esSemana
      ? `S${f.semana ?? "?"} · ${diaYMes(f.desde)}`
      : `${diaConSemana(f.desde)}${f.enCurso ? " · hoy" : ""}`;
    const hastaElDia =
      diaDeBaja !== null &&
      (esSemana
        ? f.desde <= diaDeBaja && diaDeBaja <= sumar6(f.desde)
        : f.desde === diaDeBaja);
    const nota =
      f.sinJornada && !esSemana
        ? "sin jornada"
        : hastaElDia
          ? `hasta el ${diaYMes(diaDeBaja)}`
          : f.enJornadaDesde
            ? `en jornada desde ${f.enJornadaDesde}`
            : f.enCurso && esSemana
              ? "en curso"
              : "";
    const vacia = f.sinJornada;
    return {
      clave: f.desde,
      nombre,
      nota,
      enCurso: f.enCurso,
      celdas: [
        vacia || f.horas === null ? GUION : horasDeFicha(f.horas),
        vacia ? GUION : String(f.casas),
        vacia ? GUION : String(f.presentaciones),
        vacia ? GUION : String(f.ventas),
        vacia ? GUION : pesosTexto(f.montoPesos),
      ],
    };
  });
}

function sumar6(dia: string): string {
  const [a, m, d] = dia.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d + 6)).toISOString().slice(0, 10);
}

export type TonoDeChip = "jor" | "fin" | "sin" | "baja" | "sync";
export interface ChipDeFicha {
  texto: string;
  tono: TonoDeChip;
}

/** Los chips del título: lo que hizo hoy (solo informa, no alerta) y la última sincronización; con la cuenta dada de baja, solo eso. */
export function chipsDe(
  ficha: FichaDelColportor,
  ahoraTexto: (iso: string) => string,
): ChipDeFicha[] {
  const baja = ficha.cuentaDadaDeBaja;
  // A quien se quitó de la campaña (33F·07, «Dado de baja el 13/10») le gana la fecha en que se la quitó.
  if (ficha.quitadoDeLaCampania)
    return [
      {
        texto: `Dado de baja el ${diaYMes(ficha.quitadoDeLaCampania.baja)}`,
        tono: "baja",
      },
    ];
  if (baja)
    return [{ texto: `Dado de baja el ${diaYMes(baja.en)}`, tono: "baja" }];
  const estado: Record<EstadoJornada, ChipDeFicha> = {
    "en-jornada": {
      texto: ficha.jornadaDesde
        ? `En jornada · desde ${ficha.jornadaDesde}`
        : "En jornada",
      tono: "jor",
    },
    "sin-cerrar": { texto: "Sin cerrar", tono: "sin" },
    finalizada: { texto: "Finalizada", tono: "fin" },
    "sin-iniciar": { texto: "Sin iniciar", tono: "sin" },
  };
  return [
    estado[ficha.estadoDeJornada],
    {
      texto:
        ficha.ultimoPushAt === null
          ? "Sin sincronizar todavía"
          : `Sincronizó ${ahoraTexto(ficha.ultimoPushAt)}`,
      tono: "sync",
    },
  ];
}

/** El día en que termina lo que se ve de la ficha: cuando se la quitó de la campaña o se dio de baja su cuenta; `null` si sigue activa. */
export function finDeLaFicha(ficha: FichaDelColportor): string | null {
  return ficha.quitadoDeLaCampania?.baja ?? ficha.cuentaDadaDeBaja?.en ?? null;
}

/** «Rivera · Departamento Rivera · Primavera 2026 · en la campaña desde el 01/09» (con la cuenta dada de baja, «del 01/09 al 13/10»). */
export function subtituloDe(ficha: FichaDelColportor): string {
  const fin = finDeLaFicha(ficha);
  const desde = ficha.enLaCampaniaDesde;
  const cuando = desde
    ? fin
      ? `del ${diaYMes(desde)} al ${diaYMes(fin)}`
      : `en la campaña desde el ${diaYMes(desde)}`
    : null;
  return [
    ficha.ciudad,
    ficha.departamento ? `Departamento ${ficha.departamento}` : null,
    ficha.nombreDeLaCampania,
    cuando,
  ]
    .filter((p): p is string => Boolean(p))
    .join(" · ");
}
