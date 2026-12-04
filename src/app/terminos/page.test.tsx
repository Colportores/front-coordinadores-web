import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import TerminosPagina from "./page";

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
vi.mock("@/auth/acciones-terminos", () => ({ aceptarTerminosAccion: vi.fn() }));
const cuenta = vi.hoisted(() => ({ estado: { tipo: "sin-lectura" } as unknown }));
vi.mock("@/auth/terminos-servidor", () => ({ estadoDeLaCuenta: async () => cuenta.estado }));

function prenderLogin() {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://proyecto.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "sb_publishable_prueba");
}

const consulta = (siguiente?: string) => ({ searchParams: Promise.resolve(siguiente === undefined ? {} : { siguiente }) }) as PageProps<"/terminos">;

afterEach(() => {
  navegacion.redirect.mockClear();
  cuenta.estado = { tipo: "sin-lectura" };
});

describe("/terminos (vista 38 · T)", () => {
  it("primer ingreso: pide aceptar la versión vigente", async () => {
    prenderLogin();
    cuenta.estado = { tipo: "pendientes", version: "v1", primeraVez: true, correo: "marta@correo.com" };
    render(await TerminosPagina(consulta("/equipo")));
    expect(screen.getByRole("heading", { level: 1, name: "Antes de entrar, aceptá los Términos" })).toBeVisible();
    expect(screen.getByText("Entraste como marta@correo.com")).toBeVisible();
  });

  it("versión nueva: dice que hay una versión nueva", async () => {
    prenderLogin();
    cuenta.estado = { tipo: "pendientes", version: "v2", primeraVez: false, correo: null };
    render(await TerminosPagina(consulta()));
    expect(screen.getByRole("heading", { level: 1, name: "Hay una versión nueva de los Términos" })).toBeVisible();
    expect(screen.getByLabelText(/\(v2\)\.$/)).toBeVisible();
  });

  it("si la cuenta ya aceptó (o el panel no sabe qué aceptó) no hay nada que hacer: sigue adonde iba", async () => {
    prenderLogin();
    for (const tipo of ["aceptados", "sin-lectura"]) {
      cuenta.estado = { tipo };
      await expect(TerminosPagina(consulta("/equipo"))).rejects.toThrow("REDIRECT:/equipo");
    }
  });

  it("el destino no se confía: algo que no es una ruta del panel vuelve al inicio", async () => {
    prenderLogin();
    cuenta.estado = { tipo: "aceptados" };
    await expect(TerminosPagina(consulta("https://sitio.malo"))).rejects.toThrow("REDIRECT:/inicio");
    await expect(TerminosPagina(consulta("/terminos"))).rejects.toThrow("REDIRECT:/inicio");
  });

  it("sin sesión va a entrar; sin poder comprobar, a la pantalla de «no disponible»", async () => {
    prenderLogin();
    cuenta.estado = { tipo: "sin-sesion" };
    await expect(TerminosPagina(consulta("/equipo"))).rejects.toThrow("REDIRECT:/acceso?siguiente=%2Fequipo");
    cuenta.estado = { tipo: "no-disponible" };
    await expect(TerminosPagina(consulta("/equipo"))).rejects.toThrow("REDIRECT:/acceso?motivo=no-disponible&siguiente=%2Fequipo");
  });

  it("sin variables de Supabase no hay cuentas que acepten nada: vuelve al inicio", async () => {
    await expect(TerminosPagina(consulta())).rejects.toThrow("REDIRECT:/inicio");
  });

  it("en el sitio de prueba explica que no hay inicio de sesión, sin pantalla de aceptación", async () => {
    vi.stubEnv("NEXT_PUBLIC_DEPLOY_PAGES", "1");
    prenderLogin();
    render(await TerminosPagina(consulta()));
    expect(screen.getByText("El sitio de prueba no tiene inicio de sesión.")).toBeVisible();
    expect(screen.queryByRole("checkbox")).toBeNull();
  });
});
