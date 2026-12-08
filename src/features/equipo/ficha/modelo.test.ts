import { describe, expect, it } from "vitest";

import type { FichaDelColportor, FilaDeFicha, PeriodoDeLaFicha } from "@/datos/equipo/ficha/contrato";

import { cambioEnPorcentaje, cambioEnPuntos, chipsDe, filasDeTabla, kpisDe, notaDelPeriodo, pesosTexto, subtituloDe } from "./modelo";

const periodo = (sobre: Partial<PeriodoDeLaFicha["cifras"]> = {}, semana?: PeriodoDeLaFicha["semana"]): PeriodoDeLaFicha => ({
  cifras: {
    casasVisitadas: 64,
    casasEnLaZona: 212,
    visitas: 81,
    presentaciones: 29,
    ventas: 9,
    montoPesos: 21400,
    porCobrarPesos: 4700,
    porCobrarPorcentaje: 22,
    anterior: { casasVisitadas: 59, visitas: 77, presentaciones: 30, ventas: 9, porCobrarPorcentaje: 26 },
    ...sobre,
  },
  filas: [],
  semana,
});

const S7 = { numero: 7, desde: "2026-10-12", hasta: "2026-10-17", enCurso: false, actual: 8 };

describe("los cambios contra el período anterior", () => {
  it("escribe flecha y número, sin verde ni rojo", () => {
    expect(cambioEnPorcentaje(64, 59)).toBe("▲ 8%");
    expect(cambioEnPorcentaje(29, 30)).toBe("▼ 3%");
    expect(cambioEnPorcentaje(9, 9)).toBe("= 0%");
  });

  it("sin período anterior, o con uno en cero del que no se saca un porcentaje, no escribe nada", () => {
    expect(cambioEnPorcentaje(9, null)).toBe("");
    expect(cambioEnPorcentaje(9, undefined)).toBe("");
    expect(cambioEnPorcentaje(9, 0)).toBe("");
    expect(cambioEnPorcentaje(0, 0)).toBe("= 0%");
  });

  it("el «% por cobrar» se compara en puntos", () => {
    expect(cambioEnPuntos(22, 26)).toBe("▼ 4 pts");
    expect(cambioEnPuntos(27, 26)).toBe("▲ 1 pt");
    expect(cambioEnPuntos(26, 26)).toBe("= 0 pts");
    expect(cambioEnPuntos(null, 26)).toBe("");
    expect(cambioEnPuntos(22, null)).toBe("");
  });
});

describe("las cinco cifras", () => {
  it("«Esta semana» son las del canvas 33 · F · 01", () => {
    const kpis = kpisDe("semana", periodo({}, S7), "2026-09-01");

    expect(kpis.map((k) => [k.rotulo, k.valor, k.cambio, k.nota])).toEqual([
      ["CASAS VISITADAS", "64", "▲ 8%", "contra S6 · 212 casas en su zona"],
      ["VISITAS", "81", "▲ 5%", "contra S6 · 17 repetidas"],
      ["PRESENTACIONES", "29", "▼ 3%", "contra S6 · entrevistas hechas"],
      ["VENTAS", "9", "= 0%", "contra S6 · $U 21.400"],
      ["% POR COBRAR", "22%", "▼ 4 pts", "$U 4.700 de $U 21.400"],
    ]);
  });

  it("«Campaña» son las del canvas 33 · F · 02, sin comparar", () => {
    const kpis = kpisDe("campania", periodo({ casasVisitadas: 188, visitas: 412, presentaciones: 163, ventas: 52, montoPesos: 118900, porCobrarPesos: 34500, porCobrarPorcentaje: 29, anterior: null }), "2026-09-01");

    expect(kpis.map((k) => [k.valor, k.cambio, k.nota])).toEqual([
      ["188", "", "casas visitadas · 212 en su zona"],
      ["412", "", "desde el 01/09"],
      ["163", "", "entrevistas hechas"],
      ["52", "", "$U 118.900"],
      ["29%", "", "$U 34.500 de $U 118.900"],
    ]);
  });

  it("sin cobros conectados el «% por cobrar» va con guion y dice por qué, nunca un 0", () => {
    const k = kpisDe("semana", periodo({ porCobrarPorcentaje: null, porCobrarPesos: null }, S7), null)[4];

    expect(k).toMatchObject({ valor: "—", cambio: "" });
    expect(k.nota).toMatch(/cobros/);
  });

  it("«N casas visitadas · M en su zona»: N puede pasar de M (cuenta también las casas de fuera de su zona actual)", () => {
    const kpis = kpisDe("campania", periodo({ casasVisitadas: 230, casasEnLaZona: 212, anterior: null }), "2026-09-01");

    expect([kpis[0].valor, kpis[0].nota]).toEqual(["230", "casas visitadas · 212 en su zona"]);
    expect(kpis[0].nota).not.toMatch(/\bde 212\b/);
  });

  it("sin zona no inventa «casas en su zona»", () => {
    const kpis = kpisDe("semana", periodo({ casasEnLaZona: null, anterior: null }, S7), null);

    expect(kpis[0].nota).toBe("casas distintas");
  });
});

