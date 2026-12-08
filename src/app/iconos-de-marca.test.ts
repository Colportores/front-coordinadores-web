import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * Issue #224: favicon y metadatos. Next arma los `<link rel="icon">` y `rel="apple-touch-icon"` desde estos archivos del
 * directorio `app/` (convención de archivos de metadatos, con el `basePath` del sitio de prueba incluido). Son los de
 * `docs-organizacion/disenio-vistas/marca/web/` (manual de marca v1.0), sin tocar.
 */

const leer = (nombre: string) => readFileSync(resolve(process.cwd(), "src/app", nombre));

describe("íconos de la marca en app/", () => {
  it("icon.svg es el favicon de la marca: 1024 × 1024, fondo #0E1A2B, símbolo #FAFAF7 y cinta #E0B43C", () => {
    const svg = leer("./icon.svg").toString("utf8");
    expect(svg).toContain('viewBox="0 0 1024 1024"');
    expect(svg).toContain('fill="#0E1A2B"');
    expect(svg).toContain('stroke="#FAFAF7"');
    expect(svg).toContain('fill="#E0B43C"');
    // Sin imágenes embebidas ni scripts: es un archivo que se baja solo y lo ve el navegador antes que nada.
    expect(svg).not.toMatch(/<script|<image|data:/);
  });

  it("apple-icon.png es un PNG de 180 × 180 sin transparencia (RGB)", () => {
    const png = leer("./apple-icon.png");
    expect(png.subarray(1, 4).toString()).toBe("PNG");
    expect(png.readUInt32BE(16)).toBe(180);
    expect(png.readUInt32BE(20)).toBe(180);
    expect(png[25]).toBe(2); // color type 2 = RGB, sin canal alfa
  });

  it("favicon.ico trae el PNG de 32 × 32 de la marca (para quien pide /favicon.ico a ciegas)", () => {
    const ico = leer("./favicon.ico");
    expect(ico.readUInt16LE(0)).toBe(0);
    expect(ico.readUInt16LE(2)).toBe(1); // tipo: ícono
    expect(ico.readUInt16LE(4)).toBe(1); // una imagen
    expect(ico[6]).toBe(32);
    expect(ico[7]).toBe(32);
    const desde = ico.readUInt32LE(18);
    expect(ico.subarray(desde + 1, desde + 4).toString()).toBe("PNG");
    expect(ico.readUInt32LE(14)).toBe(ico.length - desde);
    // Next decodifica el .ico al compilar y pide el PNG interno en RGBA (con RGB: «The PNG is not in RGBA format!»).
    expect(ico[desde + 25]).toBe(6);
  });
});
