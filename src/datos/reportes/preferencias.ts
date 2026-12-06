/**
 * Cómo ve Reportes cada coordinador (vista 32 · K · 06 a 10, HU-REP-002, backend-supabase 0212): las columnas de la tabla y en
 * qué orden, y los gráficos (cifra, tipo y período). Es del coordinador, no de la campaña ni de la ciudad. Lo valida igual la
 * base (`error_de_preferencia_de_reporte()`), así que acá se repite la misma lista: una elección fuera de ella se rechaza, nunca
 * se recorta en silencio.
 *
 * Este módulo no importa nada que no sea un tipo: lo cargan el servidor y el navegador.
 */

/** Las cifras que el panel conoce: las de las columnas y las de los gráficos (la primera columna, COLPORTOR, no figura). */
export const CIFRAS_CONOCIDAS = [
  "horas",
  "visitas",
  "casas",
  "presentaciones",
  "porcentajeRechazo",
  "porcentajeNoContesta",
  "ventas",
  "bonificables",
  "monto",
  "porCobrar",
  "diasTrabajados",
  "promedio",
  "acompaniadas",
] as const;
export type ClaveDeCifra = (typeof CIFRAS_CONOCIDAS)[number];

export const TIPOS_DE_GRAFICO = ["cifra", "barras", "linea"] as const;
export type TipoDeGrafico = (typeof TIPOS_DE_GRAFICO)[number];

export const PERIODOS_DE_GRAFICO = ["ultimas_8", "ultimas_12", "toda_la_campania"] as const;
export type PeriodoDeGrafico = (typeof PERIODOS_DE_GRAFICO)[number];

/** Una guarda de tamaño, la misma de la base: nadie arma tantos gráficos. */
export const TOPE_DE_GRAFICOS = 20;

export interface GraficoElegido {
  cifra: ClaveDeCifra;
  tipo: TipoDeGrafico;
  periodo: PeriodoDeGrafico;
}

/** `columnas` y `graficos` vacíos = las columnas y los gráficos de todos (quien nunca cambió nada). */
export interface PreferenciasDeReporte {
  columnas: ClaveDeCifra[];
  graficos: GraficoElegido[];
}

export const SIN_PREFERENCIAS: PreferenciasDeReporte = { columnas: [], graficos: [] };

export function esCifraConocida(valor: unknown): valor is ClaveDeCifra {
  return typeof valor === "string" && (CIFRAS_CONOCIDAS as readonly string[]).includes(valor);
}

function esUnoDe<T extends string>(lista: readonly T[], valor: unknown): valor is T {
  return typeof valor === "string" && (lista as readonly string[]).includes(valor);
}

/**
 * `null` si la elección es válida, o el código del primer problema, como la base: `PR001` (columnas), `PR002` (gráficos) o `PR003`
 * (más gráficos que el tope).
 */
export function errorDePreferencias(columnas: unknown, graficos: unknown): "PR001" | "PR002" | "PR003" | null {
  if (!Array.isArray(columnas) || columnas.length > CIFRAS_CONOCIDAS.length) return "PR001";
  const vistas = new Set<unknown>();
  for (const columna of columnas) {
    if (!esCifraConocida(columna) || vistas.has(columna)) return "PR001";
    vistas.add(columna);
  }
  if (!Array.isArray(graficos)) return "PR002";
  if (graficos.length > TOPE_DE_GRAFICOS) return "PR003";
  for (const grafico of graficos) {
    if (typeof grafico !== "object" || grafico === null || Array.isArray(grafico)) return "PR002";
    const claves = Object.keys(grafico).sort((a, b) => a.localeCompare(b));
    if (claves.join(",") !== "cifra,periodo,tipo") return "PR002";
    const { cifra, tipo, periodo } = grafico as Record<string, unknown>;
    if (!esCifraConocida(cifra) || !esUnoDe(TIPOS_DE_GRAFICO, tipo) || !esUnoDe(PERIODOS_DE_GRAFICO, periodo)) return "PR002";
  }
  return null;
}

/** Lo mismo que `errorDePreferencias`, para quien ya tiene la elección armada. */
export function sonValidas(preferencias: PreferenciasDeReporte): boolean {
  return errorDePreferencias(preferencias.columnas, preferencias.graficos) === null;
}

export function mismasPreferencias(a: PreferenciasDeReporte, b: PreferenciasDeReporte): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}
