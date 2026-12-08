import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { cambiarContrasenaTemporalAccion } from "@/auth/acciones-contrasena-temporal";
import { CONFIG_PRUEBA } from "@/test/cookies-supabase";

/** QA del PR #261 (issue #259): los bordes de lo que acepta la server action (lo manda el navegador: no se confía). */

const servidor = vi.hoisted(() => ({ cliente: null as unknown }));
vi.mock("@/auth/supabase-servidor", () => ({ crearSupabaseDeServidor: async () => servidor.cliente }));

function conCuenta() {
  const updateUser = vi.fn(async () => ({ error: null }));
  const consulta = { select: () => consulta, eq: () => consulta, limit: async () => ({ data: [{ debe_cambiar_contrasena: true }], error: null }) };
  servidor.cliente = { auth: { getUser: async () => ({ data: { user: { id: "u-1" } }, error: null }), updateUser }, from: () => consulta } as unknown as SupabaseClient;
  return { updateUser };
}

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", CONFIG_PRUEBA.url);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", CONFIG_PRUEBA.anonKey);
});
afterEach(() => {
  servidor.cliente = null;
});

describe("cambiarContrasenaTemporalAccion: bordes de la contraseña", () => {
  it("72 bytes justos pasan y 73 son «contrasena-larga» (sin llamar a Supabase)", async () => {
    const { updateUser } = conCuenta();
    const justa = "Aa1" + "x".repeat(69);
    expect(new TextEncoder().encode(justa).length).toBe(72);
    expect(await cambiarContrasenaTemporalAccion(justa)).toEqual({ tipo: "ok" });
    updateUser.mockClear();
    expect(await cambiarContrasenaTemporalAccion(justa + "x")).toEqual({ tipo: "contrasena-larga" });
    expect(updateUser).not.toHaveBeenCalled();
  });

  it("emoji: cuentan por bytes para el tope pero por caracteres visibles para el mínimo", async () => {
    const { updateUser } = conCuenta();
    // 8 caracteres visibles (7 emoji + 1 letra no alcanzan mayúscula/número) → débil, no larga.
    expect(await cambiarContrasenaTemporalAccion("😀😀😀😀😀😀😀A")).toEqual({ tipo: "contrasena-debil" });
    // 19 emoji de 4 bytes = 76 bytes: demasiado larga aunque tenga mayúscula y número.
    expect(await cambiarContrasenaTemporalAccion("A1" + "😀".repeat(18))).toEqual({ tipo: "contrasena-larga" });
    expect(updateUser).not.toHaveBeenCalled();
  });

  it("un texto enorme (1 MB) se rechaza barato, sin tocar Supabase", async () => {
    const { updateUser } = conCuenta();
    expect(await cambiarContrasenaTemporalAccion("A1" + "x".repeat(1_000_000))).toEqual({ tipo: "contrasena-larga" });
    expect(updateUser).not.toHaveBeenCalled();
  });

  it("solo espacios, vacío y nulos no llegan a Supabase", async () => {
    const { updateUser } = conCuenta();
    for (const valor of ["", "        ", "\n\t\n\t\n\t\n\t", null, undefined, 12345678, { password: "Aa1aaaaa" }, ["Aa1aaaaa"]]) {
      expect(await cambiarContrasenaTemporalAccion(valor)).toEqual({ tipo: "contrasena-debil" });
    }
    expect(updateUser).not.toHaveBeenCalled();
  });

  it("una contraseña con espacios en los bordes se manda tal cual (no se recorta)", async () => {
    const { updateUser } = conCuenta();
    expect(await cambiarContrasenaTemporalAccion(" Nueva-clave-1 ")).toEqual({ tipo: "ok" });
    expect(updateUser).toHaveBeenCalledExactlyOnceWith({ password: " Nueva-clave-1 " });
  });
});
