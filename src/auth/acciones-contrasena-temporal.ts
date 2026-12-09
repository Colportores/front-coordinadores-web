"use server";

import { cambiarContrasenaTemporal, verificarContrasenaTemporal, type ResultadoDelCambio } from "@/auth/contrasena-temporal";
import { modoDeAcceso } from "@/auth/modo";
import { crearSupabaseDeServidor } from "@/auth/supabase-servidor";
import { reglasDeContrasena } from "@/features/acceso/validacion";

/**
 * Cambiar la contraseña temporal (vista 43, issue #259). Server action por lo mismo que el acceso: la sesión vive en una cookie
 * `httpOnly`. Solo cambia la contraseña de una cuenta que todavía tiene la marca `debe_cambiar_contrasena`: con la marca apagada
 * (otra pestaña ya la cambió) no toca nada y dice `ya-cambiada`, para que la pantalla siga a Inicio. La marca no se escribe acá: se
 * apaga sola en el servidor al cambiar la contraseña.
 *
 * Este módulo no entra al build exportado del sitio de prueba: solo la página `/cambiar-contrasena`, que ese build no tiene, lo importa.
 */
export type RespuestaDelCambio = ResultadoDelCambio | { tipo: "ya-cambiada" };

export async function cambiarContrasenaTemporalAccion(contrasena: unknown): Promise<RespuestaDelCambio> {
  // El argumento viene del navegador: se mira como lo que es.
  if (typeof contrasena !== "string") return { tipo: "contrasena-debil" };
  const reglas = reglasDeContrasena(contrasena);
  if (reglas.demasiadoLarga) return { tipo: "contrasena-larga" };
  if (!reglas.cumple) return { tipo: "contrasena-debil" };
  if (modoDeAcceso() !== "activo") return { tipo: "no-disponible" };
  try {
    const supabase = await crearSupabaseDeServidor();
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) return { tipo: "sesion-vencida" };
    const marca = await verificarContrasenaTemporal(supabase, data.user.id);
    if (marca.tipo === "no-disponible") return { tipo: "no-disponible" };
    if (marca.tipo === "al-dia") return { tipo: "ya-cambiada" };
    return await cambiarContrasenaTemporal(supabase, contrasena);
  } catch {
    return { tipo: "no-disponible" };
  }
}
