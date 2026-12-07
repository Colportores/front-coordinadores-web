import { describe, expect, it } from "vitest";

import type { DatosHoras, EmbudoDelPeriodo } from "@/datos/reportes/contrato";

import { AMBITO_TODAS } from "./ambito";
import { armarReporte, armarReporteDeRango, GRAFICOS_DE_TODOS, type ReporteArmado } from "./armado";
import { colportor, datosDePruebaConEmbudo, embudo, horasConstantes } from "./datos-de-prueba";
import { COLUMNAS_DE_TODOS } from "./metricas";
import type { FilaDeTabla } from "./TablaDeReporte";

/**
 * Las cifras nuevas de la vista 32 (K · 01, 02, 05, HU-REP-002): visitas, casas, % de rechazo, % de «no contesta» y bonificables. Los
 * datos son chicos y a mano: cada cifra se calcula de cabeza.
 *
 *   Ana  S1: 60 visitas, 40 casas (10 rechazos, 8 no contesta), 5 bonificables · S2: 66, 50 (20, 10), 6 · S3 (en curso): 20, 15 (3, 3), 2.
 *   Beto S1: 30 visitas, 20 casas (2, 4), 2 bonificables · S2 y S3: trabajó y no hubo visitas (ceros).
 */
const emb = embudo;
const datos = datosDePruebaConEmbudo();

const fila = (r: ReporteArmado, nombre: string): Extract<FilaDeTabla, { tipo: "fila" }> =>
  r.tabla.filas.find((f): f is Extract<FilaDeTabla, { tipo: "fila" }> => f.tipo === "fila" && f.nombre === nombre)!;
const celda = (r: ReporteArmado, nombre: string, clave: string) => fila(r, nombre).celdas.find((c) => c.clave === clave)!;
const tarjeta = (r: ReporteArmado, etiqueta: string) => r.tarjetas.find((t) => t.etiqueta === etiqueta)!;

describe("las columnas de todos (K · 01)", () => {
  const r = armarReporte(datos, AMBITO_TODAS, "semana");

  it("van en el orden del embudo: visitas → casas → presentaciones → ventas, con las diez que el diseño dibuja (nueve sin el % por cobrar)", () => {
    expect(r.tabla.columnas.map((c) => c.encabezado)).toEqual([
      "HORAS",
      "VISITAS",
      "CASAS",
      "PRESENTACIONES",
      "% RECHAZO",
      "% NO CONTESTA",
      "VENTAS",
      "BONIFICABLES",
      "MONTO",
    ]);
    expect(COLUMNAS_DE_TODOS).toHaveLength(10);
  });

  it("la semana completa de cada colportor trae sus cifras, y los porcentajes se calculan sobre las casas visitadas", () => {
    expect(["visitas", "casas", "porcentajeRechazo", "porcentajeNoContesta", "bonificables"].map((c) => celda(r, "Ana Silva", c).valor)).toEqual(["66", "50", "40%", "20%", "6"]);
  });

  it("cada cifra lleva su tendencia contra la semana anterior; los porcentajes, en puntos", () => {
    const t = (c: string) => celda(r, "Ana Silva", c).tendencia;
    expect(t("visitas")?.texto).toBe("▲ 10%");
    expect(t("casas")?.texto).toBe("▲ 25%");
    expect(t("porcentajeRechazo")).toMatchObject({ texto: "▲ 15 pts", textoAccesible: "hay 15 puntos más de rechazo" });
    expect(t("porcentajeNoContesta")).toMatchObject({ texto: "= 0 pts" });
    expect(t("bonificables")?.texto).toBe("▲ 20%");
  });

  it("sin casas no hay porcentaje: «—», nunca 0 %; las cantidades de un colportor que trabajó y no visitó sí son 0", () => {
    expect(celda(r, "Beto Techera", "visitas").valor).toBe("0");
    expect(celda(r, "Beto Techera", "casas").valor).toBe("0");
    expect(celda(r, "Beto Techera", "porcentajeRechazo")).toMatchObject({ valor: "—", sinDatos: true, crudo: null });
    expect(celda(r, "Beto Techera", "porcentajeNoContesta")).toMatchObject({ valor: "—", sinDatos: true });
    // La semana siguiente no compara contra una sin visitas: ni porcentaje de 0 ni «▲ ∞».
    expect(celda(r, "Beto Techera", "casas").tendencia?.texto).toBe("▼ 100%");
  });

  it("un porcentaje no se promedia: el del grupo sale de las casas de los dos (20 de 50 = 40 %; la semana anterior 12 de 60 = 20 %)", () => {
    const rechazo = tarjeta(armarReporte(datos, AMBITO_TODAS, "semana", { graficos: [{ cifra: "porcentajeRechazo", tipo: "barras", periodo: "toda_la_campania" }] }), "% RECHAZO");
    expect(rechazo.valor).toBe("40%");
    expect(rechazo.tendencia?.texto).toBe("▲ 20 pts");
    expect(tarjeta(r, "VISITAS")).toBeUndefined(); // las tarjetas son los gráficos elegidos: horas, presentaciones y ventas
  });

  it("las casas y los porcentajes no tienen total de la campaña (no se arman sumando días)", () => {
    const delRechazo = armarReporte(datos, AMBITO_TODAS, "semana", { graficos: [{ cifra: "porcentajeRechazo", tipo: "barras", periodo: "toda_la_campania" }] });
    expect(delRechazo.tarjetas[0].campania).toBe("");
    const deVisitas = armarReporte(datos, AMBITO_TODAS, "semana", { graficos: [{ cifra: "visitas", tipo: "barras", periodo: "toda_la_campania" }] });
    expect(deVisitas.tarjetas[0].campania).toMatch(/^Campaña: /);
  });
});

