import { describe, expect, it } from "vitest";

import type { BecaDeColportor } from "@/datos/equipo/contrato";

import { estadoDeBeca } from "./becas-tabla";
import { becasDePrueba, datosDePrueba } from "./datos-de-prueba";
import {
  avanceDeBeca,
  avisoDeSinBeca,
  esCampaniaPermanente,
  TEXTO_SIN_BECAS_EN_PERMANENTE,
  textoDeCarreraCorregida,
  textoDeMetaNueva,
} from "./modelo";

const SISTEMAS = { id: "sis", nombre: "Ingeniería en Sistemas", elegidaEl: "2026-09-01" };
const carreras = becasDePrueba().carreras;

function beca(cambios: Partial<BecaDeColportor>): BecaDeColportor {
  return { carrera: SISTEMAS, apuntaA: null, meta: null, avance: { libros: 130, monto: 195000 }, ...cambios };
}

describe("«Logro beca»: lo alcanzado se ve aunque pase a «Sin beca»", () => {
  it("sin tipo y con la completa marcada por el servidor, el estado sigue en «completa»", () => {
    expect(estadoDeBeca(beca({ alcanzada: "completa" }), carreras)).toBe("completa");
    expect(estadoDeBeca(beca({ alcanzada: "media" }), carreras)).toBe("media");
  });

  it("sin tipo y sin nada alcanzado sigue siendo «Sin beca», aunque lleve libros: nunca se le asignó", () => {
    expect(estadoDeBeca(beca({}), carreras)).toBe("sin-beca");
    expect(estadoDeBeca(beca({ alcanzada: null }), carreras)).toBe("sin-beca");
  });

  it("con tipo, lo alcanzado antes tampoco se quita al apuntar a una meta más baja o más alta", () => {
    const apuntaAMedia = beca({ apuntaA: "media", meta: { libros: 120, monto: 180000 }, avance: { libros: 50, monto: 0 }, alcanzada: "completa" });
    expect(estadoDeBeca(apuntaAMedia, carreras)).toBe("completa");
    expect(estadoDeBeca({ ...apuntaAMedia, alcanzada: null }, carreras)).toBe("en-progreso");
  });

  it("la fila de lo logrado dice cuánto y qué alcanzó: en libros, los libros de la compra (sin «vendidos»); en pesos, la compra", () => {
    const diego = beca({ alcanzada: "completa", librosDeLaCompra: 142 });
    expect(avanceDeBeca(diego, "libros", false)).toEqual({ tipo: "lograda", texto: "142 libros · alcanzó la beca completa" });
    expect(avanceDeBeca(diego, "ces", false)).toEqual({ tipo: "lograda", texto: "$U 195.000 de compra a la CES · alcanzó la beca completa" });
    expect(avanceDeBeca(beca({ alcanzada: "media", avance: { libros: 1, monto: 0 }, librosDeLaCompra: 1 }), "libros", false)).toEqual({
      tipo: "lograda",
      texto: "1 libro · alcanzó la media beca",
    });
  });

  it("la cifra no sale de los libros por componente: aunque `avance.libros` valga 130, manda `librosDeLaCompra`", () => {
    const texto = avanceDeBeca(beca({ alcanzada: "completa", librosDeLaCompra: 0 }), "libros", false);
    expect(texto).toEqual({ tipo: "lograda", texto: "0 libros · alcanzó la beca completa" });
  });

  it("sin el dato (null o ausente) la fila dice solo lo alcanzado, sin cifra inventada; en pesos no cambia", () => {
    for (const sinDato of [{ librosDeLaCompra: null }, {}]) {
      expect(avanceDeBeca(beca({ alcanzada: "completa", ...sinDato }), "libros", false)).toEqual({ tipo: "lograda", texto: "alcanzó la beca completa" });
      expect(avanceDeBeca(beca({ alcanzada: "media", ...sinDato }), "libros", false)).toEqual({ tipo: "lograda", texto: "alcanzó la media beca" });
    }
    expect(avanceDeBeca(beca({ alcanzada: "completa", librosDeLaCompra: null }), "ces", false)).toEqual({
      tipo: "lograda",
      texto: "$U 195.000 de compra a la CES · alcanzó la beca completa",
    });
  });

  it("sin tipo ni logro, el avance sigue diciendo que no hay meta", () => {
    expect(avanceDeBeca(beca({}), "libros", false)).toEqual({ tipo: "sin-tipo" });
  });

  it("el aviso de «Sin beca» cuenta que conserva lo alcanzado, y si no, el de siempre", () => {
    expect(avisoDeSinBeca("Diego Pérez", beca({ alcanzada: "completa" }))).toBe(
      "Diego Pérez quedó sin beca: ya no tiene meta, pero conserva la beca completa alcanzada.",
    );
    expect(avisoDeSinBeca("Diego Pérez", beca({ alcanzada: "media" }))).toBe(
      "Diego Pérez quedó sin beca: ya no tiene meta, pero conserva la media beca alcanzada.",
    );
    expect(avisoDeSinBeca("Diego Pérez", beca({}))).toBe("Diego Pérez quedó sin beca: ya no tiene meta.");
    expect(avisoDeSinBeca("Diego Pérez")).toBe("Diego Pérez quedó sin beca: ya no tiene meta.");
  });
});

describe("«Beca perman.» y «Carrera corr»: textos y campaña permanente", () => {
  it("es permanente la de tipo PERMANENTE, y la fecha de fin no cuenta: se prueban los casos cruzados", () => {
    expect(esCampaniaPermanente(datosDePrueba({ campaniaTipo: "PERMANENTE" }))).toBe(true);
    expect(esCampaniaPermanente(datosDePrueba({ campaniaTipo: "PERMANENTE", campaniaFin: null }))).toBe(true);
    // Con fecha de fin pero PERMANENTE (la base lo permite): no hay becas.
    expect(esCampaniaPermanente(datosDePrueba({ campaniaTipo: "PERMANENTE", campaniaFin: "2026-12-19" }))).toBe(true);
    // Sin fecha de fin pero de verano: la base no lo prohíbe y sí hay becas.
    expect(esCampaniaPermanente(datosDePrueba({ campaniaTipo: "VERANO", campaniaFin: null }))).toBe(false);
    expect(esCampaniaPermanente(datosDePrueba({ campaniaTipo: null }))).toBe(false);
    expect(esCampaniaPermanente(datosDePrueba())).toBe(false);
  });

  it("el aviso empieza con el texto que pidió Cristian y dice qué hacer", () => {
    expect(TEXTO_SIN_BECAS_EN_PERMANENTE.startsWith("En una campaña permanente no hay becas.")).toBe(true);
    expect(TEXTO_SIN_BECAS_EN_PERMANENTE).toContain("verano o de invierno");
  });

  it("la carrera corregida y la meta nueva, en las dos medidas", () => {
    expect(textoDeCarreraCorregida("Teología")).toBe("Carrera corregida: meta de Teología");
    expect(textoDeMetaNueva({ libros: 100, monto: 150000 })).toBe("Meta nueva: 100 libros · $U 150.000 a la CES");
    expect(textoDeMetaNueva({ libros: 1, monto: 1500 })).toBe("Meta nueva: 1 libro · $U 1.500 a la CES");
  });
});
