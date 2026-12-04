"use client";

import { useEffect, useRef, useState } from "react";

import { rutaDeAcceso } from "@/auth/guarda";
import type { RespuestaDeAceptar } from "@/auth/acciones-terminos";
import { CLAVE_DE_ACEPTADA, direccionDeTerminos, RUTA_SALIR_DE_TERMINOS } from "@/auth/terminos";
import { Cartel, CLASE_DE_ENLACE, MarcoDeAcceso, type DatosDelAviso } from "@/features/acceso/MarcoDeAcceso";
import {
  etiquetaDeVersion,
  TEXTOS_DE_TERMINOS as T,
  textoDeLaCasilla,
  textoDelEnlace,
  textoEntraste,
} from "@/features/terminos/textos";
import { useEnLinea } from "@/lib/en-linea";
import { cn } from "@/lib/utils";

/**
 * La pantalla de aceptación de los Términos del panel (vista 38 · sección T, HU-AUTH-012). Los artboards del canvas son
 * estados de esta pantalla:
 *
 * | artboard | cuándo |
 * |---|---|
 * | 38T · 01 primer ingreso | la cuenta no aceptó ninguna versión: casilla sin marcar, «Aceptar y entrar» apagado |
 * | 38T · 02 casilla marcada | foco de teclado visible; «Aceptar y entrar» prendido |
 * | 38T · 03 versión nueva | la cuenta aceptó otra versión antes |
 * | 38T · 04 aceptando | enviado: casilla y botón quietos hasta la respuesta |
 * | 38T · 05 error al guardar | la base no pudo guardar: la casilla sigue marcada y el botón dice «Reintentar» |
 * | 38T · 06 sin conexión | el navegador no tiene red: botón apagado, se prende solo al volver; la casilla no se pierde |
 *
 * (38T · 08 y 09, el panel abierto y la aceptación hecha, son de `AvisoDeTerminos` y del marco del panel.)
 *
 * Quien no acepta solo tiene «Cerrar sesión»: no hay «Ahora no» (Cristian, 30/11). Casos límite: un envío a la vez aunque se
 * aprieten dos veces el botón o Enter; si la acción falla a mitad de camino el botón vuelve a habilitarse y la casilla sigue
 * marcada; atrás y adelante no dejan nada trabado (el estado es de la pantalla y lo aceptado vive en el servidor).
 */
export interface PropiedadesDeTerminos {
  /** La versión vigente que se muestra y se acepta (`v1`, `v2`…). */
  version: string;
  /** La cuenta no aceptó ninguna antes: 38T · 01. Si aceptó otra, 38T · 03. */
  primeraVez: boolean;
  /** El correo de la cuenta («Entraste como …»); `null` si no se pudo saber. */
  correo: string | null;
  /** Adónde ir después de aceptar: ya validado por el servidor (`destinoSeguro`). */
  siguiente: string;
  /** Server action `aceptarTerminosAccion`. */
  aceptar: (version: string) => Promise<RespuestaDeAceptar>;
  /** Cambio de pantalla completo; en los tests se cambia por un doble. */
  irA?: (ruta: string) => void;
}

