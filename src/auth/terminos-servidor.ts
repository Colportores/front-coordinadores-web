import { isAuthRetryableFetchError } from "@supabase/supabase-js";

import { crearSupabaseDeServidor } from "@/auth/supabase-servidor";
import { verificarTerminos, type LectorDeAceptaciones, type ResultadoTerminos } from "@/auth/terminos";

/**
 * Lo que necesita la página de aceptación (`/terminos`) sobre la cuenta que la abre: si falta aceptar, qué versión y de quién
 * es la sesión. Lo pregunta la página en el servidor; no es una server action, así que el navegador no lo puede llamar.
 */
export type EstadoDeLaCuenta =
  | Extract<ResultadoTerminos, { tipo: "pendientes" }> & { correo: string | null }
  | Exclude<ResultadoTerminos, { tipo: "pendientes" }>
  | { tipo: "sin-sesion" };

export async function estadoDeLaCuenta(leer?: LectorDeAceptaciones): Promise<EstadoDeLaCuenta> {
  try {
    const supabase = await crearSupabaseDeServidor();
    const { data, error } = await supabase.auth.getUser();
    if (error && isAuthRetryableFetchError(error)) return { tipo: "no-disponible" };
    if (error || !data.user) return { tipo: "sin-sesion" };
    const resultado = await verificarTerminos(supabase, data.user.id, leer);
    return resultado.tipo === "pendientes" ? { ...resultado, correo: data.user.email ?? null } : resultado;
  } catch {
    return { tipo: "no-disponible" };
  }
}
