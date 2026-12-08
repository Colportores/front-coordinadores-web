import { describe, expect, it } from "vitest";

import type { BecaDeColportor } from "@/datos/equipo/contrato";
import { crearEquipoSimulado } from "@/datos/equipo/equipo-simulado";
import { diaYMes } from "@/lib/dias";

import canvas from "./canvas-33-becas.json";
import { estadoDeBeca } from "./becas-tabla";
import { avanceDeBeca, avisoDeBecaAsignada, resolverAmbito, type UnidadDeAvance } from "./modelo";

const sistemas = { id: "sis", nombre: "Ingeniería en Sistemas", elegidaEl: "2026-09-01" };

function beca(cambios: Partial<BecaDeColportor> = {}): BecaDeColportor {
  return {
    carrera: sistemas,
    apuntaA: "media",
    meta: { libros: 120, monto: 180000 },
    avance: { libros: 64, monto: 90000 },
    ...cambios,
  };
}

describe("avanceDeBeca", () => {
  it("en libros: «64 de 120 libros · le faltan 56 · 53 %» y la barra al 53 %", () => {
    expect(avanceDeBeca(beca(), "libros", false)).toEqual({ tipo: "con-meta", texto: "64 de 120 libros · le faltan 56 · 53 %", porcentaje: 53, alcanzada: false });
  });

  it("con los libros faltantes de la base (0227): «le faltan» sale de ahí, calculado con el monto y el combo", () => {
    const calculada = beca({ meta: { libros: 114, monto: 300960 }, avance: { libros: 38, monto: 100320 }, librosFaltantes: 76 });
    expect(avanceDeBeca(calculada, "libros", false)).toEqual({ tipo: "con-meta", texto: "38 de 114 libros · le faltan 76 · 33 %", porcentaje: 33, alcanzada: false });
    // En compra a la CES sigue siendo el monto.
    expect(avanceDeBeca(calculada, "ces", false)).toMatchObject({ texto: expect.stringContaining("le faltan") });
  });

  it("con 0 libros faltantes la meta está alcanzada en libros; un solo libro que falta es «le falta 1»", () => {
    expect(avanceDeBeca(beca({ meta: { libros: 114, monto: 300960 }, avance: { libros: 114, monto: 300960 }, librosFaltantes: 0 }), "libros", true)).toMatchObject({ texto: "114 de 114 libros · meta alcanzada · 100 %", alcanzada: true });
    expect(avanceDeBeca(beca({ meta: { libros: 114, monto: 300960 }, avance: { libros: 113, monto: 300000 }, librosFaltantes: 1 }), "libros", false)).toMatchObject({ texto: "113 de 114 libros · le falta 1 · 99 %", alcanzada: false });
  });

  it("sin beca (faltantes null) el avance no se rompe", () => {
    expect(avanceDeBeca(beca({ librosFaltantes: null }), "libros", false)).toMatchObject({ texto: "64 de 120 libros · le faltan 56 · 53 %" });
  });

  it("en compra a la CES: la misma meta en $U", () => {
    expect(avanceDeBeca(beca(), "ces", false)).toEqual({
      tipo: "con-meta",
      texto: "$U 90.000 de $U 180.000 · le faltan $U 90.000 · 50 %",
      porcentaje: 50,
      alcanzada: false,
    });
  });

  it("sin carrera, o sin colportor en las becas, no hay meta: «falta la carrera»", () => {
    expect(avanceDeBeca(beca({ carrera: null, apuntaA: null, meta: null }), "libros", false)).toEqual({ tipo: "sin-carrera" });
    expect(avanceDeBeca(undefined, "ces", false)).toEqual({ tipo: "sin-carrera" });
  });

  it("con carrera pero sin tipo, o con la meta en 0, no se puede medir: «no apunta a ninguna beca»", () => {
    expect(avanceDeBeca(beca({ apuntaA: null, meta: null }), "libros", false)).toEqual({ tipo: "sin-tipo" });
    expect(avanceDeBeca(beca({ meta: { libros: 0, monto: 0 } }), "libros", false)).toEqual({ tipo: "sin-tipo" });
    // Una medida en 0 no frena a la otra.
    expect(avanceDeBeca(beca({ meta: { libros: 0, monto: 180000 } }), "ces", false).tipo).toBe("con-meta");
  });

  it("con la meta cumplida o superada y el Estado alcanzada dice «meta alcanzada» y la barra no pasa de 100 %", () => {
    expect(avanceDeBeca(beca({ avance: { libros: 120, monto: 0 } }), "libros", true)).toEqual({
      tipo: "con-meta",
      texto: "120 de 120 libros · meta alcanzada · 100 %",
      porcentaje: 100,
      alcanzada: true,
    });
    expect(avanceDeBeca(beca({ avance: { libros: 500, monto: 900000 } }), "libros", true)).toMatchObject({ porcentaje: 100, alcanzada: true });
  });

  it("en libros, con la meta cumplida pero el Estado sin alcanzar, dice que falta la compra a la CES y la barra queda como «En progreso»", () => {
    // Sofía: 130 de 120 libros bonificables, pero la compra a la CES no llegó (Estado «En progreso»).
    expect(avanceDeBeca(beca({ avance: { libros: 130, monto: 150000 } }), "libros", false)).toEqual({
      tipo: "con-meta",
      texto: "130 de 120 libros · falta la compra a la CES · 108 %",
      porcentaje: 100,
      alcanzada: false,
    });
    // Justo en la meta: 120 de 120.
    expect(avanceDeBeca(beca({ avance: { libros: 120, monto: 0 } }), "libros", false)).toMatchObject({
      texto: "120 de 120 libros · falta la compra a la CES · 100 %",
      alcanzada: false,
    });
  });

  it("en compra a la CES, «meta alcanzada» sigue saliendo de la compra aunque no se pase el Estado", () => {
    expect(avanceDeBeca(beca({ avance: { libros: 0, monto: 185000 } }), "ces", false)).toMatchObject({
      texto: "$U 185.000 de $U 180.000 · meta alcanzada · 103 %",
      alcanzada: true,
    });
  });

  it("singular: «le falta 1» y «1 libro»", () => {
    expect(avanceDeBeca(beca({ avance: { libros: 119, monto: 0 } }), "libros", false)).toMatchObject({ texto: "119 de 120 libros · le falta 1 · 99 %" });
    expect(avanceDeBeca(beca({ meta: { libros: 1, monto: 1000 }, avance: { libros: 0, monto: 0 } }), "libros", false)).toMatchObject({
      texto: "0 de 1 libro · le falta 1 · 0 %",
    });
  });

  it("el % del texto es el real, sin tope, y el de la barra no pasa de 100", () => {
    expect(avanceDeBeca(beca({ avance: { libros: 180, monto: 0 } }), "libros", true)).toMatchObject({ texto: "180 de 120 libros · meta alcanzada · 150 %", porcentaje: 100 });
  });

  it("un avance sin vender nada es 0 %", () => {
    expect(avanceDeBeca(beca({ avance: { libros: 0, monto: 0 } }), "libros", false)).toMatchObject({ texto: "0 de 120 libros · le faltan 120 · 0 %", porcentaje: 0 });
  });
});

