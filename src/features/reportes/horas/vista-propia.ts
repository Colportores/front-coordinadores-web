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
 * estado: lo guardado es la elección entera (columnas `[]` y gráficos `null` = lo de todos; gráficos `[]` = ninguno), así que cada
 * cambio devuelve la elección nueva.
 */

/** ¿Es una vista armada por la persona (y no la de todos)? Con ella aparece «Vista tuya · Restablecer». */
export function esVistaPropia(preferencias: PreferenciasDeReporte): boolean {
  return !mismasPreferencias(preferencias, SIN_PREFERENCIAS);
}

/**
 * Los gráficos con que se edita: los elegidos (ninguno, si dejó la pantalla sin gráficos) o, si nunca se eligió (`null`), los de
 * todos (que al primer cambio pasan a ser suyos).
 */
export function graficosParaEditar(preferencias: PreferenciasDeReporte): GraficoElegido[] {
  return preferencias.graficos === null ? GRAFICOS_DE_TODOS.map((g) => ({ ...g })) : [...preferencias.graficos];
}

export function cambiarGrafico(preferencias: PreferenciasDeReporte, indice: number, cambio: Partial<GraficoElegido>): PreferenciasDeReporte {
  const graficos = graficosParaEditar(preferencias);
  if (!graficos[indice]) return preferencias;
  graficos[indice] = { ...graficos[indice], ...cambio };
  return { ...preferencias, graficos };
}

/**
 * Quita un gráfico, también el último (vista 32 · K · 07 y 08): queda «+ Sumar un gráfico» y se guarda «ninguno» (`[]`). El % por
 * cobrar (V2) está en la lista pero no se dibuja mientras está apagado: si lo único que queda es eso, la persona dejó la pantalla sin
 * gráficos y se guarda `[]`, no una lista con un gráfico que no ve. Devuelve la misma elección si ese lugar no existe.
 */
export function quitarGrafico(preferencias: PreferenciasDeReporte, indice: number, porCobrar: boolean): PreferenciasDeReporte {
  const graficos = graficosParaEditar(preferencias);
  if (!graficos[indice]) return preferencias;
  const quedan = graficos.filter((_, i) => i !== indice);
  return { ...preferencias, graficos: quedan.some((g) => porCobrar || g.cifra !== "porCobrar") ? quedan : [] };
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
 * `[]` (las columnas) o `null` (los gráficos: «sin elegir», no «ninguno»), así no queda una «vista tuya» que es igual a la de todos y
 * cualquier cambio futuro de lo de todos le llega. El promedio se guarda como está.
 */
export function normalizar(preferencias: PreferenciasDeReporte, porCobrar: boolean): PreferenciasDeReporte {
  const deTodos = cifrasVisibles(porCobrar).map((c) => c.clave);
  const columnasIguales = preferencias.columnas.length === deTodos.length && preferencias.columnas.every((c, i) => c === deTodos[i]);
  const graficosIguales = JSON.stringify(preferencias.graficos) === JSON.stringify(GRAFICOS_DE_TODOS);
  return {
    columnas: columnasIguales ? [] : preferencias.columnas,
    graficos: graficosIguales ? null : preferencias.graficos,
    mostrarPromedio: preferencias.mostrarPromedio,
  };
}
