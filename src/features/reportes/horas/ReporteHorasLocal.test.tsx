import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";

import { datosDePruebaConEmbudo } from "./datos-de-prueba";
import { ReporteHorasLocal } from "./ReporteHorasLocal";

/** El sitio de prueba (sin Supabase) guarda cómo ve Reportes en este navegador: columnas, gráficos («ninguno» incluido) y promedio (#255). */

const CLAVE = "reportes.vista-propia";
const tarjetas = () =>
  screen
    .getAllByRole("region")
    .map((r) => r.getAttribute("aria-label") ?? "")
    .filter((n) => n === n.toUpperCase() && !n.startsWith("DEPTO."));

describe("ReporteHorasLocal · cómo ve Reportes en el sitio de prueba", () => {
  beforeEach(() => window.localStorage.clear());

  it("recuerda «ningún gráfico» y el promedio del grupo al volver a entrar", async () => {
    const user = userEvent.setup();
    const { unmount } = render(<ReporteHorasLocal datos={datosDePruebaConEmbudo()} />);
    await user.click(await screen.findByRole("switch", { name: "Mostrar promedio del grupo" }));
    for (const etiqueta of ["HORAS", "PRESENTACIONES", "VENTAS"]) {
      await user.click(screen.getByRole("button", { name: `Editar el gráfico ${etiqueta}` }));
      await user.click(screen.getByRole("button", { name: "Quitar gráfico" }));
    }
    await waitFor(() => expect(JSON.parse(window.localStorage.getItem(CLAVE) ?? "null")).toMatchObject({ graficos: [], mostrarPromedio: true }));
    unmount();

    render(<ReporteHorasLocal datos={datosDePruebaConEmbudo()} />);

    await waitFor(() => expect(screen.getByRole("switch", { name: "Mostrar promedio del grupo" })).toHaveAttribute("aria-checked", "true"));
    expect(tarjetas()).toEqual([]);
    expect(screen.getByRole("button", { name: "+ Sumar un gráfico" })).toBeInTheDocument();
  });

  it("lo guardado antes de «ninguno» (sin promedio, con [] por «los de todos») sigue mostrando los gráficos de todos", async () => {
    window.localStorage.setItem(CLAVE, JSON.stringify({ columnas: [], graficos: [] }));

    render(<ReporteHorasLocal datos={datosDePruebaConEmbudo()} />);

    await waitFor(() => expect(tarjetas()).toEqual(["HORAS", "PRESENTACIONES", "VENTAS"]));
    expect(screen.getByRole("switch", { name: "Mostrar promedio del grupo" })).toHaveAttribute("aria-checked", "false");
  });
});
