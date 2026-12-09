import { NextResponse, type NextRequest } from "next/server";

import { verificarAcceso, type ResultadoAcceso } from "@/auth/acceso";
import { CABECERA_SIN_MARCO, decidirGuarda, destinoSeguro, RUTA_ACCESO, RUTA_CAMBIAR_CONTRASENA, RUTA_TERMINOS, rutaDeAcceso, rutaDeTerminos, type MotivoDeAcceso } from "@/auth/guarda";
import { MARCA_DE_CONTRASENA_TEMPORAL, verificarContrasenaTemporal } from "@/auth/contrasena-temporal";
import { modoDeAcceso } from "@/auth/modo";
import { marcaDeRechazo, type MotivoDeRechazo } from "@/auth/sesion-vencida";
import { crearSupabaseDeProxy } from "@/auth/supabase-proxy";
import { CABECERA_TERMINOS_PENDIENTES, marcaDeTerminosPendientes, verificarTerminos } from "@/auth/terminos";
import { pestanaVisible, type Pestana } from "@/config/flags";
import { pedidosDeStockAbiertos } from "@/datos/stock/pedidos/conexion";
import { configPublicaSupabase } from "@/datos/supabase/config-publica";

/** Ruta que no existe: reescribir hacia ella devuelve la página 404 del panel. */
export const RUTA_NO_DISPONIBLE = "/_pestana-no-disponible";

const PESTANAS_CON_FLAG: readonly Pestana[] = ["stock", "cuentas"];

function pestanaDeRuta(ruta: string): Pestana | undefined {
  return PESTANAS_CON_FLAG.find((p) => ruta === `/${p}` || ruta.startsWith(`/${p}/`) || ruta.startsWith(`/${p}.`));
}

const RUTA_PEDIDOS_DE_STOCK = "/stock/pedidos";

/** `/stock/pedidos` y lo que cuelga de ella (también donde se llaman sus server actions). */
function esPedidosDeStock(ruta: string): boolean {
  return ruta === RUTA_PEDIDOS_DE_STOCK || ruta.startsWith(`${RUTA_PEDIDOS_DE_STOCK}/`);
}

/**
 * Pestañas con flag apagado (Stock y Cuentas en staging y producción): la
 * petición se corta ANTES de renderizar. Un `notFound()` en el layout no
 * alcanza, porque en el App Router layout y page se renderizan en paralelo y
 * el payload RSC igual llevaría el árbol de la página.
 */
function cortarPestanaSinFlag(request: NextRequest, cabeceras?: Headers): NextResponse | null {
  const pestana = pestanaDeRuta(request.nextUrl.pathname);
  if (!pestana || pestanaVisible(pestana)) return null;
  // «Pedidos y transferencias» (vista 35) está conectada y se abre aunque Stock esté oculta (#270); el resto de Stock sigue cortado.
  if (pestana === "stock" && esPedidosDeStock(request.nextUrl.pathname) && pedidosDeStockAbiertos()) return null;
  return NextResponse.rewrite(new URL(RUTA_NO_DISPONIBLE, request.url), cabeceras ? { request: { headers: cabeceras } } : undefined);
}

function esPantallaDeAcceso(ruta: string): boolean {
  return ruta === RUTA_ACCESO || ruta.startsWith(`${RUTA_ACCESO}/`);
}

/** `/acceso` a secas (con o sin barra al final), no sus pantallas hijas. */
function esLaPantallaDeAcceso(ruta: string): boolean {
  return ruta === RUTA_ACCESO || ruta === `${RUTA_ACCESO}/`;
}

/** La pantalla de aceptación de los Términos y su `salir`: se muestran con la cuenta sin aceptar, sin marco. */
function esPantallaDeTerminos(ruta: string): boolean {
  return ruta === RUTA_TERMINOS || ruta.startsWith(`${RUTA_TERMINOS}/`);
}

