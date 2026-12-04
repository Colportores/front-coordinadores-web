# Releases y producción del panel

Cómo se versiona el panel, cómo se corta un release, cómo llega a producción y cómo se vuelve atrás. Complementa a
[`ci-cd.md`](ci-cd.md) (mapa de workflows) y [`ci-variables.md`](ci-variables.md) (variables y secretos). **Acá no hay
valores secretos**: el repo es público.

## 1. El flujo de punta a punta

```
feature/*  ──squash──▶  develop  ──merge commit──▶  production  ──▶  Release PR (release-please)
 (PR con título                                        (no despliega)     │ se revisa y se mergea
  Conventional Commits)                                                   ▼
                                                      tag vX.Y.Z + GitHub Release (notas en español)
                                                                          │
                                                                          ▼
                                       production.yml: aprobación del environment → build → deploy a Vercel
                                                       → prueba de humo → URL y commit en las notas del Release
```

- `staging` es solo seguimiento de evaluadores: **no interviene** en los releases.
- **Mergear `develop` → `production` no despliega nada.** Solo hace que release-please abra (o actualice) el Release PR.
  Se despliega **mergeando el Release PR**.
- Un solo camino de deploy a producción: el workflow `production.yml` (Vercel por CLI). Ver sección 4.

| Pieza | Archivo | Qué hace |
|---|---|---|
| Validación del título del PR | `.github/workflows/semantic-pr.yml` | Rechaza títulos que no son Conventional Commits |
| Versionado | `release-please-config.json`, `.release-please-manifest.json`, `.github/workflows/release.yml` | Release PR, `CHANGELOG.md`, bump de `package.json`, tag y GitHub Release |
| Deploy | `.github/workflows/production.yml` | Build y deploy a Vercel del tag, prueba de humo, registro en el Release |
| Guardas del build | `scripts/verificar-build-produccion.mjs`, `scripts/lib/guardia-produccion.mjs` | Sin datos simulados, sin modo dev, sin el Supabase de desarrollo |
| Versión visible | `next.config.ts`, `src/config/version.ts`, menú de la cuenta | Qué versión corre |

## 2. Cómo se versiona (SemVer automático desde los commits)

Los PR se mergean con **squash**, así que **el título del PR es el commit que cuenta**. `semantic-pr.yml` lo valida en cada PR.
Formato: `tipo(alcance opcional): asunto en minúsculas`, con el cuerpo en español.

**PR de un solo commit:** el repo usa `squash_merge_commit_title=COMMIT_OR_PR_TITLE`, así que con un único commit GitHub hace el squash con el mensaje de ese commit y no con el título. Por eso `semantic-pr.yml` también valida ese commit (`validateSingleCommit`): tiene que ser Conventional Commits y, para evitar sorpresas, conviene que lleve el mismo tipo que el título.

| Título / commit | Versión (0.x, hoy) | Versión (desde 1.0) | En el changelog |
|---|---|---|---|
| `feat(panel): agregar el buscador de ciudades` | menor (0.1.0 → 0.2.0) | menor | **Novedades** |
| `fix(acceso): corregir el largo de la contraseña` | parche (0.1.0 → 0.1.1) | parche | **Correcciones** |
| `perf(reportes): paginar la consulta` | parche | parche | **Rendimiento** |
| `revert: …` | parche | parche | **Reversiones** |
| `feat!: …` o cuerpo con `BREAKING CHANGE: …` | menor (mientras sea 0.x) | **mayor** | Novedades, con el aviso |
| `docs`, `style`, `refactor`, `test`, `build`, `ci`, `chore` | no sube | no sube | no aparece |

- La versión inicial es `0.1.0`: el manifiesto parte de `0.0.0` y el primer `feat` la lleva a `0.1.0`. El primer Release PR va a
  juntar **toda** la historia que llegue a `production` (cientos de commits): es esperable y se puede recortar el texto a mano
  en el PR antes de mergearlo.
