import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import CambiarContrasenaPagina from "./page";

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
vi.mock("@/auth/acciones-contrasena-temporal", () => ({ cambiarContrasenaTemporalAccion: vi.fn() }));
const cuenta = vi.hoisted(() => ({ estado: { tipo: "pendiente" } as unknown }));
vi.mock("@/auth/contrasena-temporal-servidor", () => ({ estadoDeLaContrasena: async () => cuenta.estado }));

function prenderLogin() {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://proyecto.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "sb_publishable_prueba");
}

afterEach(() => {
  navegacion.redirect.mockClear();
  cuenta.estado = { tipo: "pendiente" };
});

describe("/cambiar-contrasena (vista 43)", () => {
  it("con la contraseña temporal sin cambiar muestra la pantalla obligatoria", async () => {
    prenderLogin();
    render(await CambiarContrasenaPagina());
    expect(screen.getByRole("heading", { level: 1, name: "Cambiá tu contraseña" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Cerrar sesión" })).toHaveAttribute("href", "/cambiar-contrasena/salir");
  });

  it("con la marca apagada no hay nada que hacer acá: va a Inicio", async () => {
    prenderLogin();
    cuenta.estado = { tipo: "al-dia" };
    await expect(CambiarContrasenaPagina()).rejects.toThrow("REDIRECT:/inicio");
  });

  it("sin sesión va a entrar; sin poder comprobar, a la pantalla de «no disponible»", async () => {
    prenderLogin();
    cuenta.estado = { tipo: "sin-sesion" };
    await expect(CambiarContrasenaPagina()).rejects.toThrow("REDIRECT:/acceso");
    cuenta.estado = { tipo: "no-disponible" };
    await expect(CambiarContrasenaPagina()).rejects.toThrow("REDIRECT:/acceso?motivo=no-disponible");
  });

  it("sin variables de Supabase el panel no tiene login ni cuentas: vuelve al inicio", async () => {
    await expect(CambiarContrasenaPagina()).rejects.toThrow("REDIRECT:/inicio");
  });

  it("en el sitio de prueba explica que no hay inicio de sesión", async () => {
    vi.stubEnv("NEXT_PUBLIC_DEPLOY_PAGES", "1");
    prenderLogin();
    render(await CambiarContrasenaPagina());
    expect(screen.getByText("El sitio de prueba no tiene inicio de sesión.")).toBeVisible();
  });
});