describe("las cifras que no se arman sumando días", () => {
  it("las visitas y los bonificables sí se suman entre días: lo que no llegó por día queda sin datos, no en 0", () => {
    const r = armarReporte(datos, AMBITO_TODAS, "dia", { columnas: ["visitas", "casas", "bonificables"] });
    // El último día completo es el martes 20/10 (hoy está en curso).
    expect(celda(r, "Ana Silva", "visitas").valor).toBe("10");
    expect(celda(r, "Ana Silva", "casas").valor).toBe("8");
    expect(celda(r, "Ana Silva", "bonificables").valor).toBe("1");
    // Beto no trae embudo por día: es «—», no un 0 inventado.
    expect(celda(r, "Beto Techera", "visitas")).toMatchObject({ valor: "—", sinDatos: true });
  });

  it("un mes en curso se compara con el mismo tramo del anterior: ahí las casas y los porcentajes no se saben y no llevan tendencia", () => {
    const septiembre = (e: EmbudoDelPeriodo) => ({ "2026-09-01": e });
    const dosMeses: DatosHoras = {
      inicioCampania: "2026-09-01",
      finCampania: null,
      hoy: "2026-10-21",
      ciudades: [
        {
          id: "rivera",
          nombre: "Rivera",
          departamento: "Rivera",
          colportores: [
            {
              ...colportor("ana", "Ana Silva", horasConstantes("2026-09-01", "2026-10-21", 6)),
              embudoPorMes: { ...septiembre(emb(200, 100, 20, 10, 10)), "2026-10-01": emb(120, 60, 24, 6, 7) },
            },
          ],
        },
      ],
    };
    const r = armarReporte(dosMeses, AMBITO_TODAS, "mes", { columnas: ["casas", "porcentajeRechazo"] });
    expect(celda(r, "Ana Silva", "casas")).toMatchObject({ valor: "60", tendencia: null });
    expect(celda(r, "Ana Silva", "porcentajeRechazo")).toMatchObject({ valor: "40%", tendencia: null });
  });

  it("un mes terminado se compara con el mes anterior entero, y ahí los porcentajes sí llevan tendencia en puntos", () => {
    const completo: DatosHoras = {
      inicioCampania: "2026-08-03",
      finCampania: null,
      hoy: "2026-10-21",
      ciudades: [
        {
          id: "rivera",
          nombre: "Rivera",
          departamento: "Rivera",
          colportores: [
            {
              ...colportor("ana", "Ana Silva", horasConstantes("2026-08-03", "2026-10-21", 6)),
              embudoPorMes: { "2026-08-01": emb(1, 10, 1, 0, 0), "2026-09-01": emb(1, 10, 3, 0, 0), "2026-10-01": emb(1, 10, 6, 0, 0) },
            },
          ],
        },
      ],
    };
    // Octubre está en curso: la comparación es con septiembre a la misma fecha (tramo): sin tendencia. Septiembre, por la ficha, sí.
    const ficha = armarReporte(completo, { tipo: "colportor", colportorId: "ana" }, "mes", { columnas: ["porcentajeRechazo"] });
    const celdas = ficha.tabla.filas.map((f) => (f.tipo === "fila" ? [f.nombre, f.celdas[0].valor, f.celdas[0].tendencia?.texto ?? null] : null));
    expect(celdas).toEqual([
      ["agosto", "10%", null],
      ["septiembre", "30%", "▲ 20 pts"],
      ["octubre", "60%", null], // el mes en curso no lleva tendencia
    ]);
  });
});

