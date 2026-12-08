import { isAuthRetryableFetchError } from "@supabase/supabase-js";

import { verificarContrasenaTemporal, type LectorDeLaMarca } from "@/auth/contrasena-temporal";
import { crearSupabaseDeServidor } from "@/auth/supabase-servidor";

/**
 * Lo que necesita la página `/cambiar-contrasena` sobre la cuenta que la abre: si todavía tiene la contraseña temporal. Lo pregunta
 * la página en el servidor; no es una server action, así que el navegador no lo puede llamar.
 */
export type EstadoDeLaContrasena = { tipo: "pendiente" } | { tipo: "al-dia" } | { tipo: "no-disponible" } | { tipo: "sin-sesion" };

export async function estadoDeLaContrasena(leer?: LectorDeLaMarca): Promise<EstadoDeLaContrasena> {
  try {
    const supabase = await crearSupabaseDeServidor();
    const { data, error } = await supabase.auth.getUser();
    if (error && isAuthRetryableFetchError(error)) return { tipo: "no-disponible" };
    if (error || !data.user) return { tipo: "sin-sesion" };
    return await verificarContrasenaTemporal(supabase, data.user.id, leer);
  } catch {
    return { tipo: "no-disponible" };
  }
}
