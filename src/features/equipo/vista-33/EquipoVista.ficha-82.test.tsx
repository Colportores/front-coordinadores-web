import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { DatosEquipoPorCiudad } from "@/datos/equipo/contrato";
import { crearFuenteFichaSimulada } from "@/datos/equipo/ficha/simulado";
import { fijarFlags } from "@/test/flags";

import type { AccionesEquipo } from "./acciones";
import { colportor, datosDePrueba } from "./datos-de-prueba";
import { EquipoVista } from "./EquipoVista";

/**
 * #82 · la ficha del colportor desde Equipo (vista 33 · F · 01 y 07): el nombre de cualquiera de las tres tablas la abre en la misma
 * área, con «‹ Volver a Equipo» que vuelve a la misma tabla y al mismo filtro; y el filtro «Dados de baja» (decisión de Cristian,
 * 30/11, «33F · 07») deja solo a quienes eliminaron su cuenta.
 */
vi.mock("@/features/equipo/zonas/MapaZonas", () => ({ MapaZonas: () => <div data-testid="mapa" /> }));

const fuente = crearFuenteFichaSimulada(() => new Date("2026-10-20T14:20:00.000Z"));

function datos(): DatosEquipoPorCiudad {
  const base = datosDePrueba({ sePuedeQuitar: true });
  return {
    ...base,
    colportores: [
      ...base.colportores,
      colportor({ id: "lorena", nombre: "Lorena Acuña", ciudadId: "art", casasRegistradas: 50, cuentaDadaDeBaja: { origen: "PROPIA", en: "2026-10-14" } }),
    ],
  };
}

function acciones(conFicha = true): AccionesEquipo & { obtenerFicha: ReturnType<typeof vi.fn> } {
  const obtenerFicha = vi.fn(async (c: { id: string; nombre: string }) => ({ ok: true as const, ficha: await fuente.obtenerFicha(c) }));
  return {
    jornadasParaAcompanar: vi.fn(async () => ({ ok: true as const, jornadas: [] })),
    registrarAcompanamiento: vi.fn(async () => ({ ok: false as const, mensaje: "no" })),
    elegirCarrera: vi.fn(async () => ({ ok: false as const, mensaje: "no" })),
    asignarTipoDeBeca: vi.fn(async () => ({ ok: false as const, mensaje: "no" })),
    quitarDeCampania: vi.fn(async () => ({ ok: true as const })),
    ...(conFicha ? { obtenerFicha } : {}),
  } as AccionesEquipo & { obtenerFicha: ReturnType<typeof vi.fn> };
}

function mostrar(a = acciones()) {
  render(<EquipoVista datos={datos()} acciones={a} />);
  return { acciones: a, usuario: userEvent.setup() };
}

beforeEach(() => fijarFlags({ modoDev: true }));