describe("la nota del período", () => {
  it("dice que la semana en curso no cuenta y cuál es la última completa", () => {
    expect(notaDelPeriodo("semana", periodo({}, S7), "Primavera 2026", "2026-09-01", null)).toBe(
      "S8 en curso: las cifras son de la última semana completa, S7 (12/10 a 17/10)",
    );
  });

  it("si todavía no cerró ninguna semana lo dice", () => {
    const nota = notaDelPeriodo("semana", periodo({}, { ...S7, numero: 1, enCurso: true, actual: 1 }), "Primavera 2026", "2026-09-01", null);
    expect(nota).toMatch(/S1 en curso: todavía no cerró ninguna semana/);
  });

  it("la campaña va desde el inicio a hoy, o hasta la baja", () => {
    expect(notaDelPeriodo("campania", periodo(), "Primavera 2026", "2026-09-01", null)).toBe("Primavera 2026 · del 01/09 a hoy");
    expect(notaDelPeriodo("campania", periodo(), "Primavera 2026", "2026-09-01", "2026-10-13")).toBe("Primavera 2026 · del 01/09 al 13/10");
  });
});

const fila = (sobre: Partial<FilaDeFicha> = {}): FilaDeFicha => ({
  desde: "2026-10-20",
  enCurso: false,
  sinJornada: false,
  horas: 3.5,
  casas: 14,
  presentaciones: 5,
  ventas: 2,
  montoPesos: 4600,
  ...sobre,
});

describe("las filas de la tabla", () => {
  it("el día de hoy, con su jornada abierta", () => {
    const [f] = filasDeTabla([fila({ enCurso: true, enJornadaDesde: "08:40" })], "semana", null);

    expect(f).toMatchObject({ nombre: "mar 20/10 · hoy", nota: "en jornada desde 08:40", celdas: ["3,5 h", "14", "5", "2", "$U 4.600"] });
  });

  it("un día sin jornada va con guiones, no con ceros", () => {
    const [f] = filasDeTabla([fila({ desde: "2026-10-14", sinJornada: true, horas: null, casas: 0, ventas: 0, presentaciones: 0, montoPesos: 0 })], "semana", null);

    expect(f).toMatchObject({ nombre: "mié 14/10", nota: "sin jornada", celdas: ["—", "—", "—", "—", "—"] });
  });

  it("las semanas llevan su número y la de hoy, «en curso»", () => {
    const [actual, anterior] = filasDeTabla([fila({ desde: "2026-10-19", semana: 8, enCurso: true }), fila({ desde: "2026-10-12", semana: 7 })], "campania", null);

    expect(actual).toMatchObject({ nombre: "S8 · 19/10", nota: "en curso" });
    expect(anterior).toMatchObject({ nombre: "S7 · 12/10", nota: "" });
  });

  it("el día o la semana de la baja dicen «hasta el 13/10»", () => {
    const [semana] = filasDeTabla([fila({ desde: "2026-10-12", semana: 7 })], "campania", "2026-10-13");
    const [dia] = filasDeTabla([fila({ desde: "2026-10-13" })], "semana", "2026-10-13");

    expect(semana.nota).toBe("hasta el 13/10");
    expect(dia.nota).toBe("hasta el 13/10");
  });
});

