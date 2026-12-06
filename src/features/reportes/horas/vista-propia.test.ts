import { describe, expect, it } from "vitest";

import { SIN_PREFERENCIAS, TOPE_DE_GRAFICOS, type PreferenciasDeReporte } from "@/datos/reportes/preferencias";

import {
  cambiarGrafico,
  columnasDeLoEditado,
  columnasParaEditar,
  esVistaPropia,
  graficosParaEditar,
  moverColumna,
  normalizar,
  quitarGrafico,
  sePuedeSumar,
  sumarGrafico,
} from "./vista-propia";

describe("vista propia · gráficos", () => {
  it("sin elección se edita sobre los de todos: el primer cambio los vuelve suyos", () => {
    const r = cambiarGrafico(SIN_PREFERENCIAS, 1, { cifra: "porcentajeRechazo", tipo: "linea" });
    expect(r.graficos).toHaveLength(4);
    expect(r.graficos?.[1]).toEqual({ cifra: "porcentajeRechazo", tipo: "linea", periodo: "toda_la_campania" });
    expect(r.graficos?.[0].cifra).toBe("horas");
  });

  it("quitar saca ese gráfico y deja a los demás", () => {
    const sin = quitarGrafico(SIN_PREFERENCIAS, 0, true);
    expect(sin.graficos?.map((g) => g.cifra)).toEqual(["presentaciones", "ventas", "porCobrar"]);
  });

  it("también se quita el último: queda «ninguno» ([]), que no es «sin elegir» (null), y se puede volver a sumar", () => {
    const uno: PreferenciasDeReporte = { columnas: [], graficos: [{ cifra: "ventas", tipo: "barras", periodo: "ultimas_8" }], mostrarPromedio: false };
    const ninguno = quitarGrafico(uno, 0, false);
    expect(ninguno.graficos).toEqual([]);
    expect(esVistaPropia(normalizar(ninguno, false))).toBe(true);
    expect(graficosParaEditar(ninguno)).toEqual([]);
    expect(sePuedeSumar(ninguno)).toBe(true);
    expect(sumarGrafico(ninguno, false)?.preferencias.graficos).toHaveLength(1);
  });

  it("de los de todos se llega a «ninguno» quitando uno por uno, y quitar un lugar que no existe no cambia nada", () => {
    let p = SIN_PREFERENCIAS;
    for (let i = 0; i < 4; i += 1) p = quitarGrafico(p, 0, true);
    expect(p.graficos).toEqual([]);
    expect(quitarGrafico(p, 0, true)).toBe(p);
  });

  it("con el % por cobrar oculto (V2) lo único que queda sin verse no cuenta: al quitar el último visible se guarda [] y no [porCobrar]", () => {
    let p = SIN_PREFERENCIAS;
    p = quitarGrafico(p, 0, false);
    p = quitarGrafico(p, 0, false);
    expect(p.graficos?.map((g) => g.cifra)).toEqual(["ventas", "porCobrar"]);
    p = quitarGrafico(p, 0, false);
    expect(p.graficos).toEqual([]);
    // Con el % por cobrar a la vista, el de ventas se quita y queda ese.
    const conPorCobrar = quitarGrafico({ ...SIN_PREFERENCIAS, graficos: [{ cifra: "ventas", tipo: "barras", periodo: "ultimas_8" }, { cifra: "porCobrar", tipo: "barras", periodo: "ultimas_8" }] }, 0, true);
    expect(conPorCobrar.graficos?.map((g) => g.cifra)).toEqual(["porCobrar"]);
  });

  it("sumar agrega un gráfico de barras con la primera cifra que todavía no tiene, y dice dónde quedó", () => {
    const r = sumarGrafico(SIN_PREFERENCIAS, false)!;
    expect(r.indice).toBe(4);
    expect(r.preferencias.graficos?.[4]).toEqual({ cifra: "visitas", tipo: "barras", periodo: "toda_la_campania" });
  });

  it("hay un tope de gráficos: al llegar, no se suma otro", () => {
    const lleno = { columnas: [], graficos: Array.from({ length: TOPE_DE_GRAFICOS }, () => ({ cifra: "horas" as const, tipo: "barras" as const, periodo: "ultimas_8" as const })), mostrarPromedio: false };
    expect(sePuedeSumar(lleno)).toBe(false);
    expect(sumarGrafico(lleno, false)).toBeNull();
    expect(graficosParaEditar(lleno)).toHaveLength(TOPE_DE_GRAFICOS);
  });
});

describe("vista propia · columnas", () => {
  it("sin elección están todas marcadas en el orden de todos (sin el % por cobrar mientras es V2)", () => {
    const { orden, marcadas } = columnasParaEditar([], false);
    expect(orden).toHaveLength(9);
    expect(marcadas).toEqual(orden);
    expect(columnasParaEditar([], true).orden).toHaveLength(10);
  });

  it("con elección, las elegidas van primero y en su orden y las demás después", () => {
    const { orden, marcadas } = columnasParaEditar(["porCobrar", "visitas"], true);
    expect(orden.slice(0, 2)).toEqual(["porCobrar", "visitas"]);
    expect(marcadas).toEqual(["porCobrar", "visitas"]);
    expect(orden).toHaveLength(10);
  });

  it("mover sube o baja un lugar, y la primera no sube ni la última baja", () => {
    expect(moverColumna(["horas", "visitas", "casas"], "casas", -1)).toEqual(["horas", "casas", "visitas"]);
    expect(moverColumna(["horas", "visitas", "casas"], "horas", -1)).toEqual(["horas", "visitas", "casas"]);
    expect(moverColumna(["horas", "visitas", "casas"], "casas", 1)).toEqual(["horas", "visitas", "casas"]);
  });

  it("lo que se guarda son las marcadas, en el orden de la lista", () => {
    expect(columnasDeLoEditado(["casas", "horas", "visitas"], ["visitas", "casas"])).toEqual(["casas", "visitas"]);
  });
});

describe("vista propia · normalizar", () => {
  it("lo que es igual a lo de todos se guarda como [] y null (sin una «vista tuya» que es la de todos)", () => {
    const todas = columnasParaEditar([], false).orden;
    expect(normalizar({ columnas: todas, graficos: graficosParaEditar(SIN_PREFERENCIAS), mostrarPromedio: false }, false)).toEqual(SIN_PREFERENCIAS);
    expect(esVistaPropia(normalizar({ columnas: todas, graficos: null, mostrarPromedio: false }, false))).toBe(false);
  });

  it("una elección distinta se guarda tal cual, y «ninguno» ([]) no se vuelve «sin elegir»", () => {
    const propia = { columnas: ["visitas" as const, "horas" as const], graficos: [], mostrarPromedio: false };
    expect(normalizar(propia, false)).toEqual(propia);
    expect(esVistaPropia(propia)).toBe(true);
    expect(normalizar({ columnas: [], graficos: [], mostrarPromedio: false }, false).graficos).toEqual([]);
  });

  it("el promedio del grupo viaja con la elección: encendido es una vista tuya y Restablecer lo apaga", () => {
    const conPromedio = normalizar({ ...SIN_PREFERENCIAS, mostrarPromedio: true }, false);
    expect(conPromedio).toEqual({ columnas: [], graficos: null, mostrarPromedio: true });
    expect(esVistaPropia(conPromedio)).toBe(true);
    expect(esVistaPropia(SIN_PREFERENCIAS)).toBe(false);
  });
});
