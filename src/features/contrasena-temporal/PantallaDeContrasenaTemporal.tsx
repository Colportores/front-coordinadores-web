"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";

import type { RespuestaDelCambio } from "@/auth/acciones-contrasena-temporal";
import { RUTA_SALIR_DE_CAMBIAR_CONTRASENA, rutaDeAcceso } from "@/auth/guarda";
import { Cartel, CLASE_DE_CAMPO, CLASE_DE_ENLACE, CLASE_DE_ETIQUETA, MarcoDeAcceso, type DatosDelAviso } from "@/features/acceso/MarcoDeAcceso";
import { reglasDeContrasena } from "@/features/acceso/validacion";
import { TEXTOS_DE_CONTRASENA_TEMPORAL as T } from "@/features/contrasena-temporal/textos";
import { useEnLinea } from "@/lib/en-linea";
import { cn } from "@/lib/utils";
import { RUTA_INICIAL } from "@/shell/pestanas";

/**
 * «Cambiá tu contraseña» (vista 43 web, issue #259): la pantalla obligatoria de la coordinadora que entró con una contraseña
 * temporal. Los nueve artboards del canvas son estados de esta pantalla:
 *
 * | artboard | cuándo |
 * |---|---|
 * | 43A · 01 al entrar | campos vacíos, reglas sin marcar, «Guardar contraseña» apagado |
 * | 43A · 02 lista para guardar | cumple las reglas y coinciden: el botón se prende y sale el pie «Desde ahora entrás…» |
 * | 43A · 03 no cumple las reglas | cada regla dice si cumple (también «faltan N»); botón apagado |
 * | 43A · 04 no coinciden | aviso bajo los campos, «Repetila» en rojo; botón apagado |
 * | 43A · 05 igual a la temporal | el servidor la rechazó (`same_password`): aviso, regla «Distinta de la temporal» en ✕, foco al primer campo |
 * | 43A · 06 guardando | campos y botón apagados, sin «Cerrar sesión» |
 * | 43A · 07 sin conexión | aviso punteado; lo escrito queda y el botón se prende solo al volver la red |
 * | 43A · 08 error al guardar | aviso rojo; lo escrito queda |
 * | 43A · 09 cambiada | «Listo, ya tenés tu contraseña» y entra directo a Inicio, sin pasar por el login |
 *
 * No se saltea: no hay «atrás» ni «Ahora no». La única salida es «Cerrar sesión» (`/cambiar-contrasena/salir`, sin preguntar). No pide
 * la contraseña temporal: ya la escribió en el login. La marca `debe_cambiar_contrasena` la apaga el servidor al cambiar la contraseña.
 *
 * Casos límite: un guardado a la vez aunque se aprieten dos veces el botón o Enter; si la acción falla a mitad de camino el botón
 * vuelve a habilitarse y lo escrito queda; una contraseña ya rechazada por ser la temporal no se reenvía; recargar o volver atrás
 * deja en la misma pantalla (la guarda la vuelve a pedir hasta que la marca se apague); contraseñas largas no rompen el diseño.
 */

export interface PropiedadesDeContrasenaTemporal {
  /** Server action `cambiarContrasenaTemporalAccion`. */
  cambiar: (contrasena: string) => Promise<RespuestaDelCambio>;
  /** A dónde ir (se cambia en los tests); por defecto, una navegación completa (el proxy vuelve a mirar la marca). */
  irA?: (ruta: string) => void;
}

type Aviso = "error" | "misma" | "debil" | "larga" | null;

function Regla({ estado, texto }: { estado: "cumple" | "falla" | "neutra"; texto: string }) {
  return (
    <li className="flex gap-2 text-[13px]">
      <span aria-hidden className={cn("font-bold", estado === "cumple" && "text-exito", estado === "falla" && "text-peligro", estado === "neutra" && "text-tinta-suave")}>
        {estado === "cumple" ? "✓" : estado === "falla" ? "✕" : "○"}
      </span>
      <span>
        {texto}
        {/* El glifo es solo visual: el lector de pantalla oye si la regla se cumple. */}
        {estado === "neutra" ? null : <span className="sr-only"> ({estado === "cumple" ? T.cumple : T.noCumple})</span>}
      </span>
    </li>
  );
}