describe("los chips y el subtítulo", () => {
  const ficha = (sobre: Partial<FichaDelColportor> = {}): FichaDelColportor => ({
    id: "c1",
    nombre: "Lucía Fernández",
    ciudad: "Rivera",
    departamento: "Rivera",
    nombreDeLaCampania: "Primavera 2026",
    enLaCampaniaDesde: "2026-09-01",
    estadoDeJornada: "en-jornada",
    jornadaDesde: "08:40",
    ultimoPushAt: "2026-10-20T14:00:00.000Z",
    cuentaDadaDeBaja: null,
    sinJornadas: false,
    mapa: null,
    semana: periodo(),
    campania: periodo(),
    calculadaA: "2026-10-20T14:12:00.000Z",
    ...sobre,
  });

  it("lo que hizo hoy y cuándo sincronizó, sin alertar", () => {
    expect(chipsDe(ficha(), () => "hace 12 min")).toEqual([
      { texto: "En jornada · desde 08:40", tono: "jor" },
      { texto: "Sincronizó hace 12 min", tono: "sync" },
    ]);
    expect(chipsDe(ficha({ estadoDeJornada: "sin-iniciar", ultimoPushAt: null }), () => "x")).toEqual([
      { texto: "Sin iniciar", tono: "sin" },
      { texto: "Sin sincronizar todavía", tono: "sync" },
    ]);
  });

  it("con la cuenta dada de baja, solo eso", () => {
    expect(chipsDe(ficha({ cuentaDadaDeBaja: { origen: "PROPIA", en: "2026-10-13" } }), () => "x")).toEqual([{ texto: "Dado de baja el 13/10", tono: "baja" }]);
  });

  it("quien se quitó de la campaña: «Dado de baja el 13/10» (la fecha de la campaña gana a la de su cuenta) y «del 01/09 al 13/10»", () => {
    const quitado = { alta: "2026-09-01", baja: "2026-10-13" };

    expect(chipsDe(ficha({ quitadoDeLaCampania: quitado }), () => "x")).toEqual([{ texto: "Dado de baja el 13/10", tono: "baja" }]);
    expect(chipsDe(ficha({ quitadoDeLaCampania: quitado, cuentaDadaDeBaja: { origen: "PROPIA", en: "2026-11-02" } }), () => "x")).toEqual([{ texto: "Dado de baja el 13/10", tono: "baja" }]);
    expect(subtituloDe(ficha({ quitadoDeLaCampania: quitado }))).toBe("Rivera · Departamento Rivera · Primavera 2026 · del 01/09 al 13/10");
    expect(subtituloDe(ficha({ quitadoDeLaCampania: { alta: "2026-09-20", baja: "2026-10-13" }, enLaCampaniaDesde: "2026-09-20" }))).toBe(
      "Rivera · Departamento Rivera · Primavera 2026 · del 20/09 al 13/10",
    );
  });

  it("«Esta semana» de quien se quitó: su última semana, cortada el día de la baja", () => {
    const p = periodo({}, { numero: 7, desde: "2026-10-12", hasta: "2026-10-17", enCurso: false, actual: 7 });

    expect(notaDelPeriodo("semana", p, "Primavera 2026", "2026-09-01", "2026-10-13", true)).toBe("Su última semana en la campaña: S7 (12/10 a 13/10)");
    // Una baja después de la semana no la acorta.
    expect(notaDelPeriodo("semana", p, "Primavera 2026", "2026-09-01", "2026-10-30", true)).toBe("Su última semana en la campaña: S7 (12/10 a 17/10)");
  });

  it("el subtítulo, con o sin baja y sin inventar lo que falta", () => {
    expect(subtituloDe(ficha())).toBe("Rivera · Departamento Rivera · Primavera 2026 · en la campaña desde el 01/09");
    expect(subtituloDe(ficha({ cuentaDadaDeBaja: { origen: "ADMIN", en: "2026-10-13" } }))).toBe("Rivera · Departamento Rivera · Primavera 2026 · del 01/09 al 13/10");
    expect(subtituloDe(ficha({ ciudad: null, departamento: null, enLaCampaniaDesde: null }))).toBe("Primavera 2026");
  });
});

describe("pesosTexto", () => {
  it("redondea a pesos enteros y separa los miles", () => {
    expect(pesosTexto(118900)).toBe("$U 118.900");
    expect(pesosTexto(4699.6)).toBe("$U 4.700");
  });
});
