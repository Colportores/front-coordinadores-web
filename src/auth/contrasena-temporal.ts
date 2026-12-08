import type { AuthError, SupabaseClient } from "@supabase/supabase-js";

import { conTiempoMaximo, TIEMPO_MAXIMO_MS } from "@/auth/acceso";
import { esRechazoPorLargo } from "@/auth/recuperacion";
import { reglasDeContrasena } from "@/features/acceso/validacion";

/**
 * Contraseña temporal del panel (vista 43, issue #259; backend-supabase#359, migración 0225).
 *
 * Las coordinadoras de producción entran la primera vez con una contraseña temporal común. Mientras `usuario.debe_cambiar_contrasena`
 * sea `true`, nada del panel se abre: el proxy manda a `/cambiar-contrasena`. La marca la enciende el servidor al crear la cuenta y
 * **se apaga sola, en el servidor**, cuando cambia `auth.users.encrypted_password` (trigger `on_auth_user_password_changed`): el
 * panel no la escribe nunca (un UPDATE de un cliente que no es ADMIN recibe 42501).
 *
 * - **Cómo se lee la marca.** Por la RPC `debe_cambiar_contrasena()` (backend-supabase#370, ADR-013: el panel nunca lee tablas). Devuelve
 *   un booleano de la fila `usuario` de quien llama; sin sesión falla. Decisión del orquestador (08/12, mapa §2: aplicar ADR-013).
 * - Una base que todavía no tiene la RPC (42883 / PGRST202) no tiene nada que pedir y el panel entra como siempre.
 * - Ante la duda no se entra (`no-disponible`), como con el rol y los Términos.
 */

export type ResultadoContrasenaTemporal =
  /** No hay nada que cambiar. */
  | { tipo: "al-dia" }
  /** La cuenta tiene una contraseña temporal: hay que cambiarla antes de seguir. */
  | { tipo: "pendiente" }
  /** No se pudo comprobar (sin red, Supabase caído): no se entra, pero tampoco se acusa a la cuenta. */
  | { tipo: "no-disponible" };

/** `true` si la cuenta debe cambiar la contraseña. Tira si no se pudo leer; `false` si la base no tiene la RPC. */
export type LectorDeLaMarca = (supabase: SupabaseClient, usuarioId: string) => Promise<boolean>;

/** `42883` (undefined_function) y `PGRST202` (PostgREST no la encuentra): una base sin la RPC de backend-supabase#370. */
const RPC_INEXISTENTE = new Set(["42883", "PGRST202"]);

export const leerMarca: LectorDeLaMarca = async (supabase) => {
  const { data, error } = await supabase.rpc("debe_cambiar_contrasena");
  if (error) {
    if (RPC_INEXISTENTE.has(error.code)) return false;
    throw new Error(error.message);
  }
  return data === true;
};

/** ¿La cuenta tiene que cambiar la contraseña? Lo pregunta la guarda de rutas (después de `verificarAcceso`) y la pantalla. */
export function verificarContrasenaTemporal(
  supabase: SupabaseClient,
  usuarioId: string,
  leer: LectorDeLaMarca = leerMarca,
  tiempoMaximoMs: number = TIEMPO_MAXIMO_MS,
): Promise<ResultadoContrasenaTemporal> {
  async function sinTope(): Promise<ResultadoContrasenaTemporal> {
    try {
      return (await leer(supabase, usuarioId)) ? { tipo: "pendiente" } : { tipo: "al-dia" };
    } catch {
      return { tipo: "no-disponible" };
    }
  }
  return conTiempoMaximo<ResultadoContrasenaTemporal>(sinTope(), tiempoMaximoMs, { tipo: "no-disponible" });
}

/**
 * Cómo se entera una pantalla de que el proxy frenó una acción porque la contraseña es temporal (mismo mecanismo que los Términos):
 * una respuesta 403 `text/plain` con esta marca.
 */
export const MARCA_DE_CONTRASENA_TEMPORAL = "panel-contrasena-temporal";

export type ResultadoDelCambio =
  | { tipo: "ok" }
  /** La contraseña nueva es igual a la actual (la temporal): Supabase la rechaza (`same_password`). */
  | { tipo: "misma-contrasena" }
  /** No cumple la política (largo, mayúscula, número): la pantalla ya lo avisa; esto es la red de seguridad del servidor. */
  | { tipo: "contrasena-debil" }
  /** Pasa del tope de 72 bytes en UTF-8 (HU-AUTH-001 «Topes de largo»). */
  | { tipo: "contrasena-larga" }
  /** No hay sesión o ya no vale: hay que entrar de nuevo. */
  | { tipo: "sesion-vencida" }
  | { tipo: "no-disponible" };

function resultadoDeError(error: AuthError): ResultadoDelCambio {
  if (error.code === "same_password") return { tipo: "misma-contrasena" };
  if (error.code === "weak_password") return { tipo: "contrasena-debil" };
  if (esRechazoPorLargo(error)) return { tipo: "contrasena-larga" };
  if (
    error.name === "AuthSessionMissingError" ||
    error.code === "session_not_found" ||
    error.code === "bad_jwt" ||
    error.code === "reauthentication_needed" ||
    error.status === 401 ||
    error.status === 403
  ) {
    return { tipo: "sesion-vencida" };
  }
  return { tipo: "no-disponible" };
}

/**
 * Cambia la contraseña de la sesión abierta. No cierra ninguna sesión: la persona sigue adentro y entra directo a Inicio. La marca
 * `debe_cambiar_contrasena` la apaga el servidor al cambiar el hash; acá no se escribe.
 */
export async function cambiarContrasenaTemporal(
  supabase: SupabaseClient,
  contrasena: string,
  tiempoMaximoMs: number = TIEMPO_MAXIMO_MS,
): Promise<ResultadoDelCambio> {
  const reglas = reglasDeContrasena(contrasena);
  if (reglas.demasiadoLarga) return { tipo: "contrasena-larga" };
  if (!reglas.cumple) return { tipo: "contrasena-debil" };
  const fallo: ResultadoDelCambio = { tipo: "no-disponible" };
  return conTiempoMaximo<ResultadoDelCambio>(
    (async () => {
      try {
        const { error } = await supabase.auth.updateUser({ password: contrasena });
        return error ? resultadoDeError(error) : { tipo: "ok" };
      } catch {
        return fallo;
      }
    })(),
    tiempoMaximoMs,
    fallo,
  );
}
