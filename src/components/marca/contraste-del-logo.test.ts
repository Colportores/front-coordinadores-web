import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * Contraste AA del logo en los dos temas (issue #224; manual de marca v1.0, §4). jsdom no calcula estilos de Tailwind, así
 * que se leen los tokens `--logo-*` de `globals.css` (la única fuente de los colores) y se miden con la fórmula de WCAG 2.2:
 * 4,5:1 para el nombre (texto) y 3:1 para el pin (gráfico).
 */

const CSS = readFileSync(resolve(process.cwd(), "src/app/globals.css"), "utf8");

function bloque(selector: RegExp): string {
  const m = CSS.match(new RegExp(`${selector.source}\\s*\\{([^}]*)\\}`));
  if (!m) throw new Error(`no hay un bloque ${selector} en globals.css`);
  return m[1];
}

function token(texto: string, nombre: string): string {
  const m = texto.match(new RegExp(`--${nombre}:\\s*(#[0-9a-fA-F]{6})`));
  if (!m) throw new Error(`falta --${nombre}`);
  return m[1].toLowerCase();
}

function luminancia(hex: string): number {
  const canal = (i: number) => {
    const c = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * canal(0) + 0.7152 * canal(1) + 0.0722 * canal(2);
}

function contraste(a: string, b: string): number {
  const [x, y] = [luminancia(a), luminancia(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

const RAIZ = bloque(/:root/);
const CLARO = { nombre: token(RAIZ, "logo-nombre"), pin: token(RAIZ, "logo-pin"), papel: token(RAIZ, "logo-papel") };
const OSCURO_TEXTO = bloque(/\.dark,\s*\.logo-sobre-oscuro/);
const OSCURO = { nombre: token(OSCURO_TEXTO, "logo-nombre"), pin: token(OSCURO_TEXTO, "logo-pin"), papel: token(OSCURO_TEXTO, "logo-papel") };

describe("colores del logo (tokens de globals.css)", () => {
  it("la versión clara es la de logo-claro.svg del manual, y la oscura la de logo-oscuro.svg", () => {
    expect(CLARO).toEqual({ nombre: "#002856", pin: "#a98330", papel: "#ffffff" });
    expect(OSCURO).toEqual({ nombre: "#fafaf7", pin: "#e0b43c", papel: "#0e1a2b" });
  });

  describe("tema claro: sobre las superficies donde está el logo (encabezado `superficie` y pantalla `fondo`)", () => {
    for (const [fondo, valor] of [
      ["superficie", token(RAIZ, "superficie")],
      ["fondo", token(RAIZ, "fondo")],
    ] as const) {
      it(`nombre ≥ 4,5:1 y pin ≥ 3:1 sobre ${fondo} (${valor})`, () => {
        expect(contraste(CLARO.nombre, valor)).toBeGreaterThanOrEqual(4.5);
        expect(contraste(CLARO.pin, valor)).toBeGreaterThanOrEqual(3);
      });
    }
  });

  describe("tema oscuro: sobre «Texto» #0E1A2B, el fondo oscuro del manual", () => {
    it("nombre ≥ 4,5:1 y pin ≥ 3:1", () => {
      const fondo = token(RAIZ, "tinta");
      expect(fondo).toBe("#0e1a2b");
      expect(contraste(OSCURO.nombre, fondo)).toBeGreaterThanOrEqual(4.5);
      expect(contraste(OSCURO.pin, fondo)).toBeGreaterThanOrEqual(3);
    });
  });

  describe("columna de marca del acceso (`bg-marca`, azul en cualquier tema): versión oscura", () => {
    it("nombre ≥ 4,5:1 y pin ≥ 3:1 sobre --marca", () => {
      const fondo = token(RAIZ, "marca");
      expect(contraste(OSCURO.nombre, fondo)).toBeGreaterThanOrEqual(4.5);
      expect(contraste(OSCURO.pin, fondo)).toBeGreaterThanOrEqual(3);
    });
  });

  it("el papel del libro se distingue del pin en los dos temas (≥ 3:1)", () => {
    expect(contraste(CLARO.papel, CLARO.pin)).toBeGreaterThanOrEqual(3);
    expect(contraste(OSCURO.papel, OSCURO.pin)).toBeGreaterThanOrEqual(3);
  });
});