describe("#82 · Equipo abre la ficha desde el nombre", () => {
  it.each([
    ["Zonas", "Zonas de cada colportor"],
    ["Becas", "Becas de cada colportor"],
    ["Acompañamientos", "Acompañamientos de cada colportor"],
  ])("desde la pestaña %s, y «‹ Volver a Equipo» vuelve a esa misma pestaña con el foco en el nombre", async (pestana, tabla) => {
    const { usuario, acciones: a } = mostrar();
    await usuario.click(screen.getByRole("button", { name: pestana }));

    await usuario.click(within(screen.getByRole("table", { name: new RegExp(tabla.split(" ")[0]) })).getByRole("button", { name: "Emiliano Sosa" }));

    expect(await screen.findByRole("heading", { level: 2, name: "Emiliano Sosa" })).toBeInTheDocument();
    expect(a.obtenerFicha).toHaveBeenCalledWith({ id: "emiliano", nombre: "Emiliano Sosa" });
    // La lista de ciudades sigue ahí, a la izquierda.
    expect(screen.getByRole("button", { name: /Artigas/ })).toBeInTheDocument();
    expect(screen.queryByRole("table", { name: /de cada colportor/ })).not.toBeInTheDocument();

    await usuario.click(screen.getByRole("button", { name: "‹ Volver a Equipo" }));

    expect(screen.getByRole("button", { name: pestana })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("table", { name: new RegExp(tabla.split(" ")[0]) })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: "Emiliano Sosa" })).toHaveFocus());
  });

  it("vuelve a la misma ciudad que se estaba mirando", async () => {
    const { usuario } = mostrar();
    await usuario.click(screen.getByRole("button", { name: /Artigas/ }));
    await usuario.click(screen.getByRole("button", { name: "Sofía Cabral" }));
    expect(await screen.findByRole("heading", { level: 2, name: "Sofía Cabral" })).toBeInTheDocument();

    await usuario.click(screen.getByRole("button", { name: "‹ Volver a Equipo" }));

    expect(screen.getByRole("heading", { level: 2, name: /Artigas/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Emiliano Sosa" })).not.toBeInTheDocument();
  });

  it("abrir otra ficha después de volver (volver y reentrar) la pide de nuevo", async () => {
    const { usuario, acciones: a } = mostrar();
    await usuario.click(screen.getByRole("button", { name: "Emiliano Sosa" }));
    await screen.findByRole("heading", { level: 2, name: "Emiliano Sosa" });
    await usuario.click(screen.getByRole("button", { name: "‹ Volver a Equipo" }));
    await usuario.click(screen.getByRole("button", { name: "Emiliano Sosa" }));

    expect(await screen.findByRole("heading", { level: 2, name: "Emiliano Sosa" })).toBeInTheDocument();
    expect(a.obtenerFicha).toHaveBeenCalledTimes(2);
  });

  it("elegir otra ciudad con la ficha abierta vuelve a la tabla de esa ciudad", async () => {
    const { usuario } = mostrar();
    await usuario.click(screen.getByRole("button", { name: "Emiliano Sosa" }));
    await screen.findByRole("heading", { level: 2, name: "Emiliano Sosa" });

    await usuario.click(screen.getByRole("button", { name: /Bella Unión/ }));

    expect(screen.getByRole("button", { name: "Federico Da Rosa" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 2, name: "Emiliano Sosa" })).not.toBeInTheDocument();
  });

  it("la que no tiene zona abre la ficha «todavía no tiene jornadas»", async () => {
    const { usuario } = mostrar();

    await usuario.click(screen.getByRole("button", { name: "Rocío Benítez" }));

    expect(await screen.findByRole("heading", { level: 3, name: "Rocío todavía no tiene jornadas" })).toBeInTheDocument();
  });

  it("sin la acción de la ficha el nombre es solo texto, como antes", () => {
    mostrar(acciones(false));

    expect(screen.queryByRole("button", { name: "Emiliano Sosa" })).not.toBeInTheDocument();
    expect(screen.getAllByText("Emiliano Sosa").length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: "Dados de baja" })).not.toBeInTheDocument();
  });
});

describe("#82 · filtro «Dados de baja»", () => {
  it("deja solo a quienes eliminaron su cuenta y se puede apagar", async () => {
    const { usuario } = mostrar();
    const filtro = screen.getByRole("button", { name: "Dados de baja" });
    expect(filtro).toHaveAttribute("aria-pressed", "false");

    await usuario.click(filtro);

    expect(filtro).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Lorena Acuña" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Emiliano Sosa" })).not.toBeInTheDocument();

    await usuario.click(filtro);
    expect(screen.getByRole("button", { name: "Emiliano Sosa" })).toBeInTheDocument();
  });

  it("la ficha de quien se dio de baja es de solo lectura y su «Volver» recuerda el filtro", async () => {
    const { usuario } = mostrar();
    await usuario.click(screen.getByRole("button", { name: "Dados de baja" }));

    await usuario.click(screen.getByRole("button", { name: "Lorena Acuña" }));

    expect(await screen.findByText("Dado de baja el 14/10")).toBeInTheDocument();
    expect(screen.getByText(/Lorena Acuña eliminó su cuenta el 14\/10\. La ficha es de solo lectura/)).toBeInTheDocument();
    await usuario.click(screen.getByRole("button", { name: "‹ Volver a Equipo · Dados de baja" }));
    expect(screen.getByRole("button", { name: "Dados de baja" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Lorena Acuña" })).toBeInTheDocument();
  });

  it("si nadie dio de baja su cuenta lo dice, sin tabla vacía", async () => {
    const base = datosDePrueba({ sePuedeQuitar: true });
    render(<EquipoVista datos={base} acciones={acciones()} />);

    await userEvent.setup().click(screen.getByRole("button", { name: "Dados de baja" }));

    expect(screen.getByText("Nadie dio de baja su cuenta en esta campaña.")).toBeInTheDocument();
  });
});
