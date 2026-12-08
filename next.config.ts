import { readFileSync } from "node:fs";
import { join } from "node:path";

import type { NextConfig } from "next";

import { demoSupabaseDevActivo } from "./src/config/flags";
import { verificarEntornoDeProduccion, verificarEntornoSupabase } from "./src/datos/supabase/config-publica";

// Next incrusta `NEXT_PUBLIC_*` en los archivos del navegador durante el build: una clave de servicio puesta
// ahí (por error) tiene que frenar el arranque, no descubrirse después en un chunk publicado (#18).
verificarEntornoSupabase(process.env);
// En producción, sin variables de Supabase el build falla salvo que se pida el modo simulado (#101; se arma con PANEL_EXIGIR_SUPABASE).
verificarEntornoDeProduccion(process.env);

// En Docker el código entra por un bind mount desde Windows/macOS, que no
// propaga eventos de archivos: el dev server tiene que sondear. Turbopack
// (Next 16) ignora WATCHPACK_POLLING; usa watchOptions.pollIntervalMs.
// compose.dev.yml define NEXT_WATCH_POLL_MS; fuera de Docker no se sondea.
const intervaloSondeo = Number(process.env.NEXT_WATCH_POLL_MS) || undefined;

// Sitio de prueba en GitHub Pages (issue #42): export estático con datos
// simulados, solo desde develop. Lo prende `npm run build:pages`
// (scripts/build-pages.mjs); sin DEPLOY_PAGES el build es el de siempre.
const BASE_PATH_PAGES = "/front-coordinadores-web";
const buildDePages = process.env.DEPLOY_PAGES === "1";

// Artefacto de pruebas de demo (Supabase dev, de uso interno): el panel conectado necesita servidor (proxy, cookies de sesión y
// server actions), así que no se exporta: se compila como servidor autónomo (`output: "standalone"`) y se sube a Actions. Lo
// prende `npm run build:demo-supabase` (scripts/build-demo-supabase.mjs) con NEXT_PUBLIC_DEMO_SUPABASE_DEV=1; ningún otro build.
const buildDeDemo = demoSupabaseDevActivo();

// Versión que corre (releases, docs/releases.md): la `version` de package.json (la sube release-please) y el commit del build,
// para mostrarlos en el menú de la cuenta y en la meta `app-version` (src/config/version.ts). Sin versión legible no se define:
// la pantalla no muestra nada en vez de un número inventado.
function versionDeLaAplicacion(): string | undefined {
  try {
    const { version } = JSON.parse(readFileSync(join(process.cwd(), "package.json"), "utf8")) as { version?: unknown };
    return typeof version === "string" && version ? version : undefined;
  } catch {
    return undefined;
  }
}
const commitDelBuild = process.env.NEXT_PUBLIC_APP_COMMIT ?? process.env.GITHUB_SHA ?? process.env.VERCEL_GIT_COMMIT_SHA;
const entornoDeVersion: Record<string, string> = {
  ...(versionDeLaAplicacion() ? { NEXT_PUBLIC_APP_VERSION: versionDeLaAplicacion() as string } : {}),
  ...(commitDelBuild ? { NEXT_PUBLIC_APP_COMMIT: commitDelBuild } : {}),
};

const nextConfig: NextConfig = {
  // lib-mapa (tokens y regla del borde del mapa compartido con el celular) se instala desde GitHub por tag y trae fuentes
  // TypeScript sin compilar: las compila Next, como las del panel.
  transpilePackages: ["@colportores/lib-mapa"],
  // Con el sitio de prueba (Pages) se suman sus dos variables en el `env` de más abajo.
  env: entornoDeVersion,
  ...(buildDeDemo
    ? {
        output: "standalone" as const,
        // Además de la meta `robots` del layout: que tampoco lo indexe nada que lea solo las cabeceras.
        headers: async () => [{ source: "/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] }],
      }
    : {}),
  ...(intervaloSondeo ? { watchOptions: { pollIntervalMs: intervaloSondeo } } : {}),
  ...(buildDePages
    ? {
        output: "export",
        basePath: BASE_PATH_PAGES,
        assetPrefix: BASE_PATH_PAGES,
        // /equipo/ -> equipo/index.html: Pages sirve las rutas profundas y su recarga sin reglas de reescritura.
        trailingSlash: true,
        images: { unoptimized: true },
        // Variables que el código lee con `process.env.NEXT_PUBLIC_*` (se incrustan en el build; las condiciones
        // literales sobre ellas podan el código que solo sirve con servidor, como las server actions).
        env: { ...entornoDeVersion, NEXT_PUBLIC_DEPLOY_PAGES: "1", NEXT_PUBLIC_BASE_PATH: BASE_PATH_PAGES },
      }
    : {}),
};

export default nextConfig;
