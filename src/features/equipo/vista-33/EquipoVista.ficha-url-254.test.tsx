import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { DatosEquipoPorCiudad } from "@/datos/equipo/contrato";
import { crearFuenteFichaSimulada } from "@/datos/equipo/ficha/simulado";
import { fijarFlags } from "@/test/flags";

import type { AccionesEquipo } from "./acciones";
import { datosDePrueba } from "./datos-de-prueba";
import { EquipoVista } from "./EquipoVista";

/**
 * #254 · la ficha abierta va en la dirección (`/equipo?ficha=<id>`): «Atrás» del navegador la cierra y vuelve a la tabla, y recargar la
 * deja abierta. «‹ Volver» sigue igual (la misma tabla, el mismo filtro y el foco en el nombre).
 */
vi.mock("@/features/equipo/zonas/MapaZonas", () => ({ MapaZonas: () => <div data-testid="mapa" /> }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(window.location.search) }));

const fuente = crearFuenteFichaSimulada(() => new Date("2026-10-20T14:20:00.000Z"));

function acciones(): AccionesEquipo {
  return {
    jornadasParaAcompanar: vi.fn(async () => ({ ok: true as const, jornadas: [] })),
    registrarAcompanamiento: vi.fn(async () => ({ ok: false as const, mensaje: "no" })),
    elegirCarrera: vi.fn(async () => ({ ok: false as const, mensaje: "no" })),
    asignarTipoDeBeca: vi.fn(async () => ({ ok: false as const, mensaje: "no" })),
    quitarDeCampania: vi.fn(async () => ({ ok: true as const })),
    obtenerFicha: vi.fn(async (c: { id: string; nombre: string }) => ({ ok: true as const, ficha: await fuente.obtenerFicha(c) })),
  } as AccionesEquipo;
}

const datos = (): DatosEquipoPorCiudad => datosDePrueba({ sePuedeQuitar: true });

beforeEach(() => {
  fijarFlags({ modoDev: true });
  window.history.replaceState(null, "", "/equipo");
});

describe("#254 · la ficha del colportor tiene su dirección en Equipo", () => {
  it("abrirla pone `?ficha=<id>` y «‹ Volver a Equipo» la cierra, con la misma pestaña y el foco en el nombre", async () => {
    const usuario = userEvent.setup();
    render(<EquipoVista datos={datos()} acciones={acciones()} />);
    await usuario.click(screen.getByRole("button", { name: "Acompañamientos" }));

    await usuario.click(screen.getByRole("button", { name: "Emiliano Sosa" }));

    expect(window.location.search).toBe("?ficha=emiliano");
    await screen.findByRole("heading", { level: 2, name: "Emiliano Sosa" });
    await usuario.click(screen.getByRole("button", { name: "‹ Volver a Equipo" }));
    expect(screen.getByRole("button", { name: "Acompañamientos" })).toHaveAttribute("aria-pressed", "true");
    await waitFor(() => expect(screen.getByRole("button", { name: "Emiliano Sosa" })).toHaveFocus());
    await waitFor(() => expect(window.location.search).toBe(""));
  });

  it("«Atrás» del navegador cierra la ficha y vuelve a la tabla", async () => {
    const usuario = userEvent.setup();
    render(<EquipoVista datos={datos()} acciones={acciones()} />);
    await usuario.click(screen.getByRole("button", { name: "Emiliano Sosa" }));
    await screen.findByRole("heading", { level: 2, name: "Emiliano Sosa" });

    act(() => window.history.back());

    await waitFor(() => expect(screen.queryByRole("heading", { level: 2, name: "Emiliano Sosa" })).not.toBeInTheDocument());
    expect(screen.getByRole("table", { name: "Zonas de cada colportor" })).toBeInTheDocument();
    expect(window.location.search).toBe("");
  });

  it("recargar con `?ficha=<id>` la deja abierta, de esa persona", async () => {
    window.history.replaceState(null, "", "/equipo?ficha=federico");
    const a = acciones();

    render(<EquipoVista datos={datos()} acciones={a} />);

    expect(await screen.findByRole("heading", { level: 2, name: "Federico Da Rosa" })).toBeInTheDocument();
    expect(a.obtenerFicha).toHaveBeenCalledWith({ id: "federico", nombre: "Federico Da Rosa" });
    expect(screen.getByRole("button", { name: "‹ Volver a Equipo" })).toBeInTheDocument();
  });

  it("un vínculo con una persona que ya no está en la campaña muestra la tabla y dice «Esa ficha ya no está disponible.», sin dejar el parámetro", () => {
    window.history.replaceState(null, "", "/equipo?ficha=no-esta");

    render(<EquipoVista datos={datos()} acciones={acciones()} />);

    expect(screen.getByRole("table", { name: "Zonas de cada colportor" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Volver a Equipo/ })).not.toBeInTheDocument();
    expect(screen.getByText("Esa ficha ya no está disponible.")).toBeInTheDocument();
    expect(window.location.search).toBe("");
  });

  it("el aviso se va al abrir una ficha que sí está", async () => {
    window.history.replaceState(null, "", "/equipo?ficha=no-esta");
    const usuario = userEvent.setup();
    render(<EquipoVista datos={datos()} acciones={acciones()} />);

    await usuario.click(screen.getByRole("button", { name: "Emiliano Sosa" }));

    await screen.findByRole("heading", { level: 2, name: "Emiliano Sosa" });
    expect(screen.queryByText("Esa ficha ya no está disponible.")).not.toBeInTheDocument();
  });

  it("sin la acción de la ficha, un vínculo no avisa nada", () => {
    window.history.replaceState(null, "", "/equipo?ficha=no-esta");
    const sinFicha = { ...acciones(), obtenerFicha: undefined } as AccionesEquipo;

    render(<EquipoVista datos={datos()} acciones={sinFicha} />);

    expect(screen.queryByText("Esa ficha ya no está disponible.")).not.toBeInTheDocument();
  });

  it("elegir otra ciudad con la ficha abierta la cierra y saca el parámetro", async () => {
    const usuario = userEvent.setup();
    render(<EquipoVista datos={datos()} acciones={acciones()} />);
    await usuario.click(screen.getByRole("button", { name: "Emiliano Sosa" }));
    await screen.findByRole("heading", { level: 2, name: "Emiliano Sosa" });

    await usuario.click(screen.getByRole("button", { name: /^Bella Unión/ }));

    expect(screen.queryByRole("button", { name: "‹ Volver a Equipo" })).not.toBeInTheDocument();
    await waitFor(() => expect(window.location.search).toBe(""));
  });
});
