import { describe, expect, it } from "vitest";

import {
  bboxDePuntos,
  leerBbox,
  limitesDelMapa,
  MARGEN_MINIMO_GRADOS,
  MARGEN_RELATIVO,
  unirBbox,
  ZOOM_MINIMO,
  zoomInicial,
} from "@/features/equipo/zonas/mapa-base/limites";

const CERO: [number, number, number, number] = [0, 0, 0, 0];

describe("leerBbox", () => {
  it("acepta [oeste, sur, este, norte] válido", () => {
    expect(leerBbox([-60.495, -32.095, -60.43, -32.04])).toEqual([-60.495, -32.095, -60.43, -32.04]);
  });

  it.each([
    ["no es lista", "x"],
    ["no tiene 4 números", [1, 2, 3]],
    ["tiene 5", [1, 2, 3, 4, 5]],
    ["trae texto", [1, 2, 3, "4"]],
    ["trae NaN", [NaN, 2, 3, 4]],
    ["trae Infinity", [1, 2, Infinity, 4]],
    ["oeste >= este", [3, 1, 3, 4]],
    ["sur >= norte", [1, 4, 3, 4]],
    ["longitud fuera del globo", [-181, 0, 1, 1]],
    ["latitud fuera del globo", [0, 0, 1, 91]],
    ["null", null],
  ])("rechaza si %s", (_caso, valor) => {
    expect(leerBbox(valor)).toBeNull();
  });
});

describe("unirBbox y bboxDePuntos", () => {
  it("une rectángulos y tolera null", () => {
    expect(unirBbox([0, 0, 1, 1], [2, -1, 3, 0.5])).toEqual([0, -1, 3, 1]);
    expect(unirBbox(null, [0, 0, 1, 1])).toEqual([0, 0, 1, 1]);
    expect(unirBbox([0, 0, 1, 1], null)).toEqual([0, 0, 1, 1]);
    expect(unirBbox(null, null)).toBeNull();
  });

  it("encierra los puntos y se salta los que no son números", () => {
    expect(
      bboxDePuntos([
        { lon: -56, lat: -34 },
        { lon: -55, lat: -35 },
        { lon: NaN, lat: 0 },
      ]),
    ).toEqual([-56, -35, -55, -34]);
    expect(bboxDePuntos([])).toBeNull();
  });
});

describe("limitesDelMapa", () => {
  it("sin bbox no hay límites (el mapa sigue andando)", () => {
    expect(limitesDelMapa(null)).toBeUndefined();
  });

  it("agranda un cuarto del lado en una ciudad grande", () => {
    const [oeste, sur, este, norte] = limitesDelMapa([-60.5, -32.1, -60.3, -31.9]) ?? CERO;
    expect(oeste).toBeCloseTo(-60.5 - 0.2 * MARGEN_RELATIVO);
    expect(este).toBeCloseTo(-60.3 + 0.2 * MARGEN_RELATIVO);
    expect(sur).toBeCloseTo(-32.1 - 0.2 * MARGEN_RELATIVO);
    expect(norte).toBeCloseTo(-31.9 + 0.2 * MARGEN_RELATIVO);
  });

  it("en una ciudad chica (1 km de lado) el margen nunca baja del mínimo", () => {
    const [oeste, sur, este, norte] = limitesDelMapa([-56.19, -32.41, -56.18, -32.4]) ?? CERO;
    expect(-56.19 - oeste).toBeCloseTo(MARGEN_MINIMO_GRADOS);
    expect(este - -56.18).toBeCloseTo(MARGEN_MINIMO_GRADOS);
    expect(-32.41 - sur).toBeCloseTo(MARGEN_MINIMO_GRADOS);
    expect(norte - -32.4).toBeCloseTo(MARGEN_MINIMO_GRADOS);
  });

  it("no se sale del globo", () => {
    expect(limitesDelMapa([-179.99, -84.99, 179.99, 84.99])).toEqual([-180, -85, 180, 85]);
  });
});

describe("zoomInicial", () => {
  it("sube al mínimo lo que lo pisa y deja lo demás", () => {
    expect(zoomInicial(8)).toBe(ZOOM_MINIMO);
    expect(zoomInicial(13.4)).toBe(13.4);
    expect(zoomInicial(NaN)).toBe(ZOOM_MINIMO);
  });
});
