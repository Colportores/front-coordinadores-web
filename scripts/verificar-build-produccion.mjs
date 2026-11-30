// Guardas del build de producción (docs/releases.md). Dos momentos, los dos desde .github/workflows/production.yml:
//
//   node scripts/verificar-build-produccion.mjs entorno [archivo-env-de-vercel]
//       Antes de `vercel build`: el entorno de este proceso (variables del environment `production` de GitHub) y, si se pasa,
//       el archivo que baja `vercel pull` (.vercel/.env.production.local). Falla si hay datos simulados, modo dev, el Supabase
//       de desarrollo o una conexión distinta en Vercel.
//   node scripts/verificar-build-produccion.mjs salida <carpeta>
//       Después del build: ningún archivo de texto de la carpeta (.vercel/output) nombra el proyecto de desarrollo.
//
// Ningún mensaje lleva un valor: solo nombres de variables y rutas.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { leerArchivoEnv, nombraElProyectoDev, problemasDelArchivoDeVercel, problemasDelEntorno } from "./lib/guardia-produccion.mjs";

function fallar(titulo, problemas) {
  console.error(`verificar-build-produccion: FALLA (${titulo})`);
  for (const problema of problemas) console.error(`- ${problema}`);
  process.exit(1);
}

function* archivosDeTexto(carpeta) {
  for (const entrada of readdirSync(carpeta, { withFileTypes: true })) {
    const ruta = join(carpeta, entrada.name);
    if (entrada.isDirectory()) yield* archivosDeTexto(ruta);
    else if (entrada.isFile() && statSync(ruta).size < 25 * 1024 * 1024 && /\.(js|mjs|cjs|json|html|txt|css|rsc|map)$/i.test(entrada.name)) yield ruta;
  }
}

const [modo, ruta] = process.argv.slice(2);

if (modo === "entorno") {
  const problemas = problemasDelEntorno(process.env);
  if (ruta) {
    // Tras un `vercel pull` exitoso el archivo existe: si falta, no se puede comprobar lo que trae Vercel y no se sigue a ciegas.
    if (!existsSync(ruta)) problemas.push(`no existe ${ruta}: sin él no se puede comprobar lo que trae el proyecto de Vercel (¿falló \`vercel pull\`?)`);
    else problemas.push(...problemasDelArchivoDeVercel(leerArchivoEnv(readFileSync(ruta, "utf8")), process.env));
  }
  if (problemas.length > 0) fallar("entorno", problemas);
  console.log("verificar-build-produccion: el entorno del build de producción está bien.");
} else if (modo === "salida") {
  if (!ruta || !existsSync(ruta)) fallar("salida", [`no existe la carpeta del build: ${ruta ?? "(sin ruta)"}`]);
  const conDev = [];
  let revisados = 0;
  for (const archivo of archivosDeTexto(ruta)) {
    revisados += 1;
    if (nombraElProyectoDev(readFileSync(archivo, "utf8"))) conDev.push(archivo);
  }
  if (revisados === 0) fallar("salida", [`la carpeta ${ruta} no tiene archivos para revisar: ¿falló el build?`]);
  if (conDev.length > 0) fallar("salida", conDev.map((archivo) => `${archivo} nombra el proyecto Supabase de desarrollo`));
  console.log(`verificar-build-produccion: ${revisados} archivos revisados, ninguno nombra el proyecto de desarrollo.`);
} else {
  fallar("uso", ["uso: verificar-build-produccion.mjs entorno [archivo-env] | salida <carpeta>"]);
}
