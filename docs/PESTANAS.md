# Cómo se construye una pestaña del panel

Contrato entre el **shell** (topbar, layout, tokens, modo dev, registro de HU) y las **cinco pestañas** (Inicio, Equipo, Stock, Cuentas, Reportes). Cada pestaña se trabaja en su propia rama y en paralelo con las demás: si todos respetan este contrato, ninguna pisa a otra.

Diseño de referencia: Claude Design, proyecto "Vistas colportaje", archivo `Panel Coordinador.dc.html` (secciones INICIO, EQUIPO, STOCK, CUENTAS, REPORTES). Es una plantilla (`<sc-for>`, `<sc-if>`, `{{ }}`): se traduce a React, no se copia.

## 1. Qué archivos son tuyos

| Pestaña | Página | Componentes | Datos |
|---------|--------|-------------|-------|
| Inicio | `src/app/inicio/page.tsx` | `src/features/inicio/**` | `src/datos/inicio/**` |
| Equipo | `src/app/equipo/page.tsx` | `src/features/equipo/**` | `src/datos/equipo/**` |
| Stock | `src/app/stock/page.tsx` | `src/features/stock/**` | `src/datos/stock/**` |
| Cuentas | `src/app/cuentas/page.tsx` | `src/features/cuentas/**` | `src/datos/cuentas/**` |
| Reportes | `src/app/reportes/page.tsx` | `src/features/reportes/**` | `src/datos/reportes/**` |

Podés crear subrutas bajo tu carpeta de `src/app/<ruta>/` si el diseño las pide (por ejemplo un detalle).

**Regla: no se toca ningún archivo fuera de tu pestaña.** Son del shell y no se editan desde una pestaña:

- `src/app/layout.tsx`, `src/app/page.tsx`, `src/app/not-found.tsx`, `src/app/globals.css` (tokens).
- `src/proxy.ts`, `src/app/stock/layout.tsx` y `src/app/cuentas/layout.tsx` (el flag que oculta esas pestañas: el proxy corta la petición antes de renderizar y, con el flag apagado, el layout saca la ruta del prerender).
- `src/shell/**` (topbar, navegación, `ContenidoPestana`), `src/dev/**` (modo dev y **`estado-hu.ts`**), `src/config/**`, `src/datos/shell/**`, `src/lib/**`, `src/components/ui/**`, `src/test/**` (helpers de tests, p. ej. `fijarFlags`).
- `package.json`, `package-lock.json`, configs y `docs/`.

Si necesitás algo de esa lista (un token nuevo, un componente de `ui/`, una dependencia, cambiar el estado de una HU), no lo agregues: dejalo anotado como pendiente en tu PR y en tu issue.

## 2. Estructura de la página

```tsx
// src/app/equipo/page.tsx
import { fuenteEquipo } from "@/datos/equipo";
import { TablaColportores } from "@/features/equipo/TablaColportores";
import { SeccionHu } from "@/dev/SeccionHu";
import { ContenidoPestana } from "@/shell/ContenidoPestana";

export default async function PestanaEquipo() {
  const equipo = await fuenteEquipo.obtenerEquipo();
  return (
    <ContenidoPestana titulo="Equipo">
      <SeccionHu hu="HU-CAM-004">
        <TablaColportores filas={equipo.colportores} />
      </SeccionHu>
    </ContenidoPestana>
  );
}
```