/** La pantalla «Cambiá tu contraseña» y su `salir`: se muestran con la contraseña temporal sin cambiar, sin marco (vista 43). */
function esPantallaDeContrasenaTemporal(ruta: string): boolean {
  return ruta === RUTA_CAMBIAR_CONTRASENA || ruta.startsWith(`${RUTA_CAMBIAR_CONTRASENA}/`);
}

/** Dónde estaba la persona, para volver ahí después de entrar. Sin `_rsc`: es el parámetro con que el navegador pide el payload. */
function destinoDelPedido(request: NextRequest): string {
  const consulta = new URLSearchParams(request.nextUrl.search);
  consulta.delete("_rsc");
  const texto = consulta.toString();
  return destinoSeguro(`${request.nextUrl.pathname}${texto ? `?${texto}` : ""}`);
}

/** Una llamada a una server action (un POST a la ruta donde se usa) o cualquier pedido que no es navegar: no se redirige, se rechaza. */
function noEsNavegacion(request: NextRequest): boolean {
  return (request.method !== "GET" && request.method !== "HEAD") || request.headers.has("next-action");
}

function aLaPantallaDeAcceso(request: NextRequest, motivo: MotivoDeAcceso | null, conDestino: boolean): NextResponse {
  const ruta = rutaDeAcceso(motivo, conDestino ? destinoDelPedido(request) : undefined);
  return NextResponse.redirect(new URL(ruta, request.nextUrl.origin));
}

/** El rechazo de lo que no se puede redirigir: 401 si la persona tiene que volver a entrar, 503 si el panel no está disponible. */
function rechazar(resultado: ResultadoAcceso["tipo"] | "mal-configurado"): NextResponse {
  const noDisponible = resultado === "no-disponible" || resultado === "mal-configurado";
  if (noDisponible) return new NextResponse(null, { status: 503, headers: { "Cache-Control": "no-store" } });
  // Next solo deja pasar el texto de un rechazo si la respuesta es exactamente `text/plain`: la marca le dice a la pantalla *por qué*
  // (issue #41, P3) y no una caída; con el motivo, la pantalla de acceso explica el resto con su texto.
  const motivo: MotivoDeRechazo = resultado === "sin-acceso" ? "sin-acceso" : resultado === "suspendida" ? "suspendida" : "vencida";
  return new NextResponse(marcaDeRechazo(motivo), { status: 401, headers: { "Cache-Control": "no-store", "Content-Type": "text/plain" } });
}

/**
 * El rechazo de lo que no se puede redirigir cuando falta aceptar los Términos (HU-AUTH-012): 403 con una marca `text/plain` que
 * lleva la versión, para que el marco del panel avise y pida aceptarla (vista 38 · T · 08). `Cache-Control: no-store` y la misma
 * marca en una cabecera, que el marco lee sin tocar el cuerpo.
 */
function rechazarPorTerminos(version: string): NextResponse {
  const marca = marcaDeTerminosPendientes(version);
  return new NextResponse(marca, {
    status: 403,
    headers: { "Cache-Control": "no-store", "Content-Type": "text/plain", [CABECERA_TERMINOS_PENDIENTES]: marca },
  });
}

/**
 * El rechazo de lo que no se puede redirigir cuando la cuenta tiene una contraseña temporal sin cambiar (vista 43): 403 con una
 * marca `text/plain`. Lo que ya estaba en curso termina, lo nuevo no empieza.
 */
function rechazarPorContrasenaTemporal(): NextResponse {
  return new NextResponse(MARCA_DE_CONTRASENA_TEMPORAL, { status: 403, headers: { "Cache-Control": "no-store", "Content-Type": "text/plain" } });
}

/** El navegador pide el payload de una pantalla (navegar sin recargar), no el documento. */
function esPedidoRsc(request: NextRequest): boolean {
  return request.headers.has("rsc");
}

