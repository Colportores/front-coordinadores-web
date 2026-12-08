import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { iniciarSesion } from "@/auth/acceso";
import { CABECERA_SIN_MARCO } from "@/auth/guarda";
import { crearSupabaseConCookies } from "@/auth/supabase-cookies";
import type { ResultadoTerminos } from "@/auth/terminos";
import { proxy } from "@/proxy";
import { CONFIG_PRUEBA, navegadorFalso, prenderSupabaseFalso, type NavegadorFalso } from "@/test/cookies-supabase";
import { fijarFlags } from "@/test/flags";
import { errorDePostgrest, json } from "@/test/supabase";

/** Los Términos no se leen todavía (ver `src/auth/terminos.ts`): cada test dice qué contestarían. */
const terminos = vi.hoisted(() => ({ resultado: { tipo: "aceptados" } as unknown, llamadas: 0 }));
vi.mock("@/auth/terminos", async (importar) => ({
  ...(await importar<object>()),
  verificarTerminos: async () => {
    terminos.llamadas += 1;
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
  await iniciarSesion(crearSupabaseConCookies(CONFIG_PRUEBA, navegador), { correo: "coordinadora@example.com", contrasena: "Clave-temporal-1" });
  return navegador;
}

const conMarca = (debe: boolean) => ({ marcaDeContrasena: () => json(debe) });
const destino = (r: Response) => r.headers.get("location");

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", CONFIG_PRUEBA.url);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", CONFIG_PRUEBA.anonKey);
  fijarFlags({ modoDev: true });
  terminos.resultado = { tipo: "aceptados" };
  terminos.llamadas = 0;
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("proxy: la contraseña temporal sin cambiar (vista 43, issue #259)", () => {
  it("con la marca apagada el panel se abre como siempre", async () => {
    const cookies = await conSesion();
    const { llamadas } = prenderSupabaseFalso(conMarca(false));
    const r = await proxy(pedido("/equipo", { cookies }));
    expect(r.headers.get("x-middleware-next")).toBe("1");
    const lectura = llamadas.find((l) => l.ruta === "/rest/v1/rpc/debe_cambiar_contrasena");
    expect(lectura?.metodo).toBe("POST");
    expect(lectura?.token).toBe("token-1");
  });

  it("navegar a cualquier pantalla del panel manda a «Cambiá tu contraseña», sin recordar adónde iba (al guardar entra a Inicio)", async () => {
    const cookies = await conSesion();
    prenderSupabaseFalso(conMarca(true));
    for (const ruta of ["/equipo", "/inicio", "/cuentas?x=1", "/", "/terminos"]) {
      const r = await proxy(pedido(ruta, { cookies }));
      expect(r.status, ruta).toBe(307);
      expect(destino(r), ruta).toBe("http://localhost:3000/cambiar-contrasena");
    }
  });

  it("va antes que los Términos: ni se pregunta por ellos", async () => {
    const cookies = await conSesion();
    prenderSupabaseFalso(conMarca(true));
    terminos.resultado = { tipo: "pendientes", version: "v2", primeraVez: false };
    const r = await proxy(pedido("/equipo", { cookies }));
    expect(destino(r)).toBe("http://localhost:3000/cambiar-contrasena");
    expect(terminos.llamadas).toBe(0);
  });

  it("una server action no empieza: 403 text/plain con la marca, sin tocar nada", async () => {
    const cookies = await conSesion();
    prenderSupabaseFalso(conMarca(true));
    const r = await proxy(pedido("/cuentas", { cookies, metodo: "POST", cabeceras: { "next-action": "abc" } }));
    expect(r.status).toBe(403);
    expect(r.headers.get("content-type")).toBe("text/plain");
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.text()).toBe("panel-contrasena-temporal");
  });

  it("el payload de una pantalla (navegar sin recargar) tampoco: 403, y el navegador hace la carga completa que redirige", async () => {
    const cookies = await conSesion();
    prenderSupabaseFalso(conMarca(true));
    const r = await proxy(pedido("/reportes", { cookies, cabeceras: { rsc: "1" } }));
    expect(r.status).toBe(403);
  });

  it("`/cambiar-contrasena` y su `salir` quedan abiertos, sin marco, y ni se lee la marca: la página mira por su cuenta", async () => {
    const cookies = await conSesion();
    const { llamadas } = prenderSupabaseFalso(conMarca(true));
    for (const [ruta, metodo] of [
      ["/cambiar-contrasena", "GET"],
      ["/cambiar-contrasena", "POST"],
      ["/cambiar-contrasena/salir", "GET"],
      ["/cambiar-contrasena/salir", "POST"],
    ] as const) {
      const r = await proxy(pedido(ruta, { cookies, metodo, cabeceras: metodo === "POST" ? { "next-action": "abc" } : {} }));
      expect(r.status, `${metodo} ${ruta}`).toBe(200);
      expect((r.headers.get("x-middleware-override-headers") ?? "").split(","), ruta).toContain(CABECERA_SIN_MARCO);
    }
    expect(llamadas.filter((l) => l.ruta === "/rest/v1/rpc/debe_cambiar_contrasena")).toEqual([]);
  });

  it("sin sesión sigue yendo a la pantalla de acceso: la marca no se lee", async () => {
    const { llamadas } = prenderSupabaseFalso(conMarca(true));
    const r = await proxy(pedido("/equipo"));
    expect(destino(r)).toBe("http://localhost:3000/acceso?siguiente=%2Fequipo");
    expect(llamadas.filter((l) => l.ruta === "/rest/v1/rpc/debe_cambiar_contrasena")).toEqual([]);
  });

  it("ante la duda no se entra: si no se puede leer la marca va a «no disponible» (o 503 si no es una navegación)", async () => {
    const cookies = await conSesion();
    prenderSupabaseFalso({ marcaDeContrasena: () => errorDePostgrest(500, "XX000", "boom") });
    const r = await proxy(pedido("/equipo", { cookies }));
    expect(destino(r)).toBe("http://localhost:3000/acceso?motivo=no-disponible");
    const accion = await proxy(pedido("/equipo", { cookies, metodo: "POST", cabeceras: { "next-action": "abc" } }));
    expect(accion.status).toBe(503);
  });

  it("una base que todavía no tiene la RPC (42883 o PGRST202) no frena a nadie", async () => {
    const cookies = await conSesion();
    for (const [estado, codigo] of [[404, "42883"], [404, "PGRST202"]] as const) {
      prenderSupabaseFalso({ marcaDeContrasena: () => errorDePostgrest(estado, codigo, "Could not find the function public.debe_cambiar_contrasena") });
      const r = await proxy(pedido("/equipo", { cookies }));
      expect(r.headers.get("x-middleware-next"), codigo).toBe("1");
    }
  });

  it("sin las variables de Supabase el panel es el de siempre: no hay cuentas ni marca", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", undefined);
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", undefined);
    const r = await proxy(pedido("/equipo"));
    expect(r.headers.get("x-middleware-next")).toBe("1");
  });
});