- Un release solo se arma si hay al menos un `feat`, `fix`, `perf`, `revert` o un cambio con `!`. Si solo hay `chore`/`docs`/`ci`,
  el Release PR no se abre y no hay deploy.
- Si un título está mal y ya se mergeó, se corrige el texto del Release PR (edita el changelog) o se agrega un commit
  `fix:`/`feat:` vacío con la aclaración; **nunca** se reescribe la historia de `production` (el ruleset lo impide).

## 3. Cortar un release, paso a paso

1. **Llevar lo que se quiere publicar a `production`**: PR `develop` → `production` (título libre, p. ej. `chore: llevar develop a
   production`), aprobado (el ruleset de `production` pide 1 aprobación) y **mergeado con «Create a merge commit»**.
   **No con squash**: un squash junta todo `develop` en un solo commit y el changelog y la versión salen de ese único título.
2. En un minuto `release.yml` abre (o actualiza) el PR **`chore(production): release X.Y.Z`** (rama
   `release-please--branches--production`): trae el `CHANGELOG.md`, la versión nueva en `package.json` y `package-lock.json`.
   Si siguen entrando commits a `production`, el PR se recalcula solo.
3. **Revisar el Release PR**: la versión sube lo que corresponde, el changelog se entiende. Se puede editar el texto.
4. **Mergear el Release PR** (con squash o merge commit, da igual). El push a `production` hace, en `release.yml`:
   crea el tag `vX.Y.Z` y el GitHub Release (notas autogeneradas desde los commits, en español) y llama a `production.yml`.
5. `production.yml` queda **esperando la aprobación del environment `production`** (revisor requerido: Cristian). Al aprobar:
   valida variables y secretos → `vercel pull` → guardas → `vercel build --prod` → revisa el build → `vercel deploy --prebuilt
   --prod` → alias al dominio → **prueba de humo**.
6. Terminado: el Release trae una sección **«Despliegue a producción»** (URL, versión, commit, corrida) y el archivo
   `despliegue.json` adjunto. Esa URL es la que se comparte.
7. Opcional pero recomendable: traer el release a `develop` (PR `production` → `develop`, squash) para que la versión de
   `develop`/`staging` no quede atrás.

### Prueba en seco (sin publicar nada)

`Actions → Production → Run workflow → rama production → dry_run ✔` (sin tag). Valida las variables, compila con las de
producción, corre las guardas y revisa el build, y **no** hace deploy, alias ni cambios en el Release. Úsese una vez cuando
Cristian termine de cargar el environment, antes del primer release real. También sirve `npm run build` con las variables de
producción en Docker (ver abajo).

### Prueba de humo (qué comprueba)

Sobre la URL publicada (el dominio si hay `PRODUCTION_DOMAIN`, si no la URL del deploy), con reintentos:

1. `GET /acceso` → **200**, con `<meta name="app-version" content="X.Y.Z">` igual al release y **sin** el texto «Versión de
   prueba» (o sea, sin datos simulados).
2. `GET /inicio` sin sesión → **3xx o 401** (la guarda de sesión está prendida: el panel está conectado a Supabase). Un 200
   significaría un panel sin login.

Si falla con 401/403 en `/acceso`, es la **Deployment Protection** (SSO) de Vercel: la URL pública de producción tiene que
estar abierta (Settings → Deployment Protection del proyecto).

## 4. Un solo camino de deploy (decisión)

Hasta ahora había dos: la integración Git de Vercel (despliega `staging` y cada rama y PR como preview) y `production.yml` por
CLI. Para producción queda **solo `production.yml`**:

- Es el único que corre las validaciones (`APP_ENV`, ref de Supabase de producción, clave distinta de la de dev), pasa por el
  environment `production` con aprobación, queda atado a un tag y corre la prueba de humo.
- `vercel.json` desactiva en la integración Git el deploy de la rama `production` (`git.deploymentEnabled.production = false`),
  para que el merge del Release PR no genere un segundo deploy por el otro camino.
