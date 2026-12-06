import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import type { DatosHoras } from "@/datos/reportes/contrato";

import { armarReporte } from "./armado";
import { colportor, datosDePrueba, horasConstantes } from "./datos-de-prueba";
import { AMBITO_TODAS } from "./ambito";
import { ReporteHoras } from "./ReporteHoras";

/**
 * #242 (HU-AUTH-013, decisión de Cristian del 03/12, «Baja e insc.»): en Reportes, donde la persona figura por nombre, la misma
 * marca que en Equipo: «<nombre> eliminó su cuenta» o «La administración dio de baja la cuenta de <nombre>». Sus horas y sus
 * ventas se siguen contando. La marca es solo para mirar: no va en lo que se exporta.
 */

function conBajas(): DatosHoras {
  const datos = datosDePrueba();
  return {
    ...datos,
    ciudades: datos.ciudades.map((ciudad) => ({
      ...ciudad,
      colportores: ciudad.colportores.map((c) => {
        if (c.id === "ana") return { ...c, cuentaDadaDeBaja: { origen: "PROPIA" as const, en: "2026-10-14" } };
        if (c.id === "carla") return { ...c, cuentaDadaDeBaja: { origen: "ADMIN" as const, en: "2026-10-09" } };
        return c;
      }),
    })),
  };
}

const AVISO_ANA = "Ana Silva eliminó su cuenta el 14/10";
const AVISO_CARLA = "La administración dio de baja la cuenta de Carla Rey el 09/10";

const filaDe = (nombre: RegExp) => within(screen.getByRole("table")).getByRole("row", { name: nombre });

describe("#242 · Reportes · la cuenta dada de baja", () => {
  it("la tabla por colportor marca a quien eliminó su cuenta y a quien la administración dio de baja, y sigue contando sus horas", () => {
    render(<ReporteHoras datos={conBajas()} />);

    expect(within(filaDe(/^Ana Silva/)).getByText(AVISO_ANA)).toBeInTheDocument();
    expect(within(filaDe(/^Carla Rey/)).getByText(AVISO_CARLA)).toBeInTheDocument();
    expect(filaDe(/^Ana Silva/)).toHaveTextContent("36,0");
    expect(within(filaDe(/^Beto Techera/)).queryByText(/cuenta/)).not.toBeInTheDocument();
  });

  it("las cifras de las tarjetas no cambian por la marca", () => {
    const sinMarca = armarReporte(datosDePrueba(), AMBITO_TODAS, "semana");
    const conMarca = armarReporte(conBajas(), AMBITO_TODAS, "semana");

    expect(conMarca.tarjetas).toEqual(sinMarca.tarjetas);
    expect(conMarca.tabla.filas.map((f) => (f.tipo === "fila" ? f.celdas : f.nombre))).toEqual(
      sinMarca.tabla.filas.map((f) => (f.tipo === "fila" ? f.celdas : f.nombre)),
    );
  });

  it("al elegir a la persona (por semanas) el aviso va bajo su nombre, en el título, y no en cada semana", async () => {
    const user = userEvent.setup();
    render(<ReporteHoras datos={conBajas()} />);

    await user.click(within(screen.getByRole("navigation", { name: "Ciudades" })).getByRole("button", { name: /^Rivera/ }));
    await user.click(screen.getByRole("button", { name: /Colportores:/ }));
    await user.click(screen.getByRole("checkbox", { name: /^Beto Techera/ }));

    expect(screen.getByRole("heading", { level: 2, name: "Ana Silva" })).toBeInTheDocument();
    expect(screen.getAllByText(AVISO_ANA).length).toBeGreaterThanOrEqual(1);
    expect(within(screen.getByRole("table")).queryByText(AVISO_ANA)).not.toBeInTheDocument();
  });

  it("el selector de colportores muestra el aviso bajo el nombre y se la puede elegir igual", async () => {
    const user = userEvent.setup();
    render(<ReporteHoras datos={conBajas()} />);

    await user.click(screen.getByRole("button", { name: /Colportores:/ }));

    const opcion = screen.getByRole("checkbox", { name: /^Ana Silva/ });
    expect(opcion.closest("label")).toHaveTextContent(AVISO_ANA);
    expect(opcion).toBeEnabled();
  });

  it("en el rango libre también va marcada, igual que por semanas", async () => {
    const user = userEvent.setup();
    render(<ReporteHoras datos={conBajas()} />);

    await user.click(screen.getByRole("button", { name: "Rango" }));

    expect(within(filaDe(/^Carla Rey/)).getByText(AVISO_CARLA)).toBeInTheDocument();
  });

  it("quien tiene la cuenta dada de baja y todavía no tiene horas figura igual, con la marca y el guion", () => {
    const datos = datosDePrueba();
    const conSinHoras: DatosHoras = {
      ...datos,
      ciudades: datos.ciudades.map((c) =>
        c.id === "rivera"
          ? { ...c, colportores: [...c.colportores, { ...colportor("lucia", "Lucía Prueba", horasConstantes("2026-10-05", "2026-10-04", 1)), cuentaDadaDeBaja: { origen: "PROPIA", en: "2026-10-20" } }] }
          : c,
      ),
    };
    render(<ReporteHoras datos={conSinHoras} />);

    const fila = filaDe(/^Lucía Prueba/);
    expect(within(fila).getByText("Lucía Prueba eliminó su cuenta el 20/10")).toBeInTheDocument();
    expect(fila).toHaveTextContent("sin datos");
  });
});
