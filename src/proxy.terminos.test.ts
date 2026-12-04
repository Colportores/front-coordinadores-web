import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { iniciarSesion } from "@/auth/acceso";
import { CABECERA_SIN_MARCO } from "@/auth/guarda";
import { crearSupabaseConCookies } from "@/auth/supabase-cookies";
import type { ResultadoTerminos } from "@/auth/terminos";
import { proxy } from "@/proxy";
import { CONFIG_PRUEBA, navegadorFalso, prenderSupabaseFalso, type NavegadorFalso } from "@/test/cookies-supabase";
import { fijarFlags } from "@/test/flags";

/** La lectura de lo que aceptó la cuenta todavía no existe (ver `src/auth/terminos.ts`): cada test dice qué contestaría. */
const terminos = vi.hoisted(() => ({ resultado: { tipo: "sin-lectura" } as unknown, llamadas: [] as string[] }));
vi.mock("@/auth/terminos", async (importar) => ({
  ...(await importar<object>()),
  verificarTerminos: async (_supabase: unknown, usuarioId: string) => {
    terminos.llamadas.push(usuarioId);
    return terminos.resultado as ResultadoTerminos;
  },
}));

function pedido(ruta: string, { cookies, metodo = "GET", cabeceras = {} }: { cookies?: NavegadorFalso; metodo?: string; cabeceras?: Record<string, string> } = {}) {
  const cookie = cookies ? [...cookies.cookies].map(([nombre, valor]) => `${nombre}=${valor}`).join("; ") : "";
  return new NextRequest(new URL(ruta, "http://localhost:3000"), { method: metodo, headers: { ...(cookie ? { cookie } : {}), ...cabeceras } });
}

async function conSesion(): Promise<NavegadorFalso> {
  prenderSupabaseFalso();
  const navegador = navegadorFalso();
  await iniciarSesion(crearSupabaseConCookies(CONFIG_PRUEBA, navegador), { correo: "coordinador@example.com", contrasena: "Clave-de-prueba1" });
  return navegador;
}

const pendientes = (version = "v2", primeraVez = false): ResultadoTerminos => ({ tipo: "pendientes", version, primeraVez });
const destino = (r: Response) => r.headers.get("location");

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", CONFIG_PRUEBA.url);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", CONFIG_PRUEBA.anonKey);
  fijarFlags({ modoDev: true });
  terminos.resultado = { tipo: "sin-lectura" };
  terminos.llamadas = [];
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("proxy: los Términos sin aceptar (HU-AUTH-012, vista 38 · T)", () => {
  it("con la cuenta al día el panel se abre como siempre", async () => {
    const cookies = await conSesion();
    terminos.resultado = { tipo: "aceptados" };
    const r = await proxy(pedido("/equipo", { cookies }));
    expect(r.headers.get("x-middleware-next")).toBe("1");
    expect(terminos.llamadas).toEqual(["u-1"]);
  });

  it("mientras el panel no pueda saber qué aceptó la cuenta no frena nada", async () => {
    const cookies = await conSesion();
    for (const ruta of ["/equipo", "/cuentas"]) {
      const r = await proxy(pedido(ruta, { cookies }));
      expect(r.headers.get("x-middleware-next"), ruta).toBe("1");
    }
  });

  it("navegar a una pantalla manda a /terminos, recordando adónde iba (sin el parámetro _rsc)", async () => {
    const cookies = await conSesion();
    terminos.resultado = pendientes();
    const r = await proxy(pedido("/equipo?q=ana&_rsc=abc", { cookies }));
    expect(r.status).toBe(307);
    expect(destino(r)).toBe("http://localhost:3000/terminos?siguiente=%2Fequipo%3Fq%3Dana");
  });

  it("el inicio no lleva `siguiente`: es el destino por defecto", async () => {
    const cookies = await conSesion();
    terminos.resultado = pendientes("v1", true);
    expect(destino(await proxy(pedido("/inicio", { cookies })))).toBe("http://localhost:3000/terminos");
  });

  it("una server action no empieza: 403 con la marca de la versión, para que el panel pida aceptar", async () => {
    const cookies = await conSesion();
    terminos.resultado = pendientes("v2");
    const r = await proxy(pedido("/cuentas", { cookies, metodo: "POST", cabeceras: { "next-action": "abc" } }));
    expect(r.status).toBe(403);
    expect(r.headers.get("content-type")).toBe("text/plain");
    expect(r.headers.get("x-panel-terminos")).toBe("panel-terminos:v2");
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.text()).toBe("panel-terminos:v2");
  });

  it("el payload de una pantalla (navegar sin recargar) tampoco: el navegador hace la carga completa y ahí se redirige", async () => {
    const cookies = await conSesion();
    terminos.resultado = pendientes();
    const r = await proxy(pedido("/reportes", { cookies, cabeceras: { rsc: "1" } }));
    expect(r.status).toBe(403);
    expect(r.headers.get("x-panel-terminos")).toBe("panel-terminos:v2");
  });

  it("`/terminos` y su `salir` quedan abiertos, sin marco, para aceptar o cerrar la sesión", async () => {
    const cookies = await conSesion();
    terminos.resultado = pendientes();
    for (const [ruta, metodo] of [
      ["/terminos", "GET"],
      ["/terminos?siguiente=%2Fequipo", "GET"],
      ["/terminos", "POST"],
      ["/terminos/salir", "POST"],
    ] as const) {
      const r = await proxy(pedido(ruta, { cookies, metodo, cabeceras: metodo === "POST" && ruta === "/terminos" ? { "next-action": "abc" } : {} }));
      expect(r.status, ruta).toBe(200);
      expect((r.headers.get("x-middleware-override-headers") ?? "").split(","), ruta).toContain(CABECERA_SIN_MARCO);
    }
    // Ni siquiera le pregunta a la base: la página mira por su cuenta.
    expect(terminos.llamadas).toEqual([]);
  });

  it("una cabecera de «sin marco» que mande el navegador no vale en el resto de las pantallas", async () => {
    const cookies = await conSesion();
    terminos.resultado = { tipo: "aceptados" };
    const r = await proxy(pedido("/equipo", { cookies, cabeceras: { [CABECERA_SIN_MARCO]: "1" } }));
    expect((r.headers.get("x-middleware-override-headers") ?? "").split(",")).not.toContain(CABECERA_SIN_MARCO);
  });

  it("si no se pudo saber qué aceptó la cuenta no se entra, pero no se la acusa: pantalla de «no disponible» o 503", async () => {
    const cookies = await conSesion();
    terminos.resultado = { tipo: "no-disponible" };
    const navegar = await proxy(pedido("/equipo", { cookies }));
    expect(destino(navegar)).toBe("http://localhost:3000/acceso?motivo=no-disponible");
    const accion = await proxy(pedido("/equipo", { cookies, metodo: "POST", cabeceras: { "next-action": "abc" } }));
    expect(accion.status).toBe(503);
  });

  it("sin sesión sigue mandando a la pantalla de acceso y no pregunta por los Términos", async () => {
    prenderSupabaseFalso();
    terminos.resultado = pendientes();
    const r = await proxy(pedido("/equipo"));
    expect(destino(r)).toBe("http://localhost:3000/acceso?siguiente=%2Fequipo");
    expect(terminos.llamadas).toEqual([]);
  });

  it("la pantalla de acceso no se frena por los Términos", async () => {
    const cookies = await conSesion();
    terminos.resultado = pendientes();
    const r = await proxy(pedido("/acceso?motivo=cerrada", { cookies }));
    expect(r.status).toBe(200);
    expect(terminos.llamadas).toEqual([]);
  });
});
