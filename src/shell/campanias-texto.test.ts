import { describe, expect, it } from "vitest";

import type { CampaniaElegible } from "@/datos/shell/contrato";
import { ciudadesVisibles, fechaConAnio, fechaCorta, textoCiudadesMas, textoDeCiudades, textoDeFechas, textoDelBoton } from "@/shell/campanias-texto";

const base: CampaniaElegible = {
  id: "c",
  nombre: "N",
  ciudades: [],
  fechaInicio: "2026-09-15",
  fechaFin: "2026-12-15",
  estado: "en-curso",
};

describe("fechas de la lista de campañas (vista 37)", () => {
  it("dd/mm y dd/mm/aaaa a partir de un día AAAA-MM-DD, sin pasar por una zona horaria", () => {
    expect(fechaCorta("2026-09-05")).toBe("05/09");
    expect(fechaConAnio("2027-01-04")).toBe("04/01/2027");
  });

  it("lo que no es un día se muestra tal cual en vez de inventar una fecha", () => {
    expect(fechaCorta("mañana")).toBe("mañana");
    expect(fechaConAnio("")).toBe("");
  });

  it("en curso: «15/09 – 15/12 · en curso»", () => {
    expect(textoDeFechas(base)).toBe("15/09 – 15/12 · en curso");
  });

  it("en curso sin fin: «desde el 15/09 · en curso»", () => {
    expect(textoDeFechas({ ...base, fechaFin: null })).toBe("desde el 15/09 · en curso");
  });

  it("por empezar: «empieza el 04/01/2027», con el año", () => {
    expect(textoDeFechas({ ...base, estado: "por-empezar", fechaInicio: "2027-01-04", fechaFin: null })).toBe("empieza el 04/01/2027");
  });
});

describe("textoDelBoton", () => {
  it("«<ciudades> · <campaña>», o solo la campaña si todavía no tiene ciudades", () => {
    expect(textoDelBoton("Montevideo · Las Piedras", "Primavera 2026")).toBe("Montevideo · Las Piedras · Primavera 2026");
    expect(textoDelBoton("", "Sin campaña")).toBe("Sin campaña");
  });
});

describe("ciudades de una campaña: como máximo 3 y «+N ciudades más»", () => {
  const nombres = (cantidad: number) => Array.from({ length: cantidad }, (_, i) => `Ciudad ${i + 1}`);

  it("con 2 ciudades las nombra a las dos, sin resto", () => {
    expect(ciudadesVisibles(nombres(2))).toEqual({ visibles: ["Ciudad 1", "Ciudad 2"], resto: 0 });
    expect(textoDeCiudades(nombres(2))).toBe("Ciudad 1 · Ciudad 2");
  });

  it("con exactamente 3 ciudades las nombra a las tres, sin resto", () => {
    expect(ciudadesVisibles(nombres(3)).resto).toBe(0);
    expect(textoDeCiudades(nombres(3))).toBe("Ciudad 1 · Ciudad 2 · Ciudad 3");
  });

  it("con 10 ciudades nombra 3 y resume las otras 7", () => {
    expect(ciudadesVisibles(nombres(10))).toEqual({ visibles: ["Ciudad 1", "Ciudad 2", "Ciudad 3"], resto: 7 });
    expect(textoDeCiudades(nombres(10))).toBe("Ciudad 1 · Ciudad 2 · Ciudad 3 · +7 ciudades más");
  });

  it("con 150 ciudades (la campaña demo) sigue siendo una línea corta", () => {
    expect(textoDeCiudades(nombres(150))).toBe("Ciudad 1 · Ciudad 2 · Ciudad 3 · +147 ciudades más");
  });

  it("una sola ciudad de más va en singular: «+1 ciudad más»", () => {
    expect(textoCiudadesMas(1)).toBe("+1 ciudad más");
    expect(textoCiudadesMas(2)).toBe("+2 ciudades más");
    expect(textoDeCiudades(nombres(4))).toBe("Ciudad 1 · Ciudad 2 · Ciudad 3 · +1 ciudad más");
  });

  it("sin ciudades, nada", () => {
    expect(textoDeCiudades([])).toBe("");
  });
});