describe("«Mostrar promedio del grupo» (K · 02)", () => {
  it("suma una fila PROMEDIO aparte de las filas: el promedio por colportor de cada columna, sin contar a quien no tiene datos", () => {
    const r = armarReporte(datos, AMBITO_TODAS, "semana", { promedioDelGrupo: true, columnas: ["horas", "visitas", "casas", "porcentajeRechazo", "bonificables"] });
    expect(r.tabla.promedio).toEqual({
      nota: "por colportor · 2",
      celdas: [
        { clave: "horas", valor: "42,0" }, // (36 + 48) / 2
        { clave: "visitas", valor: "33" }, // (66 + 0) / 2
        { clave: "casas", valor: "25" },
        { clave: "porcentajeRechazo", valor: "40%" }, // solo Ana tiene porcentaje: Beto es «—» y no baja el promedio
        { clave: "bonificables", valor: "3" },
      ],
    });
    // No es un colportor: no está entre las filas (no se exporta ni cuenta como dato).
    expect(r.tabla.filas.filter((f) => f.tipo === "fila")).toHaveLength(2);
  });

  it("una cantidad que no da justa lleva un decimal; sin la opción, ni fila ni línea en las tarjetas", () => {
    const r = armarReporte(datos, AMBITO_TODAS, "semana", { promedioDelGrupo: true, columnas: ["bonificables", "visitas"], graficos: [{ cifra: "bonificables", tipo: "barras", periodo: "toda_la_campania" }] });
    expect(r.tabla.promedio?.celdas.map((c) => c.valor)).toEqual(["3", "33"]);
    expect(r.tarjetas[0].promedio).toBe("Promedio por colportor: 3");
    const sin = armarReporte(datos, AMBITO_TODAS, "semana");
    expect(sin.tabla.promedio).toBeNull();
    expect(sin.tarjetas.every((t) => t.promedio === null && t.alturaDelPromedio === null)).toBe(true);
  });

  it("en las tarjetas de porcentaje suma una línea a la altura del promedio; en las demás, solo el texto", () => {
    const r = armarReporte(datos, AMBITO_TODAS, "semana", {
      promedioDelGrupo: true,
      graficos: [
        { cifra: "porcentajeRechazo", tipo: "barras", periodo: "toda_la_campania" },
        { cifra: "visitas", tipo: "barras", periodo: "toda_la_campania" },
      ],
    });
    expect(r.tarjetas[0].promedio).toBe("Promedio por colportor: 40%");
    expect(r.tarjetas[0].alturaDelPromedio).toBeGreaterThan(0);
    expect(r.tarjetas[0].alturaDelPromedio).toBeLessThanOrEqual(1);
    expect(r.tarjetas[1].alturaDelPromedio).toBeNull();
  });

  it("con un solo colportor (su ficha) no hay grupo: no se muestra", () => {
    const r = armarReporte(datos, { tipo: "colportor", colportorId: "ana" }, "semana", { promedioDelGrupo: true });
    expect(r.tabla.promedio).toBeNull();
    expect(r.tarjetas.every((t) => t.promedio === null)).toBe(true);
  });
});

describe("la ficha de un colportor sin visitas en una semana (K · 05)", () => {
  it("las cantidades son 0, los porcentajes «—» con su nota, y la semana siguiente no compara contra una sin visitas", () => {
    const r = armarReporte(datos, { tipo: "colportor", colportorId: "beto" }, "semana", { columnas: ["visitas", "casas", "porcentajeRechazo"] });
    const filas = r.tabla.filas.filter((f): f is Extract<FilaDeTabla, { tipo: "fila" }> => f.tipo === "fila");
    expect(filas.map((f) => f.celdas.map((c) => c.valor))).toEqual([
      ["30", "20", "10%"],
      ["0", "0", "—"],
      ["0", "0", "—"],
    ]);
    // S3 (en curso) no lleva tendencia; la S2 baja contra la S1 con visitas; ninguna compara contra una semana sin visitas.
    expect(filas[1].celdas[0].tendencia?.texto).toBe("▼ 100%");
    expect(filas[1].celdas[2].tendencia).toBeNull();
    expect(filas[2].celdas.every((c) => c.tendencia === null)).toBe(true);
  });
});

