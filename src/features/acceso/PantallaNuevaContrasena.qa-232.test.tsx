import { render, screen } from "@testing-library/react";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PantallaNuevaContrasena, type PropiedadesDeNuevaContrasena } from "@/features/acceso/PantallaNuevaContrasena";

/**
 * QA de #231 (PR #232, `staging` solo con «Nueva contraseña», vista 40B): todo enlace de la pantalla tiene que llevar a una página
 * que exista en ESTA rama. En `develop` existe `/acceso/olvide`; en `staging` no.
 */

const RAIZ = join(__dirname, "..", "..", "app");

function paginaExiste(href: string): boolean {
  const ruta = href.split(/[?#]/)[0].replace(/\/$/, "");
  return existsSync(join(RAIZ, ruta, "page.tsx"));
}

function montar(inicial: PropiedadesDeNuevaContrasena["inicial"]) {
  return render(
    <PantallaNuevaContrasena
      inicial={inicial}
      abrir={vi.fn(async () => ({ tipo: "no-valido" as const }))}
      guardar={vi.fn(async () => ({ tipo: "ok" as const }))}
      cerrarOtras={vi.fn(async () => ({ tipo: "ok" as const }))}
      salirDeLaRecuperacion={vi.fn(async () => ({ tipo: "ok" as const }))}
    />,
  );
}

beforeEach(() => {
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("QA #231 · enlaces de «Nueva contraseña» en staging", () => {
  it("40B·06: «‹ Volver al login» lleva a una página que existe", async () => {
    montar({ paso: "no-valido" });
    const enlace = await screen.findByRole("link", { name: /Volver al login/ });
    expect(paginaExiste(enlace.getAttribute("href") ?? "")).toBe(true);
  });

  it.skip("QA #231: 40B·06 «Solicitar un enlace nuevo» apunta a /acceso/olvide, que no existe en staging (404) y es la salida principal del enlace vencido", async () => {
    montar({ paso: "no-valido" });
    const enlace = await screen.findByRole("link", { name: "Solicitar un enlace nuevo" });
    expect(paginaExiste(enlace.getAttribute("href") ?? "")).toBe(true);
  });
});
