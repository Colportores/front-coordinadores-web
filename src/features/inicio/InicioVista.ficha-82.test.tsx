import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { crearFuenteFichaSimulada } from "@/datos/equipo/ficha/simulado";
import { crearFuenteInicioSimulada } from "@/datos/inicio/simulado";
import { olvidarAjustes } from "@/features/inicio/ajustes";
import { InicioVista, type AccionesInicio } from "@/features/inicio/InicioVista";
import { fijarFlags } from "@/test/flags";

/**
 * #82 · la ficha del colportor desde Inicio (vista 33 · F · 02): tocar el nombre en la tabla abre la ficha en «Campaña», a la
 * derecha de la lista de ciudades, y «‹ Volver a Inicio» vuelve a la misma ciudad y al mismo día.
 */
vi.mock("@/features/equipo/zonas/MapaZonas", () => ({ MapaZonas: () => <div data-testid="mapa" /> }));

const ahora = () => new Date("2026-10-21T13:40:00.000Z");
const inicio = crearFuenteInicioSimulada(ahora);
const ficha = crearFuenteFichaSimulada(ahora);

async function montar(conFicha = true) {
  fijarFlags({ modoDev: true });
  olvidarAjustes();
  const acciones = {
    obtenerDia: vi.fn(async (fecha: string) => ({ ok: true as const, tablero: await inicio.obtenerTablero({ fecha }) })),
    ...(conFicha ? { obtenerFicha: vi.fn(async (c: { id: string; nombre: string }) => ({ ok: true as const, ficha: await ficha.obtenerFicha(c) })) } : {}),
  } satisfies AccionesInicio;
  render(<InicioVista tablero={await inicio.obtenerTablero()} acciones={acciones} />);
  return { acciones, usuario: userEvent.setup() };
}

describe("#82 · Inicio abre la ficha desde la fila", () => {
  it("abre en «Campaña» con «‹ Volver a Inicio» y deja la lista de ciudades", async () => {
    const { usuario, acciones } = await montar();

    await usuario.click(screen.getByRole("button", { name: "Lucía Fernández" }));

    expect(await screen.findByRole("heading", { level: 2, name: "Lucía Fernández" })).toBeInTheDocument();
    expect(acciones.obtenerFicha).toHaveBeenCalledWith({ id: expect.any(String), nombre: "Lucía Fernández" });
    expect(screen.getByRole("button", { name: "Campaña" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "‹ Volver a Inicio" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Rivera/ })).toBeInTheDocument();
    expect(screen.queryByRole("table", { name: /Colportores/ })).not.toBeInTheDocument();
  });

  it("al volver queda la misma elección y el foco en el nombre que se tocó", async () => {
    const { usuario } = await montar();
    await usuario.click(screen.getByRole("button", { name: /Artigas/ }));
    await usuario.click(screen.getByRole("button", { name: "Sofía Cabral" }));
    await screen.findByRole("heading", { level: 2, name: "Sofía Cabral" });

    await usuario.click(screen.getByRole("button", { name: "‹ Volver a Inicio" }));

    await waitFor(() => expect(screen.getByRole("button", { name: "Sofía Cabral" })).toHaveFocus());
    expect(within(screen.getByRole("region", { name: /Colportores · Artigas/ })).queryByText("Lucía Fernández")).not.toBeInTheDocument();
  });

  it("elegir otra ciudad con la ficha abierta vuelve al tablero de esa ciudad", async () => {
    const { usuario } = await montar();
    await usuario.click(screen.getByRole("button", { name: "Lucía Fernández" }));
    await screen.findByRole("heading", { level: 2, name: "Lucía Fernández" });

    await usuario.click(screen.getByRole("button", { name: /Artigas/ }));

    expect(screen.queryByRole("button", { name: "‹ Volver a Inicio" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sofía Cabral" })).toBeInTheDocument();
  });

  it("sin la acción de la ficha el nombre es solo texto, como antes", async () => {
    await montar(false);

    expect(screen.queryByRole("button", { name: "Lucía Fernández" })).not.toBeInTheDocument();
    expect(screen.getByText("Lucía Fernández")).toBeInTheDocument();
  });
});