describe("los gráficos que elige el coordinador (K · 07)", () => {
  it("sin elección son los de todos: horas, presentaciones y ventas en barras (el % por cobrar es V2)", () => {
    const r = armarReporte(datos, AMBITO_TODAS, "semana");
    expect(r.tarjetas.map((t) => [t.etiqueta, t.tipo, t.indice])).toEqual([
      ["HORAS", "barras", 0],
      ["PRESENTACIONES", "barras", 1],
      ["VENTAS", "barras", 2],
    ]);
    expect(GRAFICOS_DE_TODOS.map((g) => g.cifra)).toEqual(["horas", "presentaciones", "ventas", "porCobrar"]);
  });

  it("dibuja los elegidos, con su tipo, y cada uno recuerda su lugar en la lista aunque haya uno oculto", () => {
    const r = armarReporte(datos, AMBITO_TODAS, "semana", {
      graficos: [
        { cifra: "porCobrar", tipo: "barras", periodo: "toda_la_campania" },
        { cifra: "porcentajeRechazo", tipo: "linea", periodo: "ultimas_8" },
        { cifra: "monto", tipo: "cifra", periodo: "ultimas_12" },
      ],
    });
    expect(r.tarjetas.map((t) => [t.etiqueta, t.tipo, t.periodo, t.indice])).toEqual([
      ["% RECHAZO", "linea", "ultimas_8", 1],
      ["MONTO", "cifra", "ultimas_12", 2],
    ]);
  });

  it("el período recorta cuántas semanas dibuja (las últimas) y la cifra de la tarjeta no cambia", () => {
    const todas = armarReporte(datos, AMBITO_TODAS, "semana", { graficos: [{ cifra: "visitas", tipo: "barras", periodo: "toda_la_campania" }] }).tarjetas[0];
    const ultimas = armarReporte(datos, AMBITO_TODAS, "semana", { graficos: [{ cifra: "visitas", tipo: "barras", periodo: "ultimas_8" }] }).tarjetas[0];
    expect(todas.barras.map((b) => b.rotulo)).toEqual(["S1", "S2", "S3"]);
    expect(ultimas.barras).toHaveLength(3); // la campaña tiene tres semanas: «Últimas 8» muestra las tres
    const dos = armarReporte(datos, AMBITO_TODAS, "dia", { graficos: [{ cifra: "horas", tipo: "barras", periodo: "ultimas_8" }] }).tarjetas[0];
    expect(dos.barras).toHaveLength(8);
    expect(dos.valor).toBe(armarReporte(datos, AMBITO_TODAS, "dia", { graficos: [{ cifra: "horas", tipo: "barras", periodo: "toda_la_campania" }] }).tarjetas[0].valor);
  });
});

describe("las columnas que elige el coordinador (K · 06)", () => {
  it("se ven solo las elegidas y en su orden", () => {
    const r = armarReporte(datos, AMBITO_TODAS, "semana", { columnas: ["porcentajeRechazo", "visitas", "horas"] });
    expect(r.tabla.columnas.map((c) => c.clave)).toEqual(["porcentajeRechazo", "visitas", "horas"]);
    expect(fila(r, "Ana Silva").celdas.map((c) => c.clave)).toEqual(["porcentajeRechazo", "visitas", "horas"]);
    expect(r.tabla.descripcion).toBe("% de rechazo, visitas y horas por colportor, semana");
  });

  it("el % por cobrar (V2) no se muestra aunque lo haya elegido; si no queda ninguna columna, se ven las de todos", () => {
    expect(armarReporte(datos, AMBITO_TODAS, "semana", { columnas: ["porCobrar", "horas"] }).tabla.columnas.map((c) => c.clave)).toEqual(["horas"]);
    expect(armarReporte(datos, AMBITO_TODAS, "semana", { columnas: ["porCobrar"] }).tabla.columnas).toHaveLength(9);
  });

  it("el CSV y el PDF salen con las columnas que se ven: las del reporte armado", () => {
    const r = armarReporte(datos, AMBITO_TODAS, "semana", { columnas: ["bonificables", "visitas"] });
    expect(r.tabla.columnas.map((c) => c.clave)).toEqual(["bonificables", "visitas"]);
  });
});

describe("el rango libre", () => {
  it("sigue con las cifras de horas y de ventas: visitas, casas y porcentajes no se arman sumando días", () => {
    const r = armarReporteDeRango(datos, AMBITO_TODAS, { desde: "2026-10-05", hasta: "2026-10-17" }, { columnas: ["visitas"] });
    expect(r.tabla.columnas.map((c) => c.clave)).toEqual(["horas", "diasTrabajados", "promedio", "acompaniadas", "presentaciones", "ventas", "monto"]);
  });

  it("con el promedio del grupo, la fila PROMEDIO también está en el rango", () => {
    const r = armarReporteDeRango(datos, AMBITO_TODAS, { desde: "2026-10-05", hasta: "2026-10-17" }, { promedioDelGrupo: true });
    expect(r.tabla.promedio?.nota).toBe("por colportor · 2");
    expect(r.tabla.promedio?.celdas[0]).toEqual({ clave: "horas", valor: "84,0" }); // (72 + 96) / 2
  });
});