function CampoDeContrasena({
  etiqueta,
  nombre,
  sujeto,
  valor,
  alCambiar,
  alSalir,
  deshabilitado,
  invalido,
  descripcion,
  referencia,
}: {
  etiqueta: string;
  nombre: string;
  /** Lo que se muestra u oculta, para el nombre del botón: «la contraseña nueva». */
  sujeto: string;
  valor: string;
  alCambiar: (valor: string) => void;
  alSalir?: () => void;
  deshabilitado: boolean;
  invalido: boolean;
  descripcion?: string;
  referencia?: React.Ref<HTMLInputElement>;
}) {
  const [visible, setVisible] = useState(false);
  const id = useId();
  return (
    <div className="flex flex-col gap-[7px]">
      <label htmlFor={id} className={CLASE_DE_ETIQUETA}>
        {etiqueta}
      </label>
      <div className="flex gap-2">
        <input
          id={id}
          ref={referencia}
          type={visible ? "text" : "password"}
          name={nombre}
          autoComplete="new-password"
          autoCapitalize="none"
          spellCheck={false}
          required
          value={valor}
          onChange={(evento) => alCambiar(evento.target.value)}
          onBlur={alSalir}
          disabled={deshabilitado}
          aria-invalid={invalido ? true : undefined}
          aria-describedby={descripcion}
          className={cn(CLASE_DE_CAMPO, "flex-1", invalido ? "border-peligro" : "border-grafico-neutro")}
        />
        {/* El nombre contiene el texto visible («Ver» u «Ocultar», WCAG 2.5.3) y dice qué campo es. */}
        <button type="button" onClick={() => setVisible((antes) => !antes)} aria-label={`${visible ? T.ocultar : T.ver} ${sujeto}`} className={cn(CLASE_DE_ENLACE, "flex-none px-1")}>
          {visible ? T.ocultar : T.ver}
        </button>
      </div>
    </div>
  );
}