export function PantallaDeTerminos({
  version,
  primeraVez,
  correo,
  siguiente,
  aceptar,
  irA = (ruta) => window.location.assign(ruta),
}: PropiedadesDeTerminos) {
  const [marcada, setMarcada] = useState(false);
  const [aceptando, setAceptando] = useState(false);
  const [fallo, setFallo] = useState(false);
  const [saliendo, setSaliendo] = useState(false);
  const enLinea = useEnLinea();
  // Una acción a la vez: el estado de React no alcanza (dos eventos en el mismo tick leen el mismo `aceptando`).
  const enCurso = useRef(false);
  const titulo = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    titulo.current?.focus();
  }, []);

  const apagado = !marcada || aceptando || !enLinea;

  async function aceptarYEntrar() {
    if (enCurso.current || !marcada || !enLinea) return;
    enCurso.current = true;
    setAceptando(true);
    setFallo(false);
    let sigue = false;
    try {
      const respuesta = await aceptar(version);
      switch (respuesta.tipo) {
        case "ok":
          sigue = true;
          try {
            // El aviso «Aceptaste…» es del canvas 38T · 09 (la versión nueva salió con el panel abierto): en el primer ingreso
            // (38T · 01) no se dibuja (decisión del mapa §2, QA de #247).
            if (!primeraVez) window.sessionStorage.setItem(CLAVE_DE_ACEPTADA, respuesta.version);
          } catch {
            // Sin almacenamiento de la pestaña: se entra igual, sin el aviso de «Aceptaste…».
          }
          // Carga completa: la página siguiente se pide con la cuenta ya aceptada.
          irA(siguiente);
          return;
        case "version-cambio":
          // Salió otra versión mientras se leía: se vuelve a pedir la pantalla y muestra la vigente.
          sigue = true;
          irA(`${window.location.pathname}${window.location.search}`);
          return;
        case "sesion-vencida":
          sigue = true;
          irA(rutaDeAcceso("vencida", siguiente));
          return;
        case "no-disponible":
          setFallo(true);
          return;
      }
    } catch {
      // La acción no llegó al servidor o se cortó a mitad de camino: no se sabe si quedó guardada. Si el navegador está sin red,
      // sale el aviso de 38T · 06 (que manda sobre este); si no, el de 38T · 05.
      setFallo(true);
    } finally {
      // Aceptar deja la pantalla quieta hasta que cambia la página; cualquier otra cosa la habilita de nuevo.
      if (!sigue) {
        enCurso.current = false;
        setAceptando(false);
      }
    }
  }

  function cerrarSesion() {
    if (enCurso.current) return;
    enCurso.current = true;
    setSaliendo(true);
    // Una pantalla aparte hace el cierre (`/terminos/salir`): mientras la aceptación está pendiente el proxy solo deja pasar las
    // server actions que se piden desde `/terminos/**`. Si no se pudo cerrar, ella lo dice y deja reintentar.
    irA(RUTA_SALIR_DE_TERMINOS);
  }

  let aviso: DatosDelAviso | null = null;
  if (!enLinea) aviso = { texto: T.sinConexion, rol: "status", tono: "sin-red" };
  else if (fallo) aviso = { texto: T.errorAlGuardar, rol: "alert", tono: "error" };

  const textoDelBoton = aceptando ? T.aceptando : fallo ? T.reintentar : T.aceptarYEntrar;

  return (
    <MarcoDeAcceso pie={textoEntraste(correo)}>
      <div className="flex flex-col gap-2">
        <span className="self-start rounded-sm bg-marca-clara px-2 py-1 font-mono text-etiqueta tracking-[.14em] text-marca">
          {etiquetaDeVersion(version)}
        </span>
        <h1 ref={titulo} tabIndex={-1} className="font-serif text-[26px] leading-tight font-semibold text-balance outline-none">
          {primeraVez ? T.tituloPrimeraVez : T.tituloVersionNueva}
        </h1>
        <p className="text-[13.5px] leading-normal text-pretty text-tinta-2">{primeraVez ? T.textoPrimeraVez : T.textoVersionNueva}</p>
      </div>

      {aviso ? <Cartel aviso={aviso} /> : null}

      <div className="flex min-h-12 items-center gap-3 rounded-control border border-borde bg-superficie px-3.5 py-3">
        <span aria-hidden className="grid size-9 flex-none place-items-center rounded-control bg-marca-clara text-[16px] text-marca">
          ▤
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <a href={direccionDeTerminos(version)} target="_blank" rel="noopener noreferrer" className={cn(CLASE_DE_ENLACE, "text-[14px] wrap-anywhere")}>
            {textoDelEnlace(version)}
          </a>
          <span className="text-chico text-tinta-suave">{T.subEnlace}</span>
        </div>
      </div>

      <form
        onSubmit={(evento) => {
          evento.preventDefault();
          void aceptarYEntrar();
        }}
        noValidate
        className="flex flex-col gap-[22px]"
      >
        {/* Toda la fila es el objetivo (38T · 02). Mientras se acepta la casilla queda quieta, pero marcada y con su foco. */}
        <label
          className={cn(
            "-mx-3 flex min-h-12 items-start gap-3 rounded-control px-3 py-2.5 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-acento",
            aceptando ? "cursor-default" : "cursor-pointer",
          )}
        >
          <input
            type="checkbox"
            name="acepto"
            checked={marcada}
            aria-disabled={aceptando || undefined}
            onChange={(evento) => {
              if (!aceptando) setMarcada(evento.target.checked);
            }}
            className="peer sr-only"
          />
          <span
            aria-hidden
            className={cn(
              "mt-px grid size-[22px] flex-none place-items-center rounded-[5px] border-2 text-[14px] font-bold text-superficie",
              marcada ? "border-marca bg-marca" : "border-tinta-suave bg-superficie",
            )}
          >
            {marcada ? "✓" : ""}
          </span>
          <span className="text-[13.5px] leading-normal text-pretty text-tinta">{textoDeLaCasilla(version)}</span>
        </label>

        <div className="flex flex-col gap-2.5">
          <button
            type="submit"
            aria-disabled={apagado || undefined}
            // Apagado no es `disabled`: el botón conserva el foco y un clic o un Enter no hacen nada (`aceptarYEntrar` lo comprueba).
            className={cn(
              "flex min-h-[46px] items-center justify-center gap-2.5 rounded-control px-3 py-[13px] text-[14px] font-semibold text-superficie outline-none focus-visible:ring-2 focus-visible:ring-acento focus-visible:ring-offset-2",
              aceptando ? "bg-marca-media" : apagado ? "bg-tinta-tenue" : "bg-marca hover:bg-marca-media",
            )}
          >
            {aceptando ? (
              <span aria-hidden className="size-3.5 animate-spin rounded-pastilla border-2 border-superficie/35 border-t-superficie" />
            ) : null}
            {textoDelBoton}
          </button>
          <div className="flex items-center justify-between gap-3">
            <p className="text-cuerpo leading-normal text-pretty text-tinta-suave">{aceptando ? T.pieAceptando : T.pieDeSiempre}</p>
            <button
              type="button"
              onClick={cerrarSesion}
              aria-disabled={aceptando || saliendo || undefined}
              className={cn(CLASE_DE_ENLACE, "flex min-h-8 flex-none items-center underline")}
            >
              {saliendo ? T.cerrando : T.cerrarSesion}
            </button>
          </div>
        </div>
        {/* El lector de pantalla anuncia que se está guardando; a la vista, el botón ya lo dice. */}
        <span aria-live="polite" className="sr-only">
          {aceptando ? T.aceptando : null}
        </span>
      </form>
    </MarcoDeAcceso>
  );
}
