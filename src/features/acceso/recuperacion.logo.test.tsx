import { render, screen } from "@testing-library/react";
import axe from "axe-core";
import { describe, expect, it, vi } from "vitest";

import { PantallaNuevaContrasena } from "@/features/acceso/PantallaNuevaContrasena";
import { PantallaOlvide } from "@/features/acceso/PantallaOlvide";

/** Issue #224: el logo de la marca en la recuperación de la contraseña (vista 40), que comparte el marco con el acceso. */

function verificarElLogo() {
  const logos = screen.getAllByRole("img", { name: "Colportores" });
  expect(logos).toHaveLength(2);
  expect(logos.some((l) => l.getAttribute("data-logo-marca") === "oscuro" && l.closest("div")?.classList.contains("bg-marca"))).toBe(true);
  expect(logos.some((l) => l.classList.contains("lg:hidden"))).toBe(true);
  expect(screen.queryByText("UU")).toBeNull();
}

describe("recuperar contraseña · logo de la marca (#224)", () => {
  it("«Olvidé mi contraseña» lleva el logo del marco del acceso", () => {
    render(<PantallaOlvide pedir={vi.fn(async () => ({ tipo: "no-disponible" as const }))} />);
    verificarElLogo();
  });

  it("«Elegí una contraseña nueva» lleva el logo del marco del acceso", () => {
    render(
      <PantallaNuevaContrasena
        inicial={{ paso: "nueva", correo: "marta.perez@correo.com" }}
        abrir={vi.fn(async () => ({ tipo: "ok" as const, correo: "marta.perez@correo.com" }))}
        guardar={vi.fn(async () => ({ tipo: "ok" as const }))}
        cerrarOtras={vi.fn(async () => ({ tipo: "ok" as const }))}
        salirDeLaRecuperacion={vi.fn(async () => ({ tipo: "ok" as const }))}
        irA={vi.fn()}
      />,
    );
    verificarElLogo();
  });

  it("pasa axe con el logo", async () => {
    const { container } = render(<PantallaOlvide pedir={vi.fn(async () => ({ tipo: "no-disponible" as const }))} />);
    const r = await axe.run(container, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] },
      rules: { "color-contrast": { enabled: false } },
    });
    expect(r.violations.map((v) => v.id)).toEqual([]);
  });
});
