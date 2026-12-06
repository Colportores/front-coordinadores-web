import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { crearFuenteFichaSimulada } from "@/datos/equipo/ficha/simulado";
import { crearFuenteInicioSimulada } from "@/datos/inicio/simulado";
import { olvidarAjustes } from "@/features/inicio/ajustes";
import { InicioVista, type AccionesInicio } from "@/features/inicio/InicioVista";
import { fijarFlags } from "@/test/flags";

/**
 * #254 · la ficha abierta desde Inicio va en la dirección (`/inicio?ficha=<id>`): «Atrás» del navegador la cierra y vuelve al tablero, y
 * recargar la deja abierta. «‹ Volver a Inicio» sigue igual.
 */
vi.mock("@/features/equipo/zonas/MapaZonas", () => ({ MapaZonas: () => <div data-testid="mapa" /> }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(window.location.search) }));

const ahora = () => new Date("2026-10-21T13:40:00.000Z");
const inicio = crearFuenteInicioSimulada(ahora);
const ficha = crearFuenteFichaSimulada(ahora);

async function montar() {
  const acciones = {
    obtenerDia: vi.fn(async (fecha: string) => ({ ok: true as const, tablero: await inicio.obtenerTablero({ fecha }) })),
    obtenerFicha: vi.fn(async (c: { id: string; nombre: string }) => ({ ok: true as const, ficha: await ficha.obtenerFicha(c) })),
  } satisfies AccionesInicio;
  render(<InicioVista tablero={await inicio.obtenerTablero()} acciones={acciones} />);
  return { acciones, usuario: userEvent.setup() };
}

beforeEach(() => {
  fijarFlags({ modoDev: true });
  olvidarAjustes();
  window.history.replaceState(null, "", "/inicio");
});

describe("#254 · la ficha del colportor tiene su dirección en Inicio", () => {
  it("abrirla pone `?ficha=<id>`; «‹ Volver a Inicio» la cierra, con el foco en el nombre", async () => {
    const { usuario } = await montar();

    await usuario.click(screen.getByRole("button", { name: "Lucía Fernández" }));

    await screen.findByRole("heading", { level: 2, name: "Lucía Fernández" });
    expect(window.location.search).toMatch(/^\?ficha=.+/);
    await usuario.click(screen.getByRole("button", { name: "‹ Volver a Inicio" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Lucía Fernández" })).toHaveFocus());
    await waitFor(() => expect(window.location.search).toBe(""));
  });

  it("«Atrás» del navegador la cierra y vuelve al tablero de la misma ciudad", async () => {
    const { usuario } = await montar();
    await usuario.click(screen.getByRole("button", { name: /Artigas/ }));
    await usuario.click(screen.getByRole("button", { name: "Sofía Cabral" }));
    await screen.findByRole("heading", { level: 2, name: "Sofía Cabral" });

    act(() => window.history.back());

    await waitFor(() => expect(screen.queryByRole("heading", { level: 2, name: "Sofía Cabral" })).not.toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Sofía Cabral" })).toBeInTheDocument();
  });

  it("un vínculo con una persona que no está dice «Esa ficha ya no está disponible.», deja el tablero y saca el parámetro", async () => {
    window.history.replaceState(null, "", "/inicio?ficha=no-esta");

    await montar();

    expect(screen.getByText("Esa ficha ya no está disponible.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Lucía Fernández" })).toBeInTheDocument();
    expect(window.location.search).toBe("");
  });

  it("recargar con `?ficha=<id>` la deja abierta, en «Campaña», de esa persona", async () => {
    const { usuario } = await montar();
    await usuario.click(screen.getByRole("button", { name: "Lucía Fernández" }));
    await screen.findByRole("heading", { level: 2, name: "Lucía Fernández" });
    const direccion = window.location.pathname + window.location.search;
    cleanup();
    window.history.replaceState(null, "", direccion);

    const { acciones } = await montar();

    expect(await screen.findByRole("heading", { level: 2, name: "Lucía Fernández" })).toBeInTheDocument();
    expect(acciones.obtenerFicha).toHaveBeenCalledWith({ id: expect.any(String), nombre: "Lucía Fernández" });
    expect(screen.getByRole("button", { name: "Campaña" })).toHaveAttribute("aria-pressed", "true");
  });
});