/**
 * El proxy del panel. Hace tres cosas, en este orden:
 *
 * 1. **La guarda de rutas** (issue #18, decisión «Sesión panel»): antes de renderizar cualquier pantalla renueva la sesión de
 *    la cookie y comprueba con la base que la cuenta tenga el rol `COORDINADOR` vigente (`verificarAcceso`); si no, manda a la
 *    pantalla de acceso (`/acceso`, vista 38). Solo corre con las variables públicas de Supabase (`modoDeAcceso`): sin ellas
 *    el panel es el de siempre, sin login. Un panel mal configurado se bloquea, nunca deja pasar.
 * 2. **La contraseña temporal** (vista 43, issue #259): con la sesión buena, si la cuenta tiene `debe_cambiar_contrasena`, nada del panel
 *    se abre (tampoco los Términos): la navegación va a `/cambiar-contrasena` y lo que no se puede redirigir se rechaza con 403.
 *    `/cambiar-contrasena` y su `salir` quedan abiertos. Una falla al leer la marca no deja entrar (`no-disponible`).
 * 3. **Los Términos** (HU-AUTH-012, vista 38 · T): con la sesión buena, si la cuenta no aceptó la versión vigente, nada del panel se
 *    abre: la navegación va a `/terminos` (con adónde volver), y lo que no se puede redirigir (una server action, el payload de
 *    una pantalla) se rechaza con 403 y la marca de `rechazarPorTerminos`. «Bloquear o perder»: lo que ya estaba en curso termina,
 *    lo nuevo no empieza. `/terminos` y `/terminos/salir` quedan abiertos (aceptar y cerrar la sesión). Mientras el panel no pueda
 *    saber qué aceptó la cuenta (`verificarTerminos` → `sin-lectura`) no se frena nada.
 * 4. **Las pestañas con flag apagado** (Stock y Cuentas en staging y producción), ver `cortarPestanaSinFlag`.
 *
 * Lo que se llama desde una server action y no pasa la guarda se rechaza con 401 o 503 en vez de redirigir: el navegador espera
 * la respuesta de la acción, no una página. Cada server action además habla con la RLS de la base con el JWT de quien la llama,
 * que es la autoridad: el proxy solo decide qué pantalla se pinta.
 */
