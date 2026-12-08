import { AuthApiError, AuthSessionMissingError, type AuthError, type SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";

import { cambiarContrasenaTemporal, leerMarca, verificarContrasenaTemporal } from "@/auth/contrasena-temporal";
import { crearSupabasePrueba, errorDePostgrest, json } from "@/test/supabase";

const CLAVE = "Nueva-clave-1";

describe("leerMarca (usuario.debe_cambiar_contrasena, migración 0225)", () => {
  it("lee la propia fila por su id y dice true cuando la cuenta debe cambiarla", async () => {
    const { supabase, llamadas } = crearSupabasePrueba(() => json([{ debe_cambiar_contrasena: true }]));
    expect(await leerMarca(supabase, "u-1")).toBe(true);
    expect(llamadas).toHaveLength(1);
    expect(llamadas[0].metodo).toBe("GET");
    expect(llamadas[0].ruta).toBe("/rest/v1/usuario");
    expect(llamadas[0].url.searchParams.get("select")).toBe("debe_cambiar_contrasena");
    expect(llamadas[0].url.searchParams.get("id")).toBe("eq.u-1");
  });

  it("false cuando la marca está apagada, cuando no hay fila y cuando viene otra cosa", async () => {
    for (const cuerpo of [[{ debe_cambiar_contrasena: false }], [], [{ debe_cambiar_contrasena: null }], [{ debe_cambiar_contrasena: "true" }]]) {
      const { supabase } = crearSupabasePrueba(() => json(cuerpo));
      expect(await leerMarca(supabase, "u-1"), JSON.stringify(cuerpo)).toBe(false);
    }
  });

  it("una base sin la migración 0225 (columna inexistente, 42703) no tiene nada que pedir", async () => {
    const { supabase } = crearSupabasePrueba(() => errorDePostgrest(400, "42703", "column usuario.debe_cambiar_contrasena does not exist"));
    expect(await leerMarca(supabase, "u-1")).toBe(false);
  });

  it("cualquier otro error tira: no se sabe qué dice la base", async () => {
    const { supabase } = crearSupabasePrueba(() => errorDePostgrest(500, "XX000", "boom"));
    await expect(leerMarca(supabase, "u-1")).rejects.toThrow("boom");
  });
});

describe("verificarContrasenaTemporal", () => {
  const supabase = crearSupabasePrueba(() => json([])).supabase;

  it("pendiente si la marca está puesta, al día si no", async () => {
    expect(await verificarContrasenaTemporal(supabase, "u-1", async () => true)).toEqual({ tipo: "pendiente" });
    expect(await verificarContrasenaTemporal(supabase, "u-1", async () => false)).toEqual({ tipo: "al-dia" });
  });

  it("ante la duda no se entra: una lectura que falla o que no contesta a tiempo es «no disponible»", async () => {
    expect(
      await verificarContrasenaTemporal(supabase, "u-1", async () => {
        throw new Error("sin red");
      }),
    ).toEqual({ tipo: "no-disponible" });
    expect(await verificarContrasenaTemporal(supabase, "u-1", () => new Promise<boolean>(() => {}), 20)).toEqual({ tipo: "no-disponible" });
  });
});

describe("cambiarContrasenaTemporal", () => {
  function conUpdateUser(respuesta: () => Promise<{ error: AuthError | null }>) {
    const updateUser = vi.fn(respuesta);
    const supabase = { auth: { updateUser, signOut: vi.fn() } } as unknown as SupabaseClient;
    return { supabase, updateUser, signOut: (supabase.auth as unknown as { signOut: ReturnType<typeof vi.fn> }).signOut };
  }

  it("cambia la contraseña de la sesión abierta y nada más: no cierra sesiones ni escribe la marca", async () => {
    const { supabase, updateUser, signOut } = conUpdateUser(async () => ({ error: null }));
    expect(await cambiarContrasenaTemporal(supabase, CLAVE)).toEqual({ tipo: "ok" });
    expect(updateUser).toHaveBeenCalledExactlyOnceWith({ password: CLAVE });
    expect(signOut).not.toHaveBeenCalled();
  });

  it("lo que dice el servidor de Auth se traduce: igual a la actual, débil, larga, sin sesión, caída", async () => {
    const casos: Array<[AuthError, string]> = [
      [new AuthApiError("New password should be different from the old password.", 422, "same_password"), "misma-contrasena"],
      [new AuthApiError("Password should be at least 8 characters", 422, "weak_password"), "contrasena-debil"],
      [new AuthApiError("Password cannot be longer than 72 characters", 400, "validation_failed"), "contrasena-larga"],
      [new AuthApiError("invalid JWT", 401, "bad_jwt"), "sesion-vencida"],
      [new AuthApiError("Session not found", 403, "session_not_found"), "sesion-vencida"],
      [new AuthApiError("Reauthentication needed", 400, "reauthentication_needed"), "sesion-vencida"],
      [new AuthSessionMissingError(), "sesion-vencida"],
      [new AuthApiError("boom", 500, "unexpected_failure"), "no-disponible"],
    ];
    for (const [error, esperado] of casos) {
      const { supabase } = conUpdateUser(async () => ({ error }));
      expect(await cambiarContrasenaTemporal(supabase, CLAVE), esperado).toEqual({ tipo: esperado });
    }
  });

  it("una llamada que tira o que no contesta a tiempo es «no disponible»", async () => {
    const tira = conUpdateUser(async () => {
      throw new Error("sin red");
    });
    expect(await cambiarContrasenaTemporal(tira.supabase, CLAVE)).toEqual({ tipo: "no-disponible" });
    const cuelga = conUpdateUser(() => new Promise<{ error: AuthError | null }>(() => {}));
    expect(await cambiarContrasenaTemporal(cuelga.supabase, CLAVE, 20)).toEqual({ tipo: "no-disponible" });
  });

  it("no llega al servidor con una contraseña que no cumple o que pasa de 72 bytes", async () => {
    const { supabase, updateUser } = conUpdateUser(async () => ({ error: null }));
    expect(await cambiarContrasenaTemporal(supabase, "corta1A")).toEqual({ tipo: "contrasena-debil" });
    expect(await cambiarContrasenaTemporal(supabase, "sinnumeroA")).toEqual({ tipo: "contrasena-debil" });
    expect(await cambiarContrasenaTemporal(supabase, `A1${"x".repeat(80)}`)).toEqual({ tipo: "contrasena-larga" });
    expect(updateUser).not.toHaveBeenCalled();
  });
});
