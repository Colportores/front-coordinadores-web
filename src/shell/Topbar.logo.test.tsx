import { act, fireEvent, render, screen, within } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, describe, expect, it, vi } from "vitest";

import { RESUMEN_COORDINADOR_SIMULADO } from "@/datos/shell/simulado";
import { ProveedorModoDev } from "@/dev/ProveedorModoDev";
import { pestanasVisibles } from "@/shell/pestanas";
import { registrarFuente, reiniciarTrabajoPendiente } from "@/shell/trabajo-pendiente";
import { Topbar } from "@/shell/Topbar";
import { fijarFlags } from "@/test/flags";

/** Issue #224: el logo de la marca en el encabezado del panel (manual de marca v1.0). */

const navegacion = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => "/equipo", useRouter: () => ({ push: navegacion.push }) }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...resto }: React.ComponentProps<"a">) => (
    <a href={href} {...resto}>
      {children}
    </a>
  ),
}));

function montar() {
  fijarFlags({ modoDev: false });
  return render(
    <ProveedorModoDev activo={false}>
      <Topbar resumen={RESUMEN_COORDINADOR_SIMULADO} pestanas={pestanasVisibles()} />
    </ProveedorModoDev>,
  );
}

const enlaceDelLogo = () => within(screen.getByRole("banner")).getByRole("link", { name: "Colportores, ir al Inicio" });

afterEach(() => {
  reiniciarTrabajoPendiente();
  navegacion.push.mockReset();
});

describe("Topbar · logo de la marca (#224)", () => {
  it("el encabezado lleva el logo (SVG de 24 px de alto) dentro de un enlace a Inicio, y ya no el «UU» provisorio ni el texto «Colportaje»", () => {
    montar();
    const enlace = enlaceDelLogo();
    expect(enlace).toHaveAttribute("href", "/inicio");
    const svg = enlace.querySelector("svg")!;
    expect(svg).toHaveAttribute("height", "24");
    expect(svg).toHaveAttribute("aria-hidden", "true");
    expect(screen.queryByText("UU")).toBeNull();
    expect(screen.queryByText("Colportaje")).toBeNull();
    // La insignia, la navegación y el selector de campaña siguen donde estaban.
    expect(screen.getByText("COORDINADOR")).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Secciones del panel" })).toBeInTheDocument();
  });

  it("el enlace del logo se alcanza con Tab antes que las secciones y muestra el foco", () => {
    montar();
    const enlace = enlaceDelLogo();
    expect(enlace.className).toContain("focus-visible:ring-2");
    const orden = [...screen.getByRole("banner").querySelectorAll("a")];
    expect(orden[0]).toBe(enlace);
    enlace.focus();
    expect(enlace).toHaveFocus();
  });

  it("el logo no es un segundo «Inicio» para el menú: la navegación sigue con todas sus secciones", () => {
    montar();
    expect(within(screen.getByRole("navigation", { name: "Secciones del panel" })).getAllByRole("link")).toHaveLength(pestanasVisibles().length);
  });

  it("sin envíos pendientes el clic deja pasar la navegación del enlace (no la frena)", () => {
    montar();
    const alClic = fireEvent.click(enlaceDelLogo());
    // `fireEvent.click` devuelve false si alguien llamó a preventDefault.
    expect(alClic).toBe(true);
    expect(navegacion.push).not.toHaveBeenCalled();
  });

  it("con inscripciones por mandar, el logo espera igual que las pestañas: manda, y recién ahí va a Inicio (nunca se pierde una persona)", async () => {
    let pendiente = true;
    const confirmar = vi.fn(async () => {
      pendiente = false;
      return true;
    });
    const quitar = registrarFuente({ hayPorMandar: () => pendiente, confirmar });
    montar();

    let sinFrenar = true;
    await act(async () => {
      sinFrenar = fireEvent.click(enlaceDelLogo());
    });

    expect(sinFrenar).toBe(false);
    expect(confirmar).toHaveBeenCalledTimes(1);
    expect(navegacion.push).toHaveBeenCalledWith("/inicio");
    quitar();
  });

  it("si lo pendiente no salió, el logo no navega (se queda donde está)", async () => {
    const quitar = registrarFuente({ hayPorMandar: () => true, confirmar: async () => false });
    montar();

    await act(async () => {
      fireEvent.click(enlaceDelLogo());
    });

    expect(navegacion.push).not.toHaveBeenCalled();
    quitar();
  });

  it("un doble clic mientras espera no manda dos veces ni navega dos veces", async () => {
    let soltar!: (ok: boolean) => void;
    let pendiente = true;
    const confirmar = vi.fn(
      () =>
        new Promise<boolean>((resolver) => {
          soltar = (ok) => {
            pendiente = false;
            resolver(ok);
          };
        }),
    );
    const quitar = registrarFuente({ hayPorMandar: () => pendiente, confirmar });
    montar();

    await act(async () => {
      fireEvent.click(enlaceDelLogo());
      fireEvent.click(enlaceDelLogo());
    });
    expect(confirmar).toHaveBeenCalledTimes(1);
    await act(async () => soltar(true));
    expect(navegacion.push).toHaveBeenCalledTimes(1);
    quitar();
  });

  it("el clic con Ctrl abre otra pestaña del navegador y no pasa por la espera", () => {
    const quitar = registrarFuente({ hayPorMandar: () => true, confirmar: async () => true });
    montar();
    const sinFrenar = fireEvent.click(enlaceDelLogo(), { ctrlKey: true });
    expect(sinFrenar).toBe(true);
    quitar();
  });

  it("pasa axe: el enlace tiene nombre y no hay dos imágenes con el mismo nombre", async () => {
    const { container } = montar();
    const r = await axe.run(container, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa", "best-practice"] },
      rules: { "color-contrast": { enabled: false }, region: { enabled: false } },
    });
    expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html.slice(0, 60)).join(" | ")}`)).toEqual([]);
  });
});
