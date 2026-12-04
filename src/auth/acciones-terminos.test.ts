import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { aceptarTerminosAccion } from "@/auth/acciones-terminos";
import { CONFIG_PRUEBA } from "@/test/cookies-supabase";
import { crearSupabasePrueba, errorDePostgrest, json, type LlamadaFalsa } from "@/test/supabase";

const servidor = vi.hoisted(() => ({ cliente: null as unknown }));
vi.mock("@/auth/supabase-servidor", () => ({ crearSupabaseDeServidor: async () => servidor.cliente }));

function conBase(responder: (llamada: LlamadaFalsa) => Response | Promise<Response>) {
  const prueba = crearSupabasePrueba(responder);
  servidor.cliente = prueba.supabase;
  return prueba;
}

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", CONFIG_PRUEBA.url);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", CONFIG_PRUEBA.anonKey);
});

afterEach(() => {
  servidor.cliente = null;
});

describe("aceptarTerminosAccion (HU-AUTH-012)", () => {
  it("acepta la versión que la persona leyó, no «la vigente»", async () => {
    const { llamadas } = conBase(() => json([{ version: "v2", aceptado_en: "2026-12-04T10:00:00Z", ya_estaba: false }]));
    expect(await aceptarTerminosAccion("v2")).toEqual({ tipo: "ok", version: "v2" });
    expect(llamadas.map((l) => [l.ruta, l.cuerpo])).toEqual([["/rest/v1/rpc/aceptar_terminos", { p_version: "v2" }]]);
  });

  it("aceptarla de nuevo (la base dice que ya estaba) es lo mismo: quedó aceptada", async () => {
    conBase(() => json([{ version: "v1", aceptado_en: "2026-12-01T10:00:00Z", ya_estaba: true }]));
    expect(await aceptarTerminosAccion("v1")).toEqual({ tipo: "ok", version: "v1" });
  });

  it("lo que manda el navegador no se confía: algo que no es una versión no llega a la base", async () => {
    const { llamadas } = conBase(() => json([]));
    for (const malo of [undefined, null, 2, "", "v0", "v1; drop", "../v1", {}]) {
      expect(await aceptarTerminosAccion(malo), String(malo)).toEqual({ tipo: "version-cambio" });
    }
    expect(llamadas).toEqual([]);
  });

  it("una versión que la base no reconoce como publicada (TC001) pide volver a leer la vigente", async () => {
    conBase(() => errorDePostgrest(400, "TC001", "La versión no es una versión publicada"));
    expect(await aceptarTerminosAccion("v9")).toEqual({ tipo: "version-cambio" });
  });

  it("sin sesión o con la cuenta dada de baja (42501) hay que entrar de nuevo", async () => {
    conBase(() => errorDePostgrest(403, "42501", "Entrá con tu cuenta para aceptar los Términos"));
    expect(await aceptarTerminosAccion("v1")).toEqual({ tipo: "sesion-vencida" });
  });

  it("un token que la base no acepta también es sesión vencida", async () => {
    conBase(() => errorDePostgrest(401, "PGRST301", "JWT expired"));
    expect(await aceptarTerminosAccion("v1")).toEqual({ tipo: "sesion-vencida" });
  });

  it("una caída de la base o de la red no es culpa de la cuenta: «no disponible», para reintentar", async () => {
    conBase(() => errorDePostgrest(503, "PGRST000", "no disponible"));
    expect(await aceptarTerminosAccion("v1")).toEqual({ tipo: "no-disponible" });
    conBase(() => {
      throw new TypeError("Failed to fetch");
    });
    expect(await aceptarTerminosAccion("v1")).toEqual({ tipo: "no-disponible" });
  });

  it("sin login configurado no hay cuentas que acepten nada", async () => {
    vi.unstubAllEnvs();
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");
    const { llamadas } = conBase(() => json([]));
    expect(await aceptarTerminosAccion("v1")).toEqual({ tipo: "no-disponible" });
    expect(llamadas).toEqual([]);
  });
});
