import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { CampaniaElegible, ResultadoCampanias, ResumenCoordinador } from "@/datos/shell/contrato";
import { SelectorDeCampania } from "@/shell/SelectorDeCampania";

/** La lista de campañas muestra como máximo 3 ciudades por campaña y resume el resto en «+N ciudades más». */

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));

const campaniaCon = (cantidad: number): CampaniaElegible => ({
  id: `c-${cantidad}`,
  nombre: `Campaña de ${cantidad}`,
  ciudades: Array.from({ length: cantidad }, (_, i) => `Ciudad ${i + 1}`),
  fechaInicio: "2026-09-15",
  fechaFin: "2026-12-15",
  estado: "en-curso",
});

const RESUMEN: ResumenCoordinador = { nombre: "Marta", iniciales: "MP", region: "", campania: "Sin campaña", campaniaId: null };

async function abrirConLista(...campanias: CampaniaElegible[]) {
  const pedir = async (): Promise<ResultadoCampanias> => ({ ok: true, campanias });
  render(<SelectorDeCampania resumen={RESUMEN} pedirCampanias={pedir} />);
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: /Sin campaña/ }));
  });
}

const opcion = (nombre: string) => screen.getByRole("option", { name: new RegExp(nombre) });

describe("ciudades de cada campaña en la lista del topbar", () => {
  it("con 2 ciudades las nombra a las dos y no dice «más»", async () => {
    await abrirConLista(campaniaCon(2));
    const fila = opcion("Campaña de 2");
    expect(fila).toHaveTextContent("Ciudad 1 · Ciudad 2");
    expect(fila).not.toHaveTextContent(/más/);
  });

  it("con exactamente 3 ciudades las nombra a las tres y no dice «más»", async () => {
    await abrirConLista(campaniaCon(3));
    const fila = opcion("Campaña de 3");
    expect(fila).toHaveTextContent("Ciudad 1 · Ciudad 2 · Ciudad 3");
    expect(fila).not.toHaveTextContent(/más/);
  });

  it("con 10 ciudades nombra 3 y dice «+7 ciudades más»", async () => {
    await abrirConLista(campaniaCon(10));
    const fila = opcion("Campaña de 10");
    expect(within(fila).getByText("Ciudad 1 · Ciudad 2 · Ciudad 3")).toBeInTheDocument();
    expect(within(fila).getByText("+7 ciudades más")).toBeInTheDocument();
    expect(fila).not.toHaveTextContent("Ciudad 4");
  });

  it("con 4 ciudades dice «+1 ciudad más» en singular", async () => {
    await abrirConLista(campaniaCon(4));
    expect(within(opcion("Campaña de 4")).getByText("+1 ciudad más")).toBeInTheDocument();
  });

  it("con 150 ciudades (la campaña demo) la fila sigue mostrando solo 3 y «+147 ciudades más»", async () => {
    await abrirConLista(campaniaCon(150));
    const fila = opcion("Campaña de 150");
    expect(within(fila).getByText("+147 ciudades más")).toBeInTheDocument();
    expect(fila).not.toHaveTextContent("Ciudad 4 ");
    expect(fila).not.toHaveTextContent("Ciudad 150");
  });

  it("al elegir una campaña con muchas ciudades, el botón muestra 3 y «+N ciudades más»", async () => {
    await abrirConLista(campaniaCon(10), campaniaCon(2));
    await act(async () => {
      fireEvent.click(opcion("Campaña de 10"));
    });
    const boton = document.querySelector<HTMLButtonElement>("button[aria-haspopup='listbox']");
    expect(boton).toHaveTextContent("Ciudad 1 · Ciudad 2 · Ciudad 3 · +7 ciudades más · Campaña de 10");
  });
});