export function PantallaDeContrasenaTemporal({ cambiar, irA = (ruta) => window.location.assign(ruta) }: PropiedadesDeContrasenaTemporal) {
  const [nueva, setNueva] = useState("");
  const [repetida, setRepetida] = useState("");
  const [repetidaRevisada, setRepetidaRevisada] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [aviso, setAviso] = useState<Aviso>(null);
  /** La última contraseña que el servidor rechazó por ser igual a la temporal: no se vuelve a mandar. */
  const [rechazada, setRechazada] = useState<string | null>(null);
  const [cambiada, setCambiada] = useState(false);
  const enLinea = useEnLinea();

  const enCurso = useRef(false);
  const titulo = useRef<HTMLHeadingElement>(null);
  const campoNueva = useRef<HTMLInputElement>(null);
  const focoPendiente = useRef<"titulo" | "nueva" | null>(null);
  useEffect(() => {
    if (focoPendiente.current === "titulo") titulo.current?.focus();
    if (focoPendiente.current === "nueva") campoNueva.current?.focus();
    focoPendiente.current = null;
  });

  // Cambiada: entra directo a Inicio (43A · 09). Navegación completa: la guarda vuelve a mirar la marca ya apagada.
  useEffect(() => {
    if (cambiada) irA(RUTA_INICIAL);
  }, [cambiada, irA]);

  const reglas = reglasDeContrasena(nueva);
  const sinEscribir = nueva === "";
  const esLaTemporal = rechazada !== null && nueva === rechazada;
  const noCoinciden = repetida !== "" && repetida !== nueva;
  // El aviso de «no coinciden» sale al salir del campo o cuando la repetición ya es tan larga como la contraseña: no con cada letra.
  const avisoDeCoincidencia = noCoinciden && (repetidaRevisada || repetida.length >= nueva.length);
  const apagado = guardando || !enLinea || !reglas.cumple || repetida === "" || noCoinciden || esLaTemporal;

  async function guardarAhora() {
    if (enCurso.current || apagado) return;
    enCurso.current = true;
    setGuardando(true);
    setAviso(null);
    try {
      const respuesta = await cambiar(nueva);
      switch (respuesta.tipo) {
        case "ok":
        case "ya-cambiada":
          setNueva("");
          setRepetida("");
          setCambiada(true);
          focoPendiente.current = "titulo";
          return;
        case "misma-contrasena":
          setRechazada(nueva);
          setAviso("misma");
          focoPendiente.current = "nueva";
          return;
        case "contrasena-debil":
          setAviso("debil");
          focoPendiente.current = "nueva";
          return;
        case "contrasena-larga":
          setAviso("larga");
          focoPendiente.current = "nueva";
          return;
        case "sesion-vencida":
          // Sin sesión no hay nada que guardar: al login, con el aviso de sesión vencida.
          irA(rutaDeAcceso("vencida"));
          return;
        case "no-disponible":
          setAviso("error");
          // Los campos se apagaron mientras se guardaba: el foco volvió al <body>; vuelve al campo.
          focoPendiente.current = "nueva";
          return;
      }
    } catch {
      // La acción no llegó al servidor o se cortó a mitad de camino: no se sabe si se guardó. Lo escrito queda para reintentar.
      setAviso("error");
      focoPendiente.current = "nueva";
    } finally {
      enCurso.current = false;
      setGuardando(false);
    }
  }

  function alEnviar(evento: FormEvent) {
    evento.preventDefault();
    void guardarAhora();
  }

  let cartel: DatosDelAviso | null = null;
  if (cambiada) cartel = { texto: T.cambiada, rol: "status", tono: "exito" };
  else if (!enLinea) cartel = { texto: T.sinConexion, rol: "status", tono: "sin-red" };
  else if (aviso === "misma" && esLaTemporal) cartel = { texto: T.igualALaTemporal, rol: "alert", tono: "error" };
  else if (aviso === "error") cartel = { texto: T.errorAlGuardar, rol: "alert", tono: "error" };

  const errorDelCampo = reglas.demasiadoLarga || aviso === "larga" ? T.demasiadaLarga : aviso === "debil" ? T.contrasenaDebil : null;
  const estadoDeDistinta = sinEscribir ? "neutra" : esLaTemporal ? "falla" : "cumple";
  const lista = !apagado && !cambiada;

  const botonPrincipal = "flex items-center justify-center gap-2.5 rounded-control px-3 py-[13px] text-[14px] font-semibold text-superficie outline-none focus-visible:ring-2 focus-visible:ring-acento focus-visible:ring-offset-2";
  const giro = <span aria-hidden className="size-3.5 animate-spin rounded-pastilla border-2 border-superficie/35 border-t-superficie" />;

  return (
    <MarcoDeAcceso>
      <div className="flex flex-col gap-2">
        <h1 ref={titulo} tabIndex={-1} className="font-serif text-[28px] leading-tight font-semibold text-balance outline-none">
          {cambiada ? T.tituloCambiada : T.titulo}
        </h1>
        {cambiada ? null : <p className="text-[14px] leading-normal text-pretty text-tinta-2">{T.texto}</p>}
      </div>

      {cartel ? <Cartel aviso={cartel} /> : null}

      {cambiada ? (
        // Entra solo a Inicio: no hay nada que tocar. Apagado a propósito (43A · 09).
        <div aria-busy="true" className={cn(botonPrincipal, "bg-marca-media")}>
          {giro}
          {T.entrando}
        </div>
      ) : (
        <form onSubmit={alEnviar} noValidate className="flex flex-col gap-5">
          <div className="flex flex-col gap-4">
            <CampoDeContrasena
              etiqueta={T.nueva}
              nombre="contrasena-nueva"
              sujeto="la contraseña nueva"
              valor={nueva}
              alCambiar={(valor) => {
                setNueva(valor);
                setAviso((antes) => (antes === "misma" || antes === "debil" || antes === "larga" ? null : antes));
              }}
              deshabilitado={guardando}
              invalido={esLaTemporal || errorDelCampo !== null}
              descripcion={errorDelCampo ? "error-de-la-contrasena" : undefined}
              referencia={campoNueva}
            />
            <CampoDeContrasena
              etiqueta={T.repetida}
              nombre="contrasena-repetida"
              sujeto="la contraseña repetida"
              valor={repetida}
              alCambiar={(valor) => {
                setRepetida(valor);
                if (valor === "") setRepetidaRevisada(false);
              }}
              alSalir={() => {
                if (repetida !== "") setRepetidaRevisada(true);
              }}
              deshabilitado={guardando}
              invalido={avisoDeCoincidencia}
              descripcion={avisoDeCoincidencia ? "aviso-de-coincidencia" : undefined}
            />
            {avisoDeCoincidencia ? (
              <p id="aviso-de-coincidencia" role="alert" className="-mt-2 text-cuerpo text-peligro">
                {T.noCoinciden}
              </p>
            ) : null}
            {errorDelCampo ? (
              <p id="error-de-la-contrasena" role="alert" className="-mt-2 text-cuerpo text-peligro">
                {errorDelCampo}
              </p>
            ) : null}
            <ul aria-label={T.reglasTitulo} className="flex flex-col gap-[5px]">
              <Regla estado={sinEscribir ? "neutra" : reglas.largo ? "cumple" : "falla"} texto={!sinEscribir && !reglas.largo ? T.reglaLargoFaltan(reglas.faltan) : T.reglaLargo} />
              <Regla estado={sinEscribir ? "neutra" : reglas.mayuscula ? "cumple" : "falla"} texto={T.reglaMayuscula} />
              <Regla estado={sinEscribir ? "neutra" : reglas.numero ? "cumple" : "falla"} texto={T.reglaNumero} />
              <Regla estado={estadoDeDistinta} texto={T.reglaDistinta} />
            </ul>
          </div>

          <button
            type="submit"
            aria-disabled={apagado || undefined}
            // Apagado no es `disabled`: el botón conserva el foco y un clic o un Enter no hacen nada (`guardarAhora` lo comprueba).
            className={cn(botonPrincipal, guardando ? "bg-marca-media" : lista ? "bg-marca hover:bg-marca-media" : "bg-tinta-tenue")}
          >
            {guardando ? giro : null}
            {guardando ? T.guardando : T.guardar}
          </button>
          {/* El lector de pantalla anuncia que se está guardando; a la vista, el botón ya lo dice. */}
          <span aria-live="polite" className="sr-only">
            {guardando ? T.guardando : null}
          </span>
        </form>
      )}

      {/* La única salida (sin «atrás»): vuelve al login sin preguntar. Se esconde mientras se guarda y al entrar. */}
      {guardando || cambiada ? null : (
        <a href={RUTA_SALIR_DE_CAMBIAR_CONTRASENA} className={cn(CLASE_DE_ENLACE, "text-center")}>
          {T.cerrarSesion}
        </a>
      )}

      {/* 43A · 02: el pie sale cuando está lista para guardar. */}
      {lista && !guardando ? <p className="text-chico leading-normal text-pretty text-tinta-suave">{T.pie}</p> : null}
    </MarcoDeAcceso>
  );
}
