import { beforeEach, describe, expect, it, vi } from "vitest";

import { RechazoDelTablero } from "@/datos/inicio/rpc";
import { ErrorSupabase } from "@/datos/supabase/cliente";
import { RespuestaInesperada } from "@/datos/supabase/respuesta";

import { pedirFicha } from "./pedir-ficha";

const obtenerFicha = vi.hoisted(() => vi.fn());
vi.mock("@/datos/equipo/ficha", () => ({ fuenteFicha: { obtenerFicha } }));

const { pedirFichaDeLaSesion } = await import("./sesion");

beforeEach(() => obtenerFicha.mockReset());

describe("pedirFicha", () => {
  const colportor = { id: "c1", nombre: "Lucía" };

  it("una ficha, o ninguna si ya no está en la campaña", async () => {
    obtenerFicha.mockResolvedValueOnce(null);
    expect(await pedirFicha({ obtenerFicha }, colportor)).toEqual({ ok: true, ficha: null });
  });

  it("una caída de red, un 5xx o una sesión que no se renovó es «sin conexión»", async () => {
    obtenerFicha.mockRejectedValueOnce(new TypeError("fetch failed"));
    expect(await pedirFicha({ obtenerFicha }, colportor)).toEqual({ ok: false, causa: "sin-conexion" });
    obtenerFicha.mockRejectedValueOnce(new ErrorSupabase("caído", 503));
    expect(await pedirFicha({ obtenerFicha }, colportor)).toEqual({ ok: false, causa: "sin-conexion" });
  });

  it("un rechazo de la base trae su texto y una respuesta rara es un error", async () => {
    obtenerFicha.mockRejectedValueOnce(new RechazoDelTablero("Sin permiso"));
    expect(await pedirFicha({ obtenerFicha }, colportor)).toEqual({ ok: false, causa: "rechazo", mensaje: "Sin permiso" });
    obtenerFicha.mockRejectedValueOnce(new RespuestaInesperada("x", "rara"));
    expect(await pedirFicha({ obtenerFicha }, colportor)).toEqual({ ok: false, causa: "error" });
  });
});

describe("pedirFichaDeLaSesion", () => {
  it("le pasa a la fuente solo el id y el nombre, sin los espacios de los extremos", async () => {
    obtenerFicha.mockResolvedValueOnce(null);

    await pedirFichaDeLaSesion({ id: " c1 ", nombre: " Lucía " });

    expect(obtenerFicha).toHaveBeenCalledWith({ id: "c1", nombre: "Lucía" });
  });

  it.each([
    ["sin id", { id: "", nombre: "Lucía" }],
    ["un id larguísimo", { id: "x".repeat(500), nombre: "Lucía" }],
    ["un nombre larguísimo", { id: "c1", nombre: "x".repeat(500) }],
    ["algo que no es un texto", { id: 42 as unknown as string, nombre: "Lucía" }],
  ])("rechaza %s antes de tocar la base", async (_caso, colportor) => {
    const resultado = await pedirFichaDeLaSesion(colportor);

    expect(resultado).toMatchObject({ ok: false, causa: "rechazo" });
    expect(obtenerFicha).not.toHaveBeenCalled();
  });
});
