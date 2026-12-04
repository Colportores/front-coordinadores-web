import { render, screen } from "@testing-library/react";
import axe from "axe-core";
import { describe, expect, it } from "vitest";

import { ALTO_MINIMO_DEL_LOGO, LogoMarca, NOMBRE_DEL_LOGO } from "@/components/marca/LogoMarca";
import { PROPORCION_DEL_LOGO, VISTA_DEL_LOGO } from "@/components/marca/trazados-del-logo";

describe("LogoMarca (issue #224)", () => {
  it("es una imagen con nombre «Colportores» (alt) y no se deforma: el ancho sale de la proporción del archivo del manual", () => {
    render(<LogoMarca />);
    const logo = screen.getByRole("img", { name: NOMBRE_DEL_LOGO });
    expect(logo).toHaveAttribute("viewBox", VISTA_DEL_LOGO);
    expect(Number(logo.getAttribute("height"))).toBe(24);
    // 24 px de alto son ≈ 115 px de ancho (manual §7).
    expect(Number(logo.getAttribute("width"))).toBeCloseTo(115, 0);
    expect(Number(logo.getAttribute("width")) / Number(logo.getAttribute("height"))).toBeCloseTo(PROPORCION_DEL_LOGO, 2);
  });

  it("nunca baja del alto mínimo del manual (24 px), aunque se pida menos", () => {
    render(<LogoMarca alto={10} />);
    expect(screen.getByRole("img", { name: NOMBRE_DEL_LOGO })).toHaveAttribute("height", String(ALTO_MINIMO_DEL_LOGO));
  });

  it("escala en proporción para otros altos (acceso: 40 px)", () => {
    render(<LogoMarca alto={40} />);
    const logo = screen.getByRole("img", { name: NOMBRE_DEL_LOGO });
    expect(Number(logo.getAttribute("width")) / Number(logo.getAttribute("height"))).toBeCloseTo(PROPORCION_DEL_LOGO, 2);
  });

  it("dentro de un enlace con nombre propio, el SVG es decorativo (no se anuncia dos veces)", () => {
    const { container } = render(
      <a href="/inicio" aria-label="Colportores, ir al Inicio">
        <LogoMarca decorativo />
      </a>,
    );
    expect(screen.queryByRole("img")).toBeNull();
    expect(container.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByRole("link", { name: "Colportores, ir al Inicio" })).toBeInTheDocument();
  });

  it("sus colores salen de los tokens del logo, no de valores fijos ni de prefers-color-scheme (sigue al tema del panel)", () => {
    const { container } = render(<LogoMarca />);
    const svg = container.querySelector("svg")!;
    expect(svg.querySelector("style")).toBeNull();
    for (const parte of svg.querySelectorAll("path")) {
      expect(parte.getAttribute("fill")).toBeNull();
      expect(parte.getAttribute("class")).toMatch(/^fill-logo-(nombre|pin|papel)$/);
    }
    expect(svg.querySelectorAll(".fill-logo-nombre")).toHaveLength(2);
    expect(svg.querySelectorAll(".fill-logo-pin")).toHaveLength(1);
    expect(svg.querySelectorAll(".fill-logo-papel")).toHaveLength(1);
    expect(svg).not.toHaveClass("logo-sobre-oscuro");
  });

  it("sobre fondo oscuro (columna de marca del acceso) fuerza la versión oscura sin depender del tema", () => {
    render(<LogoMarca sobre="oscuro" />);
    expect(screen.getByRole("img", { name: NOMBRE_DEL_LOGO })).toHaveClass("logo-sobre-oscuro");
  });

  it("no agrega márgenes propios (la zona de respeto la deja quien lo pone) y no se achica dentro de un flex", () => {
    render(<LogoMarca className="lg:hidden" />);
    const logo = screen.getByRole("img", { name: NOMBRE_DEL_LOGO });
    expect(logo.getAttribute("class")).not.toMatch(/\b(m|mx|my|ml|mr|mt|mb|p|px|py)-/);
    expect(logo).toHaveClass("flex-none", "block", "lg:hidden");
  });

  it("pasa axe (nombre accesible, sin roles raros)", async () => {
    const { container } = render(<LogoMarca />);
    const r = await axe.run(container, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "best-practice"] }, rules: { "color-contrast": { enabled: false }, region: { enabled: false } } });
    expect(r.violations.map((v) => v.id)).toEqual([]);
  });
});
