import { render, screen } from "@testing-library/react";
import axe from "axe-core";
import { describe, expect, it, vi } from "vitest";

import { PantallaDeAcceso, type PropiedadesDeAcceso } from "@/features/acceso/PantallaDeAcceso";

/** Issue #224: el logo de la marca en la pantalla de acceso (vista 38). */

function montar(propiedades: Partial<PropiedadesDeAcceso> = {}) {
  return render(
    <PantallaDeAcceso
      motivo={null}
      siguiente="/inicio"
      iniciar={vi.fn(async () => ({ tipo: "ok" as const, destino: "/inicio" }))}
      cerrar={vi.fn(async () => ({ tipo: "cerrada" as const }))}
      irA={vi.fn()}
      {...propiedades}
    />,
  );
}

describe("PantallaDeAcceso · logo de la marca (#224)", () => {
  it("la columna de marca lleva el logo en su versión oscura (fondo azul en cualquier tema), con nombre «Colportores», y ya no el «UU»", () => {
    const { container } = montar();
    const logos = screen.getAllByRole("img", { name: "Colportores" });
    const enColumna = logos.find((l) => l.getAttribute("data-logo-marca") === "oscuro")!;
    expect(enColumna).toBeDefined();
    expect(enColumna).toHaveAttribute("height", "40");
    expect(enColumna.closest("div")).toHaveClass("bg-marca");
    expect(screen.queryByText("UU")).toBeNull();
    expect(container.textContent).not.toContain("Colportaje");
    // El texto de la columna sigue: la marca suma, no reemplaza.
    expect(screen.getByText("PANEL DE COORDINADORES")).toBeInTheDocument();
  });

  it("donde la columna no entra (menos de `lg`) el logo va arriba del formulario, en la versión del tema, y se oculta cuando sí entra", () => {
    montar();
    const arriba = screen.getAllByRole("img", { name: "Colportores" }).find((l) => l.getAttribute("data-logo-marca") === "tema")!;
    expect(arriba).toHaveClass("lg:hidden");
    expect(arriba.compareDocumentPosition(screen.getByRole("heading", { level: 1 })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("el logo aparece igual en todos los avisos del acceso (sesión vencida, sin acceso, no disponible)", () => {
    for (const motivo of ["vencida", "cerrada", "no-disponible", "sin-acceso", "suspendida"] as const) {
      const { unmount } = montar({ motivo });
      expect(screen.getAllByRole("img", { name: "Colportores" })).toHaveLength(2);
      unmount();
    }
  });

  it("pasa axe con el logo", async () => {
    const { container } = montar();
    const r = await axe.run(container, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] },
      rules: { "color-contrast": { enabled: false } },
    });
    expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  });
});
