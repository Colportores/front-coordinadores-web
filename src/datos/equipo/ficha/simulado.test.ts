import { describe, expect, it } from "vitest";

import { crearFuenteFichaSimulada } from "./simulado";

const fuente = crearFuenteFichaSimulada(() => new Date("2026-10-20T14:20:00.000Z"));

describe("la ficha simulada", () => {
  it("Lucía lleva las cifras del canvas, con el mapa y las casas de su zona", async () => {
    const f = await fuente.obtenerFicha({ id: "x", nombre: "Lucía Fernández" });

    expect(f).toMatchObject({ ciudad: "Rivera", departamento: "Rivera", estadoDeJornada: "en-jornada", jornadaDesde: "08:40", sinJornadas: false });
    expect(f?.semana.cifras).toMatchObject({ casasVisitadas: 64, visitas: 81, presentaciones: 29, ventas: 9, montoPesos: 21400, porCobrarPorcentaje: 22 });
    expect(f?.campania.cifras).toMatchObject({ casasVisitadas: 188, casasEnLaZona: 212, ventas: 52, montoPesos: 118900, porCobrarPorcentaje: 29 });
    expect(f?.semana.filas).toHaveLength(7);
    expect(f?.campania.filas.map((x) => x.semana)).toEqual([8, 7, 6, 5, 4, 3, 2]);
    expect(f?.mapa?.casas.length).toBeGreaterThan(0);
    expect(f?.mapa?.casas.every((c) => c.zonaIds.includes(f.mapa!.zona.id))).toBe(true);
  });

  it("nunca trae nombres ni teléfonos de clientes: solo la dirección del lugar", async () => {
    const f = await fuente.obtenerFicha({ id: "x", nombre: "Lucía Fernández" });

    const texto = JSON.stringify(f);
    expect(texto).not.toMatch(/telefono|teléfono|cliente/i);
  });

  it("Rocío, recién sumada y sin zona, no tiene jornadas ni mapa", async () => {
    const f = await fuente.obtenerFicha({ id: "sin-zona-1", nombre: "Rocío Benítez" });

    expect(f).toMatchObject({ sinJornadas: true, mapa: null, ciudad: "Artigas", ultimoPushAt: null });
  });

  it("quien dio de baja su cuenta lo trae, con quién la dio", async () => {
    expect((await fuente.obtenerFicha({ id: "a", nombre: "Lorena Acuña" }))?.cuentaDadaDeBaja).toEqual({ origen: "PROPIA", en: "2026-10-14" });
    expect((await fuente.obtenerFicha({ id: "b", nombre: "Nicolás Viera" }))?.cuentaDadaDeBaja).toEqual({ origen: "ADMIN", en: "2026-10-09" });
  });

  it("Agustín Barreto, a quien se quitó de la campaña, tiene la ficha de solo lectura del canvas («del 01/09 al 13/10»)", async () => {
    const f = await fuente.obtenerFicha({ id: "quitado-agustin-barreto", nombre: "Agustín Barreto" });

    expect(f).toMatchObject({
      ciudad: "Rivera",
      enLaCampaniaDesde: "2026-09-01",
      quitadoDeLaCampania: { alta: "2026-09-01", baja: "2026-10-13" },
      ultimaZona: { nombre: "Lagunón", eliminada: false },
      sinJornadas: false,
      jornadaDesde: null,
    });
    expect(f?.mapa?.zona.nombre).toBe("Lagunón");
    expect(f?.campania.filas.map((x) => x.semana)).toEqual([7, 6, 5, 4, 3, 2]);
    expect(f?.semana.filas[0]).toMatchObject({ desde: "2026-10-13", enCurso: false });
    expect(f?.semana.semana).toMatchObject({ numero: 7, enCurso: false, actual: 7 });
  });

  it("cualquier otra persona sale igual en cada arranque", async () => {
    const a = await fuente.obtenerFicha({ id: "1", nombre: "Bruno Techera" });
    const b = await fuente.obtenerFicha({ id: "2", nombre: "Bruno Techera" });

    expect(a?.semana.cifras).toEqual(b?.semana.cifras);
    expect(a?.campania.filas).toEqual(b?.campania.filas);
    expect(a?.estadoDeJornada).toBe("sin-iniciar");
  });
});