- `staging` y las previews siguen como estaban (integración Git, sin tocar).
- **Recomendado (lo decide Cristian, ver «Pendientes»): un proyecto de Vercel aparte para producción**, sin repositorio Git
  conectado, cuyo `VERCEL_PROJECT_ID` sea el de `production.yml`. Si fuera el mismo proyecto que staging, cada push a `staging`
  (que para Vercel es su «Production Branch» por defecto) y cada deploy por CLI se pisarían el dominio de producción.

## 5. Rollback

- **Rápido (minutos):** Vercel → proyecto de producción → Deployments → el deploy anterior → *Promote to Production* (o
  `vercel rollback`). No toca GitHub: después hay que dejar el repo coherente con (b) o (c).
- **(b) Volver a desplegar un release anterior:** `gh workflow run production.yml --ref production -f tag=v0.1.0` (o Actions →
  Production → Run workflow, con el tag). Compila ese tag con las variables actuales, pasa por la aprobación y la prueba de
  humo. Reescribe la sección «Despliegue a producción» de las notas de ese release.
- **(c) Arreglar hacia adelante (preferido):** revertir el commit malo con un PR `revert:` o `fix:` a `develop`, llevarlo a
  `production` y cortar un release de parche (sección 3).
- El panel no tiene migraciones propias: la base es de `backend-supabase`. Un rollback del panel **no deshace** cambios de
  base; si el panel anterior no es compatible con el esquema actual, el arreglo es hacia adelante.

## 6. Hotfix

Para un error en producción que no puede esperar a lo que haya en `develop`:

1. `git switch -c hotfix/<descripcion> origin/production` y arreglar. El nombre tiene que seguir `hotfix/kebab-case` (ruleset
   «nomenclatura de ramas»).
2. PR **a `production`**, con título `fix(<alcance>): …`, CI verde, 1 aprobación, squash.
3. release-please abre el Release PR de parche (`0.1.0` → `0.1.1`). Mergearlo: se despliega solo el arreglo.
4. **Traer el arreglo a `develop`** (cherry-pick en un PR a `develop`, o PR `production` → `develop`); si no, el próximo
   `develop` → `production` lo pisaría o lo duplicaría.

## 7. Cómo se ve cada commit en el changelog

```
## 0.2.0 (2026-12-14)

### Novedades
* **panel:** agregar el buscador de ciudades (#195)

### Correcciones
* **acceso:** corregir el largo de la contraseña (#204)
```

El alcance entre paréntesis pasa a ser el prefijo en negrita; el número del PR sale del título (`(#N)` que agrega el squash).

## 8. Versión visible en el panel

`next.config.ts` lee `version` de `package.json` (la sube release-please) y el commit del build (`GITHUB_SHA`) y los incrusta como
`NEXT_PUBLIC_APP_VERSION` y `NEXT_PUBLIC_APP_COMMIT`. Se ven en el **menú del avatar** («Versión 0.1.0 (abc1234)») y en la meta
`app-version` de cada página. En `staging` y `develop` muestran la versión de `package.json` de esa rama (la de la última
release que se haya traído).

## 9. Guardas del build de producción

`scripts/verificar-build-produccion.mjs` (con pruebas en `scripts/lib/guardia-produccion.test.mjs`) corta el workflow si:

- `PANEL_EXIGIR_SUPABASE` no es `1`, o falta la URL o la clave de Supabase (el build ya falla solo, `next.config.ts`);
- la URL de Supabase no es `https://<ref de producción>.supabase.co` (ref `tiybkoltyxqzjoxmkqtt`) o es la del proyecto dev;
- está prendida alguna de `NEXT_PUBLIC_MODO_DEV`, `PANEL_DATOS_SIMULADOS`, `NEXT_PUBLIC_DEPLOY_PAGES`, `DEPLOY_PAGES`,
  `NEXT_PUBLIC_DEMO_SUPABASE_DEV`, `NEXT_PUBLIC_PESTANA_STOCK`, `NEXT_PUBLIC_PESTANA_CUENTAS` (ni en el environment de GitHub
  ni en las variables que baja `vercel pull` del proyecto de Vercel);
