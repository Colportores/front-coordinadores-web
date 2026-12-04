import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  esVerdadero,
  leerArchivoEnv,
  nombraElProyectoDev,
  problemasDelArchivoDeVercel,
  problemasDelEntorno,
  REF_DEV,
  REF_PRODUCCION,
} from "./guardia-produccion.mjs";

const URL_PROD = `https://${REF_PRODUCCION}.supabase.co`;
const buena = () => ({ PANEL_EXIGIR_SUPABASE: "1", NEXT_PUBLIC_SUPABASE_URL: URL_PROD, NEXT_PUBLIC_SUPABASE_ANON_KEY: "sb_publishable_ejemploDePrueba" });

describe("problemasDelEntorno", () => {
  it("acepta el entorno de producción completo", () => {
    expect(problemasDelEntorno(buena())).toEqual([]);
  });

  it("acepta una barra final en la URL", () => {
    expect(problemasDelEntorno({ ...buena(), NEXT_PUBLIC_SUPABASE_URL: `${URL_PROD}/` })).toEqual([]);
  });

  it("exige PANEL_EXIGIR_SUPABASE", () => {
    const sin = buena();
    delete sin.PANEL_EXIGIR_SUPABASE;
    expect(problemasDelEntorno(sin).join(" ")).toContain("PANEL_EXIGIR_SUPABASE");
  });

  it.each([
    "NEXT_PUBLIC_MODO_DEV",
    "PANEL_DATOS_SIMULADOS",
    "NEXT_PUBLIC_DEPLOY_PAGES",
    "DEPLOY_PAGES",
    "NEXT_PUBLIC_DEMO_SUPABASE_DEV",
    "NEXT_PUBLIC_PESTANA_STOCK",
    "NEXT_PUBLIC_PESTANA_CUENTAS",
  ])("rechaza %s prendida", (nombre) => {
    expect(problemasDelEntorno({ ...buena(), [nombre]: "1" }).join(" ")).toContain(nombre);
  });

  it("tolera las flags apagadas o sin definir", () => {
    expect(problemasDelEntorno({ ...buena(), NEXT_PUBLIC_MODO_DEV: "0", PANEL_DATOS_SIMULADOS: "false", NEXT_PUBLIC_PESTANA_STOCK: "" })).toEqual([]);
  });

  it("rechaza la URL del proyecto de desarrollo", () => {
    const problemas = problemasDelEntorno({ ...buena(), NEXT_PUBLIC_SUPABASE_URL: `https://${REF_DEV}.supabase.co` });
    expect(problemas.join(" ")).toContain("desarrollo");
  });

  it("rechaza un proyecto que no es el de producción", () => {
    expect(problemasDelEntorno({ ...buena(), NEXT_PUBLIC_SUPABASE_URL: "https://otroproyecto.supabase.co" }).join(" ")).toContain("no es la del proyecto Supabase de producción");
  });

  it("rechaza http:// y las URL inválidas", () => {
    expect(problemasDelEntorno({ ...buena(), NEXT_PUBLIC_SUPABASE_URL: `http://${REF_PRODUCCION}.supabase.co` }).join(" ")).toContain("https://");
    expect(problemasDelEntorno({ ...buena(), NEXT_PUBLIC_SUPABASE_URL: "no es una url" }).join(" ")).toContain("no es una URL válida");
  });

  it("avisa de la conexión que falta, sin valores", () => {
    const problemas = problemasDelEntorno({ PANEL_EXIGIR_SUPABASE: "1" });
    expect(problemas).toHaveLength(2);
    expect(problemas.join(" ")).toContain("NEXT_PUBLIC_SUPABASE_URL");
    expect(problemas.join(" ")).toContain("NEXT_PUBLIC_SUPABASE_ANON_KEY");
  });

  it("nunca repite un valor en los mensajes", () => {
    const secreto = "sb_publishable_valorQueNoSeImprime";
    const texto = problemasDelEntorno({ ...buena(), NEXT_PUBLIC_SUPABASE_ANON_KEY: secreto, NEXT_PUBLIC_MODO_DEV: "1", NEXT_PUBLIC_SUPABASE_URL: "https://x.supabase.co" }).join(" ");
    expect(texto).not.toContain(secreto);
    expect(texto).not.toContain("x.supabase.co");
  });
});