describe("avisoDeBecaAsignada", () => {
  it("dice a qué apunta y la meta en las dos medidas", () => {
    expect(avisoDeBecaAsignada("Juan", beca({ apuntaA: "completa", meta: { libros: 240, monto: 360000 } }))).toBe(
      "Juan ahora apunta a beca completa: meta de 240 libros y $U 360.000 a la CES.",
    );
    expect(avisoDeBecaAsignada("Ana", beca())).toBe("Ana ahora apunta a media beca: meta de 120 libros y $U 180.000 a la CES.");
  });

  it("sin tipo (solo se eligió la carrera) no inventa una meta", () => {
    expect(avisoDeBecaAsignada("Ana", beca({ apuntaA: null, meta: null }))).toBe("Quedó guardado el cambio de Ana.");
  });
});

type FilaCanvas = (typeof canvas.rivera.filas)[number];

/** Lo que la tabla «Becas» dice de un colportor, armado con el mismo modelo que la vista. */
async function filasDeLaTabla(unidad: UnidadDeAvance) {
  const fuente = crearEquipoSimulado();
  const datos = await fuente.obtenerEquipoPorCiudad();
  if (!datos) throw new Error("la fuente simulada siempre trae una campaña");
  const resuelto = resolverAmbito(datos, { tipo: "todas" });
  const porNombre = new Map<string, FilaCanvas>();
  for (const c of resuelto.colportores) {
    const b = datos.becas?.porColportor[c.id];
    const estado = estadoDeBeca(b, datos.becas?.carreras ?? []);
    const avance = avanceDeBeca(b, unidad, estado === "media" || estado === "completa");
    porNombre.set(c.nombre, {
      colportor: c.nombre,
      carrera: b?.carrera?.nombre ?? null,
      carreraSub: b?.carrera?.elegidaEl ? `elegida el ${diaYMes(b.carrera.elegidaEl)}` : undefined,
      // El canvas rotula «Media»/«Completa»; el panel dice «Media beca»/«Beca completa» (Cristian, 11/11).
      apuntaA: b?.apuntaA ? { media: "Media", completa: "Completa" }[b.apuntaA] : null,
      // El canvas no trae el « · N %» del final: se compara el resto.
      avance: avance.tipo === "con-meta" ? avance.texto.replace(/ · \d+ %$/, "") : avance.tipo === "sin-carrera" ? "Sin meta: falta la carrera" : "Sin meta: no apunta a ninguna beca",
      ancho: avance.tipo === "con-meta" ? `${avance.porcentaje}%` : undefined,
    } as FilaCanvas);
  }
  return porNombre;
}

describe("la tabla «Becas» contra el canvas del diseño 33", () => {
  it.each([
    ["libros" as const, canvas.todasLibros],
    ["ces" as const, canvas.todasCes],
  ])("las 25 filas de Todas las ciudades, avance en %s: carrera, a qué apunta, texto y barra", async (unidad, esperado) => {
    const tabla = await filasDeLaTabla(unidad);

    expect(esperado.filas).toHaveLength(25);
    for (const fila of esperado.filas) {
      const propia = tabla.get(fila.colportor);
      expect(propia, fila.colportor).toBeDefined();
      expect(propia, fila.colportor).toMatchObject({
        carrera: fila.carrera,
        apuntaA: fila.apuntaA,
        avance: fila.avance,
        ...(fila.ancho ? { carreraSub: fila.carreraSub, ancho: fila.ancho } : {}),
      });
    }
  });

  it("el artboard 01 (Rivera) tiene los mismos diez colportores, dos de ellos sin carrera todavía", async () => {
    const tabla = await filasDeLaTabla("libros");

    expect(canvas.rivera.heads).toEqual(["COLPORTOR", "CARRERA", "APUNTA A", "AVANCE · LIBROS BONIFICABLES"]);
    expect(canvas.rivera.filas).toHaveLength(10);
    const sinCarrera = canvas.rivera.filas.filter((f) => f.carrera === null).map((f) => f.colportor);
    expect(sinCarrera).toEqual(["Martín Olivera"]);
    for (const fila of canvas.rivera.filas) expect(tabla.get(fila.colportor)?.avance).toBe(fila.avance);
  });
});