export async function proxy(request: NextRequest) {
  const modo = modoDeAcceso();
  if (modo === "apagado") return cortarPestanaSinFlag(request) ?? NextResponse.next();

  const enAcceso = esPantallaDeAcceso(request.nextUrl.pathname);

  if (modo === "mal-configurado") {
    if (enAcceso) return paraAcceso(request.headers);
    return noEsNavegacion(request) ? rechazar("mal-configurado") : aLaPantallaDeAcceso(request, "no-disponible", false);
  }

  const config = configPublicaSupabase();
  if (!config) return noEsNavegacion(request) ? rechazar("mal-configurado") : aLaPantallaDeAcceso(request, "no-disponible", false);
  const { supabase, aplicar } = crearSupabaseDeProxy(request, config);

  if (enAcceso) {
    // Quien ya tiene una sesión buena y abre la pantalla de acceso sin un motivo, no tiene nada que hacer ahí. Con motivo
    // (sin acceso, no disponible, cerrada…) la pantalla se muestra tal cual: es justamente la respuesta a lo que pasó.
    // Solo la pantalla de acceso en sí: las de recuperar la contraseña (`/acceso/olvide`, `/acceso/nueva-contrasena`) se muestran
    // con la sesión que sea, porque abrir el enlace del correo deja una sesión de recuperación abierta y esa es justo la que
    // tiene que ver «Nueva contraseña» (issue #111).
    if (esLaPantallaDeAcceso(request.nextUrl.pathname) && !noEsNavegacion(request) && !request.nextUrl.searchParams.has("motivo")) {
      const resultado = await verificarAcceso(supabase);
      if (resultado.tipo === "ok") {
        return aplicar(NextResponse.redirect(new URL(destinoSeguro(request.nextUrl.searchParams.get("siguiente")), request.nextUrl.origin)));
      }
    }
    return aplicar(paraAcceso(request.headers));
  }

  const resultado = await verificarAcceso(supabase);
  const decision = decidirGuarda(resultado);
  if (decision.tipo === "a-acceso") {
    if (noEsNavegacion(request)) return aplicar(rechazar(resultado.tipo));
    // «Sin acceso» y «Cuenta suspendida» no vuelven a la pantalla de antes: la cuenta no sirve para el panel.
    return aplicar(aLaPantallaDeAcceso(request, decision.motivo, decision.motivo !== "sin-acceso" && decision.motivo !== "suspendida"));
  }

  if (resultado.tipo === "ok") {
    // La contraseña temporal va antes que todo (vista 43, issue #259): «Cambiá tu contraseña» y su `salir` se abren siempre (la página
    // mira por su cuenta si hace falta), sin marco; con la marca puesta, nada más del panel se abre, ni siquiera los Términos.
    if (esPantallaDeContrasenaTemporal(request.nextUrl.pathname)) return aplicar(paraAcceso(request.headers));

    const contrasena = await verificarContrasenaTemporal(supabase, resultado.usuarioId);
    if (contrasena.tipo === "no-disponible") {
      // No se pudo saber si debe cambiarla: no se entra, pero tampoco se acusa a la cuenta (misma regla que el acceso).
      return noEsNavegacion(request) ? aplicar(rechazar("no-disponible")) : aplicar(aLaPantallaDeAcceso(request, "no-disponible", false));
    }
    if (contrasena.tipo === "pendiente") {
      if (noEsNavegacion(request) || esPedidoRsc(request)) return aplicar(rechazarPorContrasenaTemporal());
      return aplicar(NextResponse.redirect(new URL(RUTA_CAMBIAR_CONTRASENA, request.nextUrl.origin)));
    }

    // La aceptación de los Términos y su `salir` se abren siempre (la página mira por su cuenta qué falta): sin marco.
    if (esPantallaDeTerminos(request.nextUrl.pathname)) return aplicar(paraAcceso(request.headers));

    const terminos = await verificarTerminos(supabase, resultado.usuarioId);
    if (terminos.tipo === "no-disponible") {
      // No se pudo saber si aceptó: no se entra, pero tampoco se acusa a la cuenta (misma regla que el acceso).
      return noEsNavegacion(request) ? aplicar(rechazar("no-disponible")) : aplicar(aLaPantallaDeAcceso(request, "no-disponible", false));
    }
    if (terminos.tipo === "pendientes") {
      if (noEsNavegacion(request) || esPedidoRsc(request)) return aplicar(rechazarPorTerminos(terminos.version));
      return aplicar(NextResponse.redirect(new URL(rutaDeTerminos(destinoDelPedido(request)), request.nextUrl.origin)));
    }
  }

  // El pedido sigue con la sesión ya renovada (`request.cookies`), y sin una cabecera de «sin marco» que haya mandado el cliente.
  const cabeceras = new Headers(request.headers);
  cabeceras.delete(CABECERA_SIN_MARCO);
  return aplicar(cortarPestanaSinFlag(request, cabeceras) ?? NextResponse.next({ request: { headers: cabeceras } }));
}

/** La pantalla de acceso va sin el marco del panel: el layout lo sabe por esta cabecera, que solo pone el proxy. */
function paraAcceso(cabecerasDelPedido: Headers): NextResponse {
  const cabeceras = new Headers(cabecerasDelPedido);
  cabeceras.set(CABECERA_SIN_MARCO, "1");
  return NextResponse.next({ request: { headers: cabeceras } });
}

export const config = {
  // Todas las pantallas, también las llamadas a server actions y los payload RSC; no los archivos estáticos ni el worker del mapa.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|robots.txt|maplibre/|fuentes/).*)"],
};
