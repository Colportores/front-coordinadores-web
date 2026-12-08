import { AuthApiError, type AuthError, type SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { cambiarContrasenaTemporalAccion } from "@/auth/acciones-contrasena-temporal";
import { CONFIG_PRUEBA } from "@/test/cookies-supabase";

const servidor = vi.hoisted(() => ({ cliente: null as unknown, falla: false }));
vi.mock("@/auth/supabase-servidor", () => ({
  crearSupabaseDeServidor: async () => {
    if (servidor.falla) throw new Error("sin configuración");
    return servidor.cliente;
  },
}));

const CLAVE = "Nueva-clave-1";

/** Un cliente de mentira: `getUser`, la lectura de `usuario` (`from…limit`) y `updateUser`. */
function conCuenta({
  usuario = { id: "u-1" } as { id: string } | null,
  marca = true as boolean | "falla",
  cambio = null as AuthError | null,
} = {}) {
  const updateUser = vi.fn(async () => ({ error: cambio }));
  const consulta = {
    select: () => consulta,
    eq: () => consulta,
    limit: async () => (marca === "falla" ? { data: null, error: { code: "XX000", message: "boom" } } : { data: [{ debe_cambiar_contrasena: marca }], error: null }),
  };
  const cliente = {
    auth: { getUser: async () => (usuario ? { data: { user: usuario }, error: null } : { data: { user: null }, error: new Error("sin sesión") }), updateUser },
    from: () => consulta,
  } as unknown as SupabaseClient;
  servidor.cliente = cliente;
  return { updateUser };
}

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", CONFIG_PRUEBA.url);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", CONFIG_PRUEBA.anonKey);
});

afterEach(() => {
  servidor.cliente = null;
  servidor.falla = false;
});

describe("cambiarContrasenaTemporalAccion (vista 43)", () => {
  it("con la marca puesta cambia la contraseña", async () => {
    const { updateUser } = conCuenta();
    expect(await cambiarContrasenaTemporalAccion(CLAVE)).toEqual({ tipo: "ok" });
    expect(updateUser).toHaveBeenCalledExactlyOnceWith({ password: CLAVE });
  });

  it("con la marca apagada (otra pestaña ya la cambió) no toca nada: «ya-cambiada»", async () => {
    const { updateUser } = conCuenta({ marca: false });
    expect(await cambiarContrasenaTemporalAccion(CLAVE)).toEqual({ tipo: "ya-cambiada" });
    expect(updateUser).not.toHaveBeenCalled();
  });

  it("lo que manda el navegador no se confía: algo que no es una contraseña válida no llega a Supabase", async () => {
    const { updateUser } = conCuenta();
    for (const malo of [undefined, null, 12, {}, "", "corta1A", "sinnumeroA", "sinmayuscula1"]) {
      expect(await cambiarContrasenaTemporalAccion(malo), String(malo)).toEqual({ tipo: "contrasena-debil" });
    }
    expect(await cambiarContrasenaTemporalAccion(`A1${"x".repeat(80)}`)).toEqual({ tipo: "contrasena-larga" });
    expect(updateUser).not.toHaveBeenCalled();
  });

  it("sin sesión: sesión vencida", async () => {
    const { updateUser } = conCuenta({ usuario: null });
    expect(await cambiarContrasenaTemporalAccion(CLAVE)).toEqual({ tipo: "sesion-vencida" });
    expect(updateUser).not.toHaveBeenCalled();
  });

  it("si no se puede saber si la marca está puesta, no cambia nada: «no disponible»", async () => {
    const { updateUser } = conCuenta({ marca: "falla" });
    expect(await cambiarContrasenaTemporalAccion(CLAVE)).toEqual({ tipo: "no-disponible" });
    expect(updateUser).not.toHaveBeenCalled();
  });

  it("traduce la respuesta de Auth: igual a la temporal es «misma-contrasena»", async () => {
    conCuenta({ cambio: new AuthApiError("same", 422, "same_password") });
    expect(await cambiarContrasenaTemporalAccion(CLAVE)).toEqual({ tipo: "misma-contrasena" });
  });

  it("sin las variables de Supabase no hay cuentas: «no disponible»; una falla del cliente tampoco rompe", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", undefined);
    expect(await cambiarContrasenaTemporalAccion(CLAVE)).toEqual({ tipo: "no-disponible" });
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", CONFIG_PRUEBA.url);
    servidor.falla = true;
    expect(await cambiarContrasenaTemporalAccion(CLAVE)).toEqual({ tipo: "no-disponible" });
  });
});
