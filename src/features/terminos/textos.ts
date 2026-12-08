/**
 * Los textos de aceptar los Términos en el panel (vista 38 · sección T, `disenio-vistas/web/38 Login Coordinador.dc.html`,
 * HU-AUTH-012). Salen del canvas, que los marca como propuesta aprobada por Cristian el 30/11 (docs#213). Lo que el canvas no
 * dibuja (la fecha «vigente desde», la línea «Qué cambió», el aviso de que no se pudo cerrar la sesión y los textos para lector
 * de pantalla) está explicado en el archivo de pendientes del PR (mapa §2: texto/aviso).
 */
export const TEXTOS_DE_TERMINOS = {
  /** 38T · 01 y 02: primer ingreso. */
  tituloPrimeraVez: "Antes de entrar, aceptá los Términos",
  textoPrimeraVez:
    "Son los mismos Términos y Política de Privacidad que aceptan los colportores en la app. Dicen qué datos del equipo ves en el panel y cómo se cuidan.",
  /** 38T · 03 a 06: la cuenta ya aceptó otra versión. */
  tituloVersionNueva: "Hay una versión nueva de los Términos",
  textoVersionNueva: "Para seguir usando el panel, aceptá la versión nueva. Tu trabajo está guardado.",
  aceptarYEntrar: "Aceptar y entrar",
  aceptando: "Aceptando…",
  reintentar: "Reintentar",
  cerrarSesion: "Cerrar sesión",
  cerrando: "Cerrando sesión…",
  /** 38T · 01: debajo del botón. */
  pieDeSiempre: "¿Es otra cuenta? Cerrá sesión y entrá con la tuya.",
  /** 38T · 04 */
  pieAceptando: "No cierres esta pestaña: tarda unos segundos.",
  /** 38T · 05 */
  errorAlGuardar: "No pudimos guardar tu aceptación. Tu casilla sigue marcada: probá de nuevo. Si vuelve a fallar, avisale al administrador.",
  /** 38T · 06 */
  sinConexion: "Sin conexión. Revisá tu internet: cuando vuelva, «Aceptar y entrar» se prende solo y la casilla sigue marcada.",
  /** Sin artboard (mapa §2): la salida por «Cerrar sesión» no llegó al servidor. */
  noSeCerro: "No se pudo cerrar la sesión. Revisá tu conexión y volvé a probar.",
  subEnlace: "Se abren en una pestaña nueva, en su página web.",
} as const;

export const textoDelEnlace = (version: string) => `Leer los Términos y la Política (${version}) ↗`;
export const textoDeLaCasilla = (version: string) => `Leí y acepto los Términos y la Política de Privacidad (${version}).`;
export const etiquetaDeVersion = (version: string) => `VERSIÓN ${version}`;
export const textoEntraste = (correo: string | null) => (correo ? `Entraste como ${correo}` : "Entraste al panel");

/** 38T · 08: la franja del panel abierto, el botón de arriba a la derecha y el aviso de la próxima acción. */
export const TEXTOS_DE_TERMINOS_EN_EL_PANEL = {
  accionDeArriba: "Aceptar los Términos",
  tituloDelAviso: "Aceptá los Términos para seguir",
  leerYAceptar: "Leer y aceptar",
  cerrarSesion: "Cerrar sesión",
  cerrando: "Cerrando sesión…",
  noSeCerro: "No se pudo cerrar la sesión. Revisá tu conexión y volvé a probar.",
} as const;

export const textoDeLaFranja = (version: string | null) =>
  `Salió la versión ${version ?? "nueva"} de los Términos. Lo que estabas haciendo ya quedó guardado. Para seguir usando el panel, aceptala con «${TEXTOS_DE_TERMINOS_EN_EL_PANEL.accionDeArriba}», arriba a la derecha.`;

export const textoDelAviso = (version: string | null) =>
  `Salió la versión ${version ?? "nueva"} de los Términos. Lo que ya hiciste quedó guardado. Para seguir usando el panel tenés que aceptarla.`;

/** 38T · 09 */
export const textoDeAceptada = (version: string) => `Aceptaste la versión ${version} de los Términos. Ya podés seguir.`;
