import { LARGO_MINIMO_CONTRASENA } from "@/features/acceso/validacion";

/**
 * Los textos de «Cambiá tu contraseña» (vista 43 web, `disenio-vistas/web/43 Cambiar Contrasena Temporal.dc.html`, issue #259),
 * literales del canvas aprobado por Cristian el 08/12. Lo que el canvas no dibuja está marcado con «sin artboard».
 */
export const TEXTOS_DE_CONTRASENA_TEMPORAL = {
  /** 43A · 01 a 08 */
  titulo: "Cambiá tu contraseña",
  texto: "Entraste con una contraseña temporal. Elegí una tuya para seguir: la temporal deja de servir.",
  nueva: "NUEVA CONTRASEÑA",
  repetida: "REPETILA",
  ver: "Ver",
  ocultar: "Ocultar",
  guardar: "Guardar contraseña",
  cerrarSesion: "Cerrar sesión",
  reglasTitulo: "Requisitos de la contraseña",
  reglaLargo: `Al menos ${LARGO_MINIMO_CONTRASENA} caracteres`,
  reglaLargoFaltan: (faltan: number) => `Al menos ${LARGO_MINIMO_CONTRASENA} caracteres · faltan ${faltan}`,
  reglaMayuscula: "Una mayúscula",
  reglaNumero: "Un número",
  reglaDistinta: "Distinta de la temporal",
  cumple: "cumple",
  noCumple: "no cumple",
  /** 43A · 02 */
  pie: "Desde ahora entrás con esta contraseña, en el panel y en la app.",
  /** 43A · 04 */
  noCoinciden: "Las contraseñas no coinciden. Escribila igual en los dos campos.",
  /** 43A · 05 */
  igualALaTemporal: "Esa es la contraseña temporal. Elegí una distinta para seguir.",
  /** 43A · 06 */
  guardando: "Guardando…",
  /** 43A · 07 */
  sinConexion: "Necesitás conexión para cambiar la contraseña. Revisá tu internet y tocá «Guardar contraseña»: no perdés lo que escribiste.",
  /** 43A · 08 */
  errorAlGuardar: "No pudimos guardar la contraseña. Probá de nuevo en unos minutos.",
  /** 43A · 09 */
  tituloCambiada: "Listo, ya tenés tu contraseña",
  cambiada: "Desde ahora entrás con ella; la temporal ya no sirve.",
  entrando: "Entrando al panel…",
  /** Sin artboard (mapa §2: texto/aviso, tono de 43A · 08): el servidor rechazó la contraseña por la política. */
  contrasenaDebil: `La contraseña no cumple los requisitos: al menos ${LARGO_MINIMO_CONTRASENA} caracteres, una mayúscula y un número.`,
  /** Sin artboard: el mismo texto que el registro del teléfono (HU-AUTH-001, «Topes de largo»). */
  demasiadaLarga: "Es demasiado larga. Acortala.",
} as const;
