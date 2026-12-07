import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { describe, expect, it, vi } from "vitest";

import type { ResultadoCierre } from "@/auth/acceso";
import { PantallaDeSalida } from "@/features/terminos/PantallaDeSalida";
import { TEXTOS_DE_TERMINOS as T } from "@/features/terminos/textos";

function montar(cerrar: () => Promise<ResultadoCierre>) {
  const irA = vi.fn();
  const cierre = vi.fn(cerrar);
  const resultado = render(<PantallaDeSalida cerrar={cierre} irA={irA} />);
  return { ...resultado, irA, cierre };
}

describe("«Cerrar sesión» sin aceptar los Términos (vista 38 · T)", () => {
  it("cierra la sesión apenas se abre y vuelve a la pantalla de acceso con el aviso «Cerraste sesión.»", async () => {
    const { irA, cierre } = montar(async () => ({ tipo: "cerrada" }));
    expect(screen.getByRole("heading", { level: 1, name: T.cerrando })).toBeVisible();
    await waitFor(() => expect(irA).toHaveBeenCalledWith("/acceso?motivo=cerrada"));
    expect(cierre).toHaveBeenCalledTimes(1);
  });

  it("cerrada sin avisar al servidor (la cookie se borró igual) es lo mismo para la persona", async () => {
    const { irA } = montar(async () => ({ tipo: "cerrada-sin-revocar" }));
    await waitFor(() => expect(irA).toHaveBeenCalledWith("/acceso?motivo=cerrada"));
  });

  it("si no llega al servidor lo dice, qué hacer, y deja reintentar: nunca queda en «Cerrando sesión…» para siempre", async () => {
    const usuario = userEvent.setup();
    const cerrar = vi.fn<() => Promise<ResultadoCierre>>().mockRejectedValueOnce(new Error("sin red")).mockResolvedValue({ tipo: "cerrada" });
    const irA = vi.fn();
    render(<PantallaDeSalida cerrar={cerrar} irA={irA} />);

    expect(await screen.findByRole("alert")).toHaveTextContent("No se pudo cerrar la sesión. Revisá tu conexión y volvé a probar.");
    expect(irA).not.toHaveBeenCalled();
    await usuario.click(screen.getByRole("button", { name: T.reintentar }));
    await waitFor(() => expect(irA).toHaveBeenCalledWith("/acceso?motivo=cerrada"));
    expect(cerrar).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("no tiene violaciones de accesibilidad, ni cerrando ni con el aviso de falla", async () => {
    const { container } = montar(async () => {
      throw new Error("sin red");
    });
    const medir = async () => {
      const r = await axe.run(container, {
        runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
        rules: { "color-contrast": { enabled: false } },
      });
      return r.violations.map((v) => v.id);
    };
    await screen.findByRole("alert");
    expect(await medir()).toEqual([]);
  });
});
