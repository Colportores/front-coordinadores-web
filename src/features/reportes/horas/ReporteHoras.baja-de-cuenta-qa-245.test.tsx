import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import type { DatosHoras } from "@/datos/reportes/contrato";

import { datosDePrueba } from "./datos-de-prueba";
import { ReporteHoras } from "./ReporteHoras";

/**
 * QA de #242 (HU-AUTH-013): en Reportes la persona con la cuenta dada de baja figura por nombre también en la lista de ciudades
 * del costado (al elegir una ciudad se listan sus colportores). El issue pide la marca «donde la persona figura por nombre».
 */
function conBaja(): DatosHoras {
  const datos = datosDePrueba();
  return {
    ...datos,
    ciudades: datos.ciudades.map((ciudad) => ({
      ...ciudad,
      colportores: ciudad.colportores.map((c) => (c.id === "ana" ? { ...c, cuentaDadaDeBaja: { origen: "PROPIA" as const, en: "2026-10-14" } } : c)),
    })),
  };
}

describe("QA #242 · Reportes · la lista de ciudades del costado", () => {
  it("la persona que eliminó su cuenta se elige desde la lista del costado y el reporte la marca bajo su nombre", async () => {
    const user = userEvent.setup();
    render(<ReporteHoras datos={conBaja()} />);
    const lista = screen.getByRole("navigation", { name: "Ciudades" });
    await user.click(within(lista).getByRole("button", { name: /^Rivera/ }));

    await user.click(within(lista).getByRole("button", { name: /^Ana Silva/ }));

    expect(screen.getByRole("heading", { level: 2, name: "Ana Silva" })).toBeInTheDocument();
    expect(screen.getByText("Ana Silva eliminó su cuenta el 14/10")).toBeInTheDocument();
  });

  it("QA #242: la lista de ciudades del costado nombra a la persona con la cuenta dada de baja sin el aviso (Reportes, ListaDeCiudades)", async () => {
    const user = userEvent.setup();
    render(<ReporteHoras datos={conBaja()} />);
    const lista = screen.getByRole("navigation", { name: "Ciudades" });
    await user.click(within(lista).getByRole("button", { name: /^Rivera/ }));

    const ana = within(lista).getByRole("button", { name: /^Ana Silva/ });
    // Indicador corto a la vista; el aviso completo, en el nombre accesible (decisión del orquestador, opción c).
    expect(ana).toHaveTextContent("cuenta dada de baja");
    expect(ana).toHaveAccessibleName("Ana Silva. Ana Silva eliminó su cuenta el 14/10");
    expect(within(lista).getByRole("button", { name: /^Beto Techera/ })).not.toHaveTextContent("dada de baja");
  });
});
