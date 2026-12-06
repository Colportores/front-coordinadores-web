import {
  mismasPreferencias,
  SIN_PREFERENCIAS,
  TOPE_DE_GRAFICOS,
  type ClaveDeCifra,
  type GraficoElegido,
  type PreferenciasDeReporte,
} from "@/datos/reportes/preferencias";

import { GRAFICOS_DE_TODOS } from "./armado";
import { cifrasVisibles } from "./metricas";

/**
 * Las cuentas de «cómo veo Reportes» (vista 32 · K · 06 a 10): qué columnas y qué gráficos se eligen al editar. Puras y sin
 * estado: lo guardado es la lista entera (`[]` = lo de todos), así que cada cambio devuelve la lista nueva.
 */

/** ¿Es una vista armada por la persona (y no la de todos)? Con ella aparece «Vista tuya · Restablecer». */
export function esVistaPropia(preferencias: PreferenciasDeReporte): boolean {
  return !mismasPreferencias(preferencias, SIN_PREFERENCIAS);
}

/** Los gráficos con que se edita: los elegidos o, si nunca se cambió nada, los de todos (que al primer cambio pasan a ser suyos). */
export function graficosParaEditar(preferencias: PreferenciasDeReporte): GraficoElegido[] {
  return preferencias.graficos.length > 0 ? [...preferencias.graficos] : GRAFICOS_DE_TODOS.map((g) => ({ ...g }));
}

export function cambiarGrafico(preferencias: PreferenciasDeReporte, indice: number, cambio: Partial<GraficoElegido>): PreferenciasDeReporte {
  const graficos = graficosParaEditar(preferencias);
  if (!graficos[indice]) return preferencias;
  graficos[indice] = { ...graficos[indice], ...cambio };
  return { ...preferencias, graficos };
}

/** Cuántos gráficos se ven: el % por cobrar (V2) está en la lista pero no se dibuja mientras está apagado. */
function visibles(graficos: readonly GraficoElegido[], porCobrar: boolean): number {
  return graficos.filter((g) => porCobrar || g.cifra !== "porCobrar").length;
}

/**
 * Quita un gráfico. El último que se ve no se quita: la base toma `[]` como «los gráficos de todos», y con el % por cobrar oculto
 * la lista no puede quedar sin ninguno que se vea. Devuelve la misma elección si no se puede.
 */
export function quitarGrafico(preferencias: PreferenciasDeReporte, indice: number, porCobrar: boolean): PreferenciasDeReporte {
  const graficos = graficosParaEditar(preferencias);
  const quitado = graficos[indice];
  if (!quitado || !sePuedeQuitar(preferencias, porCobrar)) return preferencias;
  return { ...preferencias, graficos: graficos.filter((_, i) => i !== indice) };
}

/** ¿Se puede quitar un gráfico? No si es el único que se ve (los ocultos no cuentan). */
export function sePuedeQuitar(preferencias: PreferenciasDeReporte, porCobrar: boolean): boolean {
  return visibles(graficosParaEditar(preferencias), porCobrar) > 1;
}

export function sePuedeSumar(preferencias: PreferenciasDeReporte): boolean {
  return graficosParaEditar(preferencias).length < TOPE_DE_GRAFICOS;
}

/** Suma un gráfico de barras con la primera cifra que todavía no tiene gráfico (o las horas, si ya están todas). Devuelve dónde quedó. */
export function sumarGrafico(preferencias: PreferenciasDeReporte, porCobrar: boolean): { preferencias: PreferenciasDeReporte; indice: number } | null {
  if (!sePuedeSumar(preferencias)) return null;
  const graficos = graficosParaEditar(preferencias);
  const usadas = new Set(graficos.map((g) => g.cifra));
  const cifra = cifrasVisibles(porCobrar).find((c) => !usadas.has(c.clave))?.clave ?? "horas";
  return {
    preferencias: { ...preferencias, graficos: [...graficos, { cifra, tipo: "barras", periodo: "toda_la_campania" }] },
    indice: graficos.length,
  };
}

/**
 * Lo que el editor de columnas muestra: todas las columnas que se pueden ver, las elegidas primero y en su orden y las demás después, en
 * el de todos. Sin elección (`[]`), todas marcadas en el orden de todos.
 */
export function columnasParaEditar(columnas: readonly ClaveDeCifra[], porCobrar: boolean): { orden: ClaveDeCifra[]; marcadas: ClaveDeCifra[] } {
  const posibles = cifrasVisibles(porCobrar).map((c) => c.clave);
  const elegidas = columnas.filter((c) => posibles.includes(c));
  if (elegidas.length === 0) return { orden: posibles, marcadas: posibles };
  return { orden: [...elegidas, ...posibles.filter((c) => !elegidas.includes(c))], marcadas: elegidas };
}

/** Lo que se guarda de lo que el editor dejó: las marcadas, en el orden de la lista. Nunca queda vacío (`[]` sería «las de todos»). */
export function columnasDeLoEditado(orden: readonly ClaveDeCifra[], marcadas: readonly ClaveDeCifra[]): ClaveDeCifra[] {
  return orden.filter((c) => marcadas.includes(c));
}

/** Sube (-1) o baja (+1) una columna un lugar. La primera no sube ni la última baja. */
export function moverColumna(orden: readonly ClaveDeCifra[], clave: ClaveDeCifra, sentido: -1 | 1): ClaveDeCifra[] {
  const desde = orden.indexOf(clave);
  const hasta = desde + sentido;
  if (desde < 0 || hasta < 0 || hasta >= orden.length) return [...orden];
  const nuevo = [...orden];
  [nuevo[desde], nuevo[hasta]] = [nuevo[hasta], nuevo[desde]];
  return nuevo;
}

/**
 * Lo que de verdad se guarda: si lo elegido es lo mismo que ven todos (las columnas en su orden, o los gráficos de todos) se guarda
 * `[]`, así no queda una «vista tuya» que es igual a la de todos y cualquier cambio futuro de lo de todos le llega.
 */
export function normalizar(preferencias: PreferenciasDeReporte, porCobrar: boolean): PreferenciasDeReporte {
  const deTodos = cifrasVisibles(porCobrar).map((c) => c.clave);
  const columnasIguales = preferencias.columnas.length === deTodos.length && preferencias.columnas.every((c, i) => c === deTodos[i]);
  const graficosIguales = JSON.stringify(preferencias.graficos) === JSON.stringify(GRAFICOS_DE_TODOS);
  return { columnas: columnasIguales ? [] : preferencias.columnas, graficos: graficosIguales ? [] : preferencias.graficos };
}