- el proyecto de Vercel trae su propia `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` distinta de la de GitHub
  (una sola fuente de verdad: el environment `production`);
- el build terminado nombra en algún archivo el proyecto Supabase de desarrollo.

Los mensajes dicen **nombres**, nunca valores.

## 10. Secretos y variables por workflow

| Nombre | Tipo | Dónde | Workflow | Para qué | Lo carga | Estado (30/11) |
|---|---|---|---|---|---|---|
| `APP_ENV` | variable | environment `production` | `production.yml` | Marca el environment configurado (`production`) | Cristian | cargada |
| `PRODUCTION_SUPABASE_URL` | variable | environment `production` | `production.yml` | URL del proyecto Supabase de producción (`tiybkoltyxqzjoxmkqtt`) | Cristian | cargada |
| `PRODUCTION_SUPABASE_ANON_KEY` | variable | environment `production` | `production.yml` | Clave anónima/publishable de producción (nunca `service_role`) | Cristian | cargada |
| `VERCEL_ORG_ID` | variable | environment `production` | `production.yml` | Organización de Vercel | Cristian | cargada |
| `VERCEL_PROJECT_ID` | variable | environment `production` | `production.yml` | Proyecto de Vercel **de producción** (ver sección 4) | Cristian | cargada (confirmar que es el proyecto de producción) |
| `VERCEL_TOKEN` | secreto | environment `production` | `production.yml` | Token de Vercel con acceso al proyecto | Cristian | cargado |
| `PRODUCTION_DOMAIN` | variable (opcional) | environment `production` | `production.yml` | Dominio del alias y de la prueba de humo, sin `https://` | Cristian | cargada |
| `SUPABASE_REF_DEV` | variable (opcional) | environment `production` | `production.yml` | Ref extra prohibido (se suma al de la demo) | Cristian | no hace falta |
| `RELEASE_PLEASE_TOKEN` | secreto (opcional) | repositorio | `release.yml` | PAT/token de App para crear el Release PR si el repo no deja que Actions cree PR | Cristian | **no existe** (solo si el ajuste del repo no se puede cambiar) |
| *(`GITHUB_TOKEN`)* | automático | — | `release.yml`, `production.yml` (job `registro`), `semantic-pr.yml` | Permisos mínimos declarados por job | — | — |
| *(ninguno)* | — | — | `semantic-pr.yml` | No usa secretos ni variables | — | — |

Cuando exista el Supabase de producción de verdad (diciembre) no hay que tocar nada más que confirmar que los valores cargados son
los del proyecto de producción: los workflows lo comprueban.

## 11. Configuración que no se ve desde el repo (la hace Cristian)

Los pendientes de decisión están en `~/.claude/iterar-sprint/pendientes/` (carril del panel). Resumen:

1. **Proyecto de Vercel de producción separado** de staging, sin Git conectado (sección 4).
2. **Permitir que Actions cree PR** (Settings → Actions → General → *Allow GitHub Actions to create and approve pull requests*;
   hoy está apagado) o cargar `RELEASE_PLEASE_TOKEN`.
3. **Ruleset «nomenclatura de ramas»**: la rama de release-please se llama `release-please--branches--production` y no cumple el
   patrón `tipo/descripcion`: agregarla como excepción (o bypass para quien crea el PR).
4. **Merge `develop` → `production` con «Create a merge commit»** (el ruleset de `production` permite merge y squash; con squash se
   pierde el changelog).
5. **`semantic-pr` como check requerido** en el ruleset de `develop`.
6. **Quién aprueba el Release PR** (el ruleset de `production` pide 1 aprobación; si el PR lo abre una cuenta tuya, no podés
   aprobarlo vos mismo).
7. Vercel: sacar de las variables del proyecto de producción las `NEXT_PUBLIC_SUPABASE_*` y los flags de datos simulados, y
   apagar la Deployment Protection de la URL pública.
