"use server";

import { conTiempoMaximo, TIEMPO_MAXIMO_MS } from "@/auth/acceso";
import { modoDeAcceso } from "@/auth/modo";
import { crearSupabaseDeServidor } from "@/auth/supabase-servidor";
import { esVersionDeTerminos } from "@/auth/terminos";
import { causaDeFalla } from "@/datos/supabase/errores";

/**
 * Aceptar los Términos (HU-AUTH-012, vista 38 · T). Server action y no una llamada del navegador a Supabase por lo mismo que el
 * acceso: la sesión vive en una cookie `httpOnly`. Llama `aceptar_terminos(p_version)` (0182, 0211) con la versión que la
 * persona leyó, no con «la vigente»: si salió otra mientras leía, la base registra la que vio y la pantalla pide la nueva.
 *
 * Este módulo no entra al build exportado del sitio de prueba: solo la página `/terminos`, que ese build no tiene, lo importa.
 */
export type RespuestaDeAceptar =
  /** Quedó registrada (o ya lo estaba: repetirla no hace nada). */
  | { tipo: "ok"; version: string }
  /** La base no reconoce esa versión como publicada (`TC001`): salió otra o la pantalla quedó vieja. Hay que volver a pedirla. */
  | { tipo: "version-cambio" }
  /** La sesión venció o la cuenta ya no puede aceptar (`42501`): hay que entrar de nuevo. */
  | { tipo: "sesion-vencida" }
  /** No se pudo guardar y no es culpa de la cuenta (sin red del servidor, Supabase caído, configuración). */
  | { tipo: "no-disponible" };

export async function aceptarTerminosAccion(version: unknown): Promise<RespuestaDeAceptar> {
  // El argumento viene del navegador: solo vale una versión con la forma de las publicadas (`v1`, `v2`…).
  if (!esVersionDeTerminos(version)) return { tipo: "version-cambio" };
  if (modoDeAcceso() !== "activo") return { tipo: "no-disponible" };
  try {
    const supabase = await crearSupabaseDeServidor();
    const { error, status } = await conTiempoMaximo(
      Promise.resolve(supabase.rpc("aceptar_terminos", { p_version: version })),
      TIEMPO_MAXIMO_MS,
      null,
    ).then((respuesta) => respuesta ?? { error: { code: "" }, status: 0 });
    if (!error) return { tipo: "ok", version };
    if (error.code === "TC001") return { tipo: "version-cambio" };
    // `42501` también es «cuenta dada de baja» (0182): para el panel es lo mismo, la cuenta no puede seguir.
    if (error.code === "42501" || causaDeFalla({ estado: status, codigo: error.code ?? "" }) === "sesion-vencida") {
      return { tipo: "sesion-vencida" };
    }
    return { tipo: "no-disponible" };
  } catch {
    return { tipo: "no-disponible" };
  }
}