- **`ContenidoPestana`** (`@/shell/ContenidoPestana`) es el elemento raíz de toda página: ocupa el área bajo el topbar, tiene su propio scroll, el padding del diseño (20px 22px) y 16px entre bloques. Pide un `titulo` (h1 para lectores de pantalla).
- Las páginas son componentes de servidor por defecto y leen los datos con `await`. Lo interactivo (filtros, pestañas internas) va en componentes con `"use client"` dentro de `src/features/<pestaña>/`.
- **Solo escritorio**: el shell ya fija `min-width: 1280px`. No hace falta layout mobile.
- **Server actions y el sitio de prueba.** El panel se publica también como export estático en GitHub Pages (`npm run build:pages`, ver README), donde no hay servidor ni server actions. Si una vista las usa, las acciones van en un módulo aparte (`acciones-servidor.ts`, con `"use server"` inline) que la página importa con `await import()` dentro del `else` de `if (process.env.NEXT_PUBLIC_DEPLOY_PAGES === "1")`; la rama del sitio de prueba renderiza un componente `*Local` (`"use client"`) que le habla a la fuente simulada desde el navegador. **El sitio de prueba es siempre simulado por construcción, no por ausencia de otra fuente:** esa rama de la página y el `*Local` importan `fuenteXSimulada` (`@/datos/<pestaña>/simulado`) directo, nunca el selector `fuenteX` de `index.ts`, así el día que `index.ts` apunte al BFF el sitio de prueba no cambia (el `*Local` la carga con `import()` para que sus datos de ejemplo no viajen en el JS del build normal). Los tests lo prueban con el selector reemplazado por uno que explota. Mirá `src/app/ciudades/page.tsx` y `src/app/equipo/anadir/page.tsx`. Si falta la variante `*Local` o el `import()` no va en el `else`, falla `scripts/lib/guardia-variantes-local.test.mjs` (estático, sin compilar, parte de `npm run test` y por eso del check de cada PR; sus reglas están en `scripts/lib/guardia-variantes-local.mjs`; una página con server actions que por diseño no tiene `*Local` va en `PAGINAS_SIN_LOCAL` con su motivo). `build:pages` es la prueba completa y lo corre `staging.yml` (ya no el CI de los PR): correlo en local si dudás. Tampoco se pueden usar `cookies()`, `headers()` ni `dynamic = "force-dynamic"` en las rutas que el sitio de prueba exporta.
- **La campaña que se ve.** La coordinadora elige entre sus campañas en curso y por empezar desde el botón del topbar (vista 37, #70) y la elegida queda mientras recorre las pestañas: vive en la cookie `campania-elegida` (`src/shell/campania-elegida.ts`), no en la URL. Una fuente que habla con las RPC y necesita la campaña la toma de `campaniaProvisoria(cliente, await campaniaElegida())` (`src/datos/supabase/campania-provisoria.ts`): la elegida si figura en `campanias_del_coordinador()`, y si no, la primera. La cookie nunca se cree sin esa comprobación. Las fuentes simuladas no leen la cookie (así las rutas siguen siendo estáticas); `leerCampaniaElegida` (`src/datos/shell/campania-elegida-servidor.ts`) se le pasa a la fuente RPC en el `index.ts` de la pestaña, como en `src/datos/equipo/index.ts`.
- **Sin campaña.** Si la coordinadora no tiene ninguna campaña en curso ni por empezar, el shell (`MarcoDelPanel`, con `resumen.campaniaId` null) muestra en el lugar de CUALQUIER pestaña el aviso único `AvisoSinCampania` (`src/shell/AvisoSinCampania.tsx`; decisión de Cristian, 23/10, «Sin campaña», #77): no hace falta que cada pestaña lo dibuje. Una fuente que devuelve `null` porque la campaña terminó entre el layout y la página (carrera) sí tiene que mostrar el mismo `AvisoSinCampania` (con `className="m-[22px]"` si la página no tiene relleno), nunca un texto propio.
- **Inicio con la campaña.** `TableroDelDia.campania` (nombre, ciudades, día de inicio y `porEmpezar`) arma el encabezado «Inicio · <campaña>» de la vista 31 (`encabezadoDeCampania` en `features/inicio/modelo.ts`); una por empezar dice «Empieza el dd/mm/aaaa · todavía no hay jornadas» (canvas de la vista 37).

## 3. Tokens de diseño

Están en un solo lugar, `src/app/globals.css`, y se usan como clases de Tailwind. **Nunca se escribe un color hexadecimal en un componente.**

| Qué | Clases |
|-----|--------|
| Fondos | `bg-fondo` (página), `bg-superficie` (tarjetas, blanco), `bg-superficie-calida` (fila resaltada), `bg-superficie-suave` (notas, pista de barras), `bg-superficie-mapa` (placeholder de mapa/imagen) |
| Bordes | `border-borde`, `border-borde-suave` (separadores dentro de tablas) |
| Texto | `text-tinta` (principal), `text-tinta-2`, `text-tinta-suave` (rótulos), `text-tinta-tenue` |
| Marca | `text-marca` / `bg-marca` (#002856), `text-marca-media`, `bg-marca-clara`, `bg-acento` (barras), `bg-grafico-neutro` |
| Estados | `text-exito` + `bg-exito-fondo`, `text-alerta` + `bg-alerta-fondo` + `bg-alerta-punto`, `text-peligro` + `bg-peligro-fondo` |
| Tipografías | `font-sans` (Inter, por defecto), `font-serif` (Source Serif 4: cifras y títulos), `font-mono` (JetBrains Mono) |
| Tamaños | `text-etiqueta` (10px, rótulos en mayúscula + `tracking-etiqueta font-semibold`), `text-mini` (11px), `text-chico` (12px), `text-cuerpo` (12.5px, filas), `text-nav` (13px), `text-titulo` (15px), `text-cifra` (28px) |
| Radios | `rounded-tarjeta` (8px), `rounded-control` (6px), `rounded-pastilla` (insignias), además de `rounded-sm/md/lg` (4/6/8px) |

Equivalencias rápidas del diseño: tarjeta = `rounded-tarjeta border border-borde bg-superficie px-[18px] py-4`; rótulo = `text-etiqueta font-semibold tracking-etiqueta text-tinta-suave`; cifra = `font-serif text-cifra font-semibold text-marca`. Medidas sueltas del diseño (paddings de 18px, grids con fracciones) van con valores arbitrarios de Tailwind (`px-[18px]`, `grid-cols-[1.8fr_1.4fr_1fr]`).

Componentes de shadcn/ui ya instalados en `src/components/ui/`: `button`, `badge`, `card`, `table`, `separator`, `progress`, `tooltip` (ya adaptados a los tokens). Para combinar clases usá `cn()` de `@/lib/utils`.

## 4. Modo dev y `SeccionHu`

Con `NEXT_PUBLIC_MODO_DEV=1` (lo trae `compose.dev.yml`) el panel muestra el estado de cada HU. Cada bloque de tu pestaña que implementa una HU se envuelve en **`<SeccionHu hu="HU-XXX-000">`** (`@/dev/SeccionHu`):

- En modo dev le pone un contorno punteado y un chip con id, estado y si el esquema existe en el back. Fuera del modo dev no agrega nada visible (siempre renderiza el mismo `<div>`, así el layout no cambia; pasale `className` si ese div tiene que ocupar una celda de grilla).
- Para marcar algo chico (un botón, una fila) sin envolverlo: `<ChipHu hu="…" />` de `@/dev/ChipHu`.
- Las HU de cada pestaña ya están en `src/dev/estado-hu.ts` (no lo edites). Usá esos ids:
  - Inicio: `HU-CAM-008`
  - Equipo: `HU-CAM-004`, `HU-CAM-006`, `HU-CAT-005`, `HU-JOR-004`
  - Stock: `HU-STK-001`, `HU-STK-003`, `HU-STK-004`, `HU-STK-005`
  - Cuentas: `HU-CTA-005`, `HU-COB-008`, `HU-CTA-006`
  - Reportes: `HU-REP-001`, `HU-REP-002`, `HU-REP-005`, `HU-REP-004` (heatmap)
- **Stock y Cuentas**: se ven en modo dev (marcadas como bloqueadas); en staging y producción el shell las oculta (flags `NEXT_PUBLIC_PESTANA_STOCK` / `NEXT_PUBLIC_PESTANA_CUENTAS`, que si no se definen siguen al modo dev). No tenés que hacer nada para eso.
- El panel flotante "Estado de HU" (abajo a la derecha) tiene un interruptor para ocultar los chips y sacar capturas limpias.

## 5. Patrón de datos simulados

Por pestaña, tres archivos en `src/datos/<pestaña>/` (el ejemplo completo está en `src/datos/shell/`):

1. **`contrato.ts`**: tipos TypeScript de lo que la vista necesita y la interfaz de la fuente de datos. Es lo que después implementa el BFF (`bff-coordinadores`), así que describí datos de negocio, no detalles de pintado.
   ```ts
   export interface FilaColportor { id: string; nombre: string; ventasMes: number; /* … */ }
   export interface FuenteDatosEquipo { obtenerEquipo(): Promise<{ colportores: FilaColportor[] }> }
   ```
2. **`simulado.ts`**: implementación con los datos de ejemplo del diseño (`export const fuenteEquipoSimulada: FuenteDatosEquipo = { … }`).
3. **`index.ts`**: **único punto de selección**: `export const fuenteEquipo: FuenteDatosEquipo = fuenteEquipoSimulada;`. Al conectar el BFF se cambia esta línea; las vistas importan siempre `fuenteEquipo` desde `@/datos/equipo` y no se tocan.

Las vistas nunca importan `simulado.ts` directo (los tests sí pueden).

**Cuentas: la vista 29 va conectada antes que el resto.** Por la [decisión de Cristian del 10/11, «Conectar 29»](https://github.com/Colportores/front-coordinadores-web/pull/168#issuecomment-6765395618) (issue #170), «Validar tickets» lee y decide contra Supabase (`src/datos/cuentas/validar/rpc.ts`: `tickets_de_campania`, `retiros_de_campania`, `validacion_de_*`, `validar_ticket`, `confirmar_retiro`, `rechazar_*` y la Edge Function `foto-ticket`) cuando el panel tiene Supabase; su `index.ts` sigue cayendo a la simulada sin él, y el sitio de prueba la usa siempre. El resto de Cuentas (vista 36 y sus diálogos) sigue con datos simulados hasta que se conecte: por eso un «Validar» de Cuentas → Tickets puede traer un id que la cola real no tiene, y la 29 abre la cola sin error. La regla de cuándo la 29 usa la fuente real es una sola (`src/datos/cuentas/validar/conexion.ts`) y la usan también la franja del shell: con Cuentas a la vista y la 29 conectada, la franja dice «… datos simulados, salvo Validar tickets» y aclara que lo que se valida o rechaza ahí se guarda ([decisión P4 del QA de #173, 10/11](https://github.com/Colportores/front-coordinadores-web/pull/173#issuecomment-6781744206)). Si una previa (`validacion_de_*`) se cae, ese ítem queda sin cifras con su aviso y la cola carga igual (P3 de la misma decisión).

**Stock: la vista 35 (Pedidos y transferencias) va conectada antes que el resto** ([#215](https://github.com/Colportores/front-coordinadores-web/issues/215), seguimiento de #93). Lee y decide contra Supabase (`src/datos/stock/pedidos/rpc.ts`: `pedidos_de_campania` + `pedido_lineas` + `pedido_contexto`, `transferencias_de_campania` + `transferencia_lineas`, `ciudades_de_campania`, y `autorizar_pedido` con las cantidades de «Reducir», `rechazar_pedido`, `autorizar_transferencia`, `rechazar_transferencia` y `definir_limite_de_deuda_de_campania`) cuando el panel tiene Supabase; su `index.ts` cae a la simulada sin él y el sitio de prueba la usa siempre. La regla de cuándo usa la fuente real es una sola (`src/datos/stock/pedidos/conexion.ts`) y la usa también la franja del shell («Stock: datos simulados, salvo Pedidos y transferencias»). Cada pedido y cada transferencia pide su detalle con una llamada propia (de a 6): la base no lo trae en lote. **El límite de deuda de la campaña todavía no se puede leer** (ninguna RPC se lo da al panel y ADR-013 no deja leer tablas): la fuente lo marca con `limiteSinLeer` y la vista no afirma «sin límite fijado» hasta que lo sepa (lo que se guarda desde «Editar» o «Quitar el límite» sí se ve). «Deshacer» sigue como en el canvas: la decisión sale a los 8 s y no hay llamada a `deshacer_decision_de_*` hasta que Cristian conteste «Deshacer 8 s». **Lo que no llegó** (#227, decisión de Cristian del 30/11): el pedido recibido con menos de lo autorizado se marca («Faltan N») y la coordinadora elige «Descontar lo que no llegó» (con confirmación) o «Esperar»; con Supabase ([#229](https://github.com/Colportores/front-coordinadores-web/issues/229), backend-supabase#334, migración 0216): `pedido_lineas` trae `cantidad_recibida` de cada línea, `pedidos_de_campania` trae `despachado_en`, `recibido_en` (la hora de la entrega, que reemplaza a la de la autorización en un pedido despachado o recibido) y `faltante_decision` (lo ya decidido), y la decisión llama a `decidir_lo_que_no_llego` (`DESCONTAR` o `ESPERAR`; PE006-PE009 vuelven con su texto). La lista de la base no devuelve cuándo se decidió, así que un pedido ya decidido se ve sin fecha. Sin Supabase sigue la fuente simulada (`cantidadRecibida`, `decidirDiferencia`). Sigue abierto con Cristian «Esperar fijo» (hoy la base deja pasar de «Esperar» a «Descontar» y el panel ofrece una sola decisión) y «Llegó tarde».

**Criterios de datos (obligatorios):**

- El coordinador ve **montos y agregados, nunca datos de clientes**: ni nombres, ni apellidos, ni teléfonos, ni direcciones de clientes, ni notas. Los nombres de **colportores** sí (son el equipo del coordinador).
- Nada de datos simulados que parezcan reales en tickets, comprobantes o fotos de depósitos: placeholders visibles, como en el diseño.
- Montos con el mismo formato que muestra el diseño (por ejemplo `$U 612K`).

## 6. Qué no se decide en una pestaña

- **Acciones sin formulario diseñado** (autorizar, cargar, asignar…): botón con su estilo y sin comportamiento. Su formulario se define al conectar la HU.
- **Mapas y gráficos**: el mapa queda como placeholder (igual que en el diseño) y los gráficos simples se dibujan con divs y tokens, como en el diseño. No se agrega librería de mapas ni de gráficos: eso lo decide Cristian.
- Todo lo que no esté en el diseño ni en la documentación: se deja anotado como pendiente.

## 7. Tests y check

- Tests co-ubicados con el componente (`TablaColportores.test.tsx`), con Vitest + Testing Library. Naming: `describe('Componente') > describe('cuando …') > it('…')`. Para probar modo dev envolvé en `<ProveedorModoDev activo>` (`@/dev/ProveedorModoDev`).
- Todo corre en Docker:
  ```sh
  docker compose -f compose.dev.yml up                 # dev server en http://localhost:3000
  sh scripts/check.sh                                  # lint + typecheck + tests + build (lo mismo que el CI)
  docker compose -f compose.dev.yml run --rm app npx vitest run src/features/equipo   # solo tus tests
  ```
