import type { SupabaseClient } from "@supabase/supabase-js";

import { conTiempoMaximo, TIEMPO_MAXIMO_MS } from "@/auth/acceso";
import { RUTA_TERMINOS } from "@/auth/guarda";

/**
 * Aceptar los Términos y la Política de Privacidad en el panel (HU-AUTH-012, vista 38 · sección T, issue #146).
 *
 * Coordinadores y administradores aceptan el mismo documento que el colportor, al primer ingreso y con cada versión nueva. El
 * servidor no bloquea nada (migración 0182): pedir la aceptación antes de seguir es del panel. Este módulo es la parte sin
 * pantalla: qué versión rige, si la cuenta ya la aceptó y cómo se avisa de un pedido que el proxy frena por eso.
 *
 * - `terminos_version_vigente()` (0182) dice qué versión rige, como texto (`v1`).
 * - `aceptar_terminos(p_version)` (0182, 0211) la registra con la hora del servidor; repetirla no hace nada.
 * - **Saber si la cuenta ya la aceptó todavía no tiene una lectura que el panel pueda usar**: la base solo expone
 *   `consentimiento_terminos` como tabla (RLS «cada persona lee lo suyo») y ADR-013 no deja leer tablas desde los clientes.
 *   Hasta que exista esa lectura (una RPC; pendiente de #146) `leerAceptaciones` devuelve `null` y la guarda no frena nada.
 */

/**
 * Cierra la sesión de quien todavía no aceptó. Es una pantalla y no la server action de siempre porque mientras la aceptación
 * está pendiente el proxy frena toda server action (también la de cerrar sesión) salvo las que se piden desde `/terminos/**`:
 * la pantalla llama a `cerrarSesionAccion` desde ahí. Una ruta de tipo `route.ts` (POST) no sirve: el sitio de prueba, que es
 * un export estático, solo admite `GET` estáticos.
 */
export const RUTA_SALIR_DE_TERMINOS = `${RUTA_TERMINOS}/salir`;

/** Dónde se guarda, en la pestaña, que se acaba de aceptar: el panel lo muestra una vez («Aceptaste la versión v2…», 38T · 09). */
export const CLAVE_DE_ACEPTADA = "panel-terminos-aceptada";

/**
 * Cómo se entera una pantalla de que el proxy frenó una acción porque la versión vigente de los Términos no está aceptada
 * (mismo mecanismo que `sesion-vencida.ts`): una respuesta 403 `text/plain` con esta marca, y la cabecera de abajo.
 */
const PREFIJO_DE_MARCA = "panel-terminos:";
export const CABECERA_TERMINOS_PENDIENTES = "x-panel-terminos";

/** El cuerpo del rechazo del proxy: lleva la versión que falta aceptar, para que el aviso la nombre. */
export function marcaDeTerminosPendientes(version: string): string {
  return `${PREFIJO_DE_MARCA}${version}`;
}

/** La versión que falta aceptar si `texto` es la marca del proxy (cuerpo o cabecera); `null` si es otra cosa. */
export function versionDeLaMarca(texto: unknown): string | null {
  if (typeof texto !== "string" || !texto.startsWith(PREFIJO_DE_MARCA)) return null;
  const version = texto.slice(PREFIJO_DE_MARCA.length);
  return esVersionDeTerminos(version) ? version : null;
}

/** La versión que falta aceptar si el rechazo de una server action es el del proxy por Términos sin aceptar; `null` si es una caída u otra cosa. */
export function versionDelRechazoPorTerminos(error: unknown): string | null {
  return error instanceof Error ? versionDeLaMarca(error.message) : null;
}

const FORMA_DE_VERSION = /^v[1-9][0-9]{0,8}$/;

/** Una versión como las publica la base: `v1`, `v2`… (la misma forma que valida `aceptar_terminos`). */
export function esVersionDeTerminos(valor: unknown): valor is string {
  return typeof valor === "string" && FORMA_DE_VERSION.test(valor);
}

/** La página web de una versión (repo público `Colportores/terminos`, la misma que lee la app: HU-AUTH-001, decisión «Términos»). */
export function direccionDeTerminos(version: string): string {
  return `https://colportores.github.io/terminos/${version}/`;
}

export type ResultadoTerminos =
  /** La cuenta aceptó la versión vigente. */
  | { tipo: "aceptados" }
  /** Falta aceptar `version`. `primeraVez`: la cuenta no aceptó ninguna versión antes (38T · 01); si aceptó otra, es una versión nueva (38T · 03). */
  | { tipo: "pendientes"; version: string; primeraVez: boolean }
  /** La base todavía no ofrece cómo saber lo que aceptó la cuenta: no se frena nada. */
  | { tipo: "sin-lectura" }
  /** No se pudo comprobar (sin red, Supabase caído): no se entra, pero tampoco se acusa a la cuenta. */
  | { tipo: "no-disponible" };

/** La decisión sola: con la versión vigente y las que la cuenta aceptó, qué falta. */
export function decidirTerminos(vigente: string, aceptadas: readonly string[]): Extract<ResultadoTerminos, { tipo: "aceptados" | "pendientes" }> {
  if (aceptadas.includes(vigente)) return { tipo: "aceptados" };
  return { tipo: "pendientes", version: vigente, primeraVez: aceptadas.length === 0 };
}

/** Las versiones que aceptó la cuenta, o `null` si el panel todavía no tiene cómo leerlas (ver el comentario del módulo). */
export type LectorDeAceptaciones = (supabase: SupabaseClient, usuarioId: string) => Promise<readonly string[] | null>;

export const leerAceptaciones: LectorDeAceptaciones = async () => null;

/** La versión vigente, o `null` si la base no contestó algo que sirva. */
export async function leerVersionVigente(supabase: SupabaseClient): Promise<string | null> {
  try {
    const { data, error } = await supabase.rpc("terminos_version_vigente");
    if (error) return null;
    return esVersionDeTerminos(data) ? data : null;
  } catch {
    return null;
  }
}

/**
 * ¿La cuenta aceptó la versión vigente? Lo pregunta la guarda de rutas (después de `verificarAcceso`) y la pantalla de
 * aceptación. Ante la duda no se entra (`no-disponible`); sin lectura de lo aceptado (`sin-lectura`) no se frena nada.
 */
export function verificarTerminos(
  supabase: SupabaseClient,
  usuarioId: string,
  leer: LectorDeAceptaciones = leerAceptaciones,
  tiempoMaximoMs: number = TIEMPO_MAXIMO_MS,
): Promise<ResultadoTerminos> {
  async function sinTope(): Promise<ResultadoTerminos> {
    let aceptadas: readonly string[] | null;
    try {
      aceptadas = await leer(supabase, usuarioId);
    } catch {
      return { tipo: "no-disponible" };
    }
    if (aceptadas === null) return { tipo: "sin-lectura" };
    const vigente = await leerVersionVigente(supabase);
    return vigente === null ? { tipo: "no-disponible" } : decidirTerminos(vigente, aceptadas);
  }
  return conTiempoMaximo<ResultadoTerminos>(sinTope(), tiempoMaximoMs, { tipo: "no-disponible" });
}