describe("leerArchivoEnv", () => {
  it("lee valores con y sin comillas y salta comentarios", () => {
    const leidas = leerArchivoEnv('# comentario\n\nA="uno"\nB=dos\nexport C=\'tres\'\nsinIgual\n=roto\r\nD="con=igual"\n');
    expect(leidas).toEqual({ A: "uno", B: "dos", C: "tres", D: "con=igual" });
  });
});

describe("problemasDelArchivoDeVercel", () => {
  it("acepta un archivo sin flags ni conexión propia", () => {
    expect(problemasDelArchivoDeVercel({ VERCEL: "1" }, buena())).toEqual([]);
  });

  it("acepta la misma conexión que GitHub", () => {
    expect(problemasDelArchivoDeVercel({ NEXT_PUBLIC_SUPABASE_URL: `${URL_PROD}/` }, buena())).toEqual([]);
  });

  it("rechaza flags de datos simulados que trae Vercel", () => {
    const problemas = problemasDelArchivoDeVercel({ PANEL_DATOS_SIMULADOS: "1", NEXT_PUBLIC_MODO_DEV: "true" }, buena());
    expect(problemas).toHaveLength(2);
  });

  it("rechaza una conexión distinta o sin contraparte en GitHub", () => {
    expect(problemasDelArchivoDeVercel({ NEXT_PUBLIC_SUPABASE_URL: "https://otra.supabase.co" }, buena()).join(" ")).toContain("distinto");
    expect(problemasDelArchivoDeVercel({ NEXT_PUBLIC_SUPABASE_ANON_KEY: "algo" }, {}).join(" ")).toContain("cargala en GitHub");
  });
});

describe("otros", () => {
  it("esVerdadero entiende los valores del panel", () => {
    expect(["1", "true", "SI", "sí", "on"].every(esVerdadero)).toBe(true);
    expect(["0", "false", "", undefined, "no"].some(esVerdadero)).toBe(false);
  });

  it("nombraElProyectoDev detecta el ref de desarrollo", () => {
    expect(nombraElProyectoDev(`fetch("https://${REF_DEV}.supabase.co")`)).toBe(true);
    expect(nombraElProyectoDev(`fetch("${URL_PROD}")`)).toBe(false);
  });
});

// vitest corre desde la raíz del repo.
const leer = (ruta) => readFileSync(join(process.cwd(), ruta), "utf8");

describe("releases: los archivos se mantienen de acuerdo (docs/releases.md)", () => {
  const produccion = leer(".github/workflows/production.yml");
  const release = leer(".github/workflows/release.yml");

  it("production.yml despliega solo desde la rama production, con aprobación y guardas, y no por push", () => {
    expect(produccion).toContain("workflow_call:");
    expect(produccion).toContain("if: github.ref == 'refs/heads/production'");
    expect(produccion).toMatch(/environment:\n\s+name: production/);
    expect(produccion).toContain("node scripts/verificar-build-produccion.mjs entorno");
    expect(produccion).toContain("node scripts/verificar-build-produccion.mjs salida");
    expect(produccion).toContain('PANEL_EXIGIR_SUPABASE: "1"');
    expect(produccion).not.toMatch(/^\s+push:/m);
    expect(produccion).not.toContain("pull_request_target");
  });

  it("release.yml corre en production y llama a production.yml solo si creó un release", () => {
    expect(release).toMatch(/push:\n\s+branches: \[production\]/);
    expect(release).toContain("uses: ./.github/workflows/production.yml");
    expect(release).toContain("release_created == 'true'");
  });

  it("release-please parte de 0.0.0 (el primer feat da 0.1.0) y versiona el package.json del panel", () => {
    const config = JSON.parse(leer("release-please-config.json"));
    const manifiesto = JSON.parse(leer(".release-please-manifest.json"));
    expect(config["release-type"]).toBe("node");
    expect(config["include-v-in-tag"]).toBe(true);
    expect(config.packages["."]["package-name"]).toBe(JSON.parse(leer("package.json")).name);
    expect(manifiesto).toEqual({ ".": "0.0.0" });
  });

  it("vercel.json apaga el deploy de la rama production en la integración Git (un solo camino)", () => {
    expect(JSON.parse(leer("vercel.json")).git.deploymentEnabled.production).toBe(false);
  });
});
