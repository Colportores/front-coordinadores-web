import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import SalirDeCambiarContrasenaPagina from "./page";

const navegacion = vi.hoisted(() => ({
  redirect: vi.fn((ruta: string) => {
    throw new Error(`REDIRECT:${ruta}`);
  }),
}));
vi.mock("next/navigation", () => ({ redirect: navegacion.redirect }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...resto }: React.ComponentProps<"a">) => (
    <a href={href} {...resto}>
      {children}
    </a>
  ),
}));
const acciones = vi.hoisted(() => ({ cerrarSesionAccion: vi.fn(async () => ({ tipo: "cerrada" })) }));
vi.mock("@/auth/acciones", () => acciones);

function prenderLogin() {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://proyecto.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "sb_publishable_prueba");
}

afterEach(() => {
  navegacion.redirect.mockClear();
  acciones.cerrarSesionAccion.mockClear();
});

describe("/cambiar-contrasena/salir", () => {
  it("con login cierra la sesión con la acción de siempre, sin preguntar", async () => {
    prenderLogin();
    render(await SalirDeCambiarContrasenaPagina());
    expect(screen.getByRole("heading", { level: 1, name: "Cerrando sesión…" })).toBeVisible();
    await waitFor(() => expect(acciones.cerrarSesionAccion).toHaveBeenCalledTimes(1));
  });

  it("sin variables de Supabase no hay sesión que cerrar: vuelve al inicio", async () => {
    await expect(SalirDeCambiarContrasenaPagina()).rejects.toThrow("REDIRECT:/inicio");
  });

  it("en el sitio de prueba explica que no hay inicio de sesión y no cierra nada", async () => {
    vi.stubEnv("NEXT_PUBLIC_DEPLOY_PAGES", "1");
    prenderLogin();
    render(await SalirDeCambiarContrasenaPagina());
    expect(screen.getByText("El sitio de prueba no tiene inicio de sesión.")).toBeVisible();
    expect(acciones.cerrarSesionAccion).not.toHaveBeenCalled();
  });
});
