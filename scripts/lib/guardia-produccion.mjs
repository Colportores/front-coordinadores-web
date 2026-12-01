// Guardas del build de PRODUCCIÓN del panel (.github/workflows/production.yml). Funciones puras: las usa
// scripts/verificar-build-produccion.mjs y las prueba scripts/lib/guardia-produccion.test.mjs. Ningún mensaje lleva un valor:
// solo nombres de variables y de archivos (el repo es público y los logs de Actions también).
//
// Qué evita: que el panel de producción salga con datos simulados, con el modo dev, con las pestañas simuladas a la vista o
// apuntando al Supabase de desarrollo. `next.config.ts` ya corta el build si faltan las variables de Supabase
// (PANEL_EXIGIR_SUPABASE, #101); esto cierra el resto, incluidas las variables que el proyecto de Vercel pueda traer por su cuenta
// (`vercel pull` las baja a `.vercel/.env.production.local` y `vercel build` las lee).

/** Proyecto Supabase de producción (decidido; no es secreto: figura en la URL que viaja en el navegador). */
export const REF_PRODUCCION = "tiybkoltyxqzjoxmkqtt";
/** Proyecto Supabase de desarrollo/demo: producción no puede apuntar acá. */
export const REF_DEV = "ohdsavwpasfpapbyutrv";

const VALORES_VERDADEROS = new Set(["1", "true", "si", "sí", "on"]);
export const esVerdadero = (valor) => VALORES_VERDADEROS.has(String(valor ?? "").trim().toLowerCase());

/**
 * Variables que, prendidas, hacen que el panel muestre datos simulados o pestañas que todavía no están conectadas. En
 * producción tienen que estar sin definir o en falso.
 */
export const VARIABLES_PROHIBIDAS_PRENDIDAS = Object.freeze([
  "NEXT_PUBLIC_MODO_DEV",
  "PANEL_DATOS_SIMULADOS",
  "NEXT_PUBLIC_DEPLOY_PAGES",
  "DEPLOY_PAGES",
  "NEXT_PUBLIC_DEMO_SUPABASE_DEV",
  "NEXT_PUBLIC_PESTANA_STOCK",
  "NEXT_PUBLIC_PESTANA_CUENTAS",
]);

/** Las dos de conexión que el build de producción toma de las variables del environment `production` de GitHub. */
export const VARIABLES_DE_CONEXION = Object.freeze(["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY"]);

function sinBarrasFinales(texto) {
  let fin = texto.length;
  while (fin > 0 && texto[fin - 1] === "/") fin -= 1;
  return texto.slice(0, fin);
}

/**
 * Problemas del entorno con el que va a correr `next build` (sin valores). Lista vacía = se puede construir.
 * `refProduccion` se puede cambiar solo en las pruebas.
 */
export function problemasDelEntorno(env, { refProduccion = REF_PRODUCCION } = {}) {
  const problemas = [];
  if (!esVerdadero(env.PANEL_EXIGIR_SUPABASE)) {
    problemas.push("PANEL_EXIGIR_SUPABASE tiene que valer 1: sin ella el build caería a datos simulados si faltara la conexión");
  }
  for (const nombre of VARIABLES_PROHIBIDAS_PRENDIDAS) {
    if (esVerdadero(env[nombre])) problemas.push(`${nombre} está prendida: en producción tiene que estar sin definir o en 0`);
  }

  const url = typeof env.NEXT_PUBLIC_SUPABASE_URL === "string" ? sinBarrasFinales(env.NEXT_PUBLIC_SUPABASE_URL.trim()) : "";
  if (!url) {
    problemas.push("falta NEXT_PUBLIC_SUPABASE_URL (variable PRODUCTION_SUPABASE_URL del environment production)");
  } else {
    let host = "";
    try {
      const analizada = new URL(url);
      if (analizada.protocol !== "https:") problemas.push("NEXT_PUBLIC_SUPABASE_URL tiene que empezar con https://");
      host = analizada.hostname.toLowerCase();
    } catch {
      problemas.push("NEXT_PUBLIC_SUPABASE_URL no es una URL válida");
    }
    if (host.includes(REF_DEV)) problemas.push("NEXT_PUBLIC_SUPABASE_URL apunta al proyecto de desarrollo");
    else if (host && host !== `${refProduccion}.supabase.co`) {
      problemas.push("NEXT_PUBLIC_SUPABASE_URL no es la del proyecto Supabase de producción (se espera <ref de producción>.supabase.co)");
    }
  }
  if (!env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim()) {
    problemas.push("falta NEXT_PUBLIC_SUPABASE_ANON_KEY (variable PRODUCTION_SUPABASE_ANON_KEY del environment production)");
  }
  return problemas;
}

/** `{ NOMBRE: valor }` de un archivo `.env` (líneas `NOMBRE=valor` o `NOMBRE="valor"`; ignora vacías y comentarios). */
export function leerArchivoEnv(texto) {
  const variables = {};
  for (const linea of texto.split(/\r?\n/)) {
    const limpia = linea.trim();
    if (!limpia || limpia.startsWith("#")) continue;
    const igual = limpia.indexOf("=");
    if (igual <= 0) continue;
    const nombre = limpia.slice(0, igual).replace(/^export\s+/, "").trim();
    let valor = limpia.slice(igual + 1).trim();
    if (valor.length >= 2 && (valor[0] === '"' || valor[0] === "'") && valor.endsWith(valor[0])) valor = valor.slice(1, -1);
    variables[nombre] = valor;
  }
  return variables;
}

/**
 * Problemas de las variables que el proyecto de Vercel baja con `vercel pull` (sin valores): flags de datos simulados prendidos,
 * o una conexión a Supabase distinta de la que cargó GitHub (tendría que haber una sola fuente de verdad: el environment
 * `production` de GitHub).
 */
export function problemasDelArchivoDeVercel(variablesDeVercel, env) {
  const problemas = [];
  for (const nombre of VARIABLES_PROHIBIDAS_PRENDIDAS) {
    if (esVerdadero(variablesDeVercel[nombre])) {
      problemas.push(`el proyecto de Vercel trae ${nombre} prendida (Settings → Environment Variables → Production): borrala o ponela en 0`);
    }
  }
  for (const nombre of VARIABLES_DE_CONEXION) {
    const deVercel = variablesDeVercel[nombre]?.trim();
    const deGithub = env[nombre]?.trim();
    if (deVercel && deGithub && sinBarrasFinales(deVercel) !== sinBarrasFinales(deGithub)) {
      problemas.push(`el proyecto de Vercel trae ${nombre} con un valor distinto del environment production de GitHub: borrala de Vercel (la fuente es GitHub)`);
    }
    if (deVercel && !deGithub) {
      problemas.push(`el proyecto de Vercel trae ${nombre} pero el environment production de GitHub no: cargala en GitHub y borrala de Vercel`);
    }
  }
  return problemas;
}

/** Si un texto (archivo del build) nombra el proyecto de desarrollo: producción no puede llevarlo. */
export function nombraElProyectoDev(texto) {
  return texto.includes(REF_DEV);
}
