/**
 * Hasta dónde se deja mover la cámara del mapa de una ciudad. Cada paquete PMTiles cubre solo un rectángulo (el `bbox` del
 * catálogo, hoy cortado sin margen): fuera de él no hay teselas y el mapa se ve liso, con las calles terminando en una línea
 * recta. Por eso la cámara no sale del rectángulo del paquete (más un margen) ni se aleja más de `ZOOM_MINIMO`.
 *
 * Los límites salen del `bbox` que trae el catálogo EN TIEMPO DE EJECUCIÓN, nunca de una tabla por ciudad: los paquetes se
 * regeneran (con margen) y sus rectángulos cambian. Este módulo es puro.
 */

/** `[oeste, sur, este, norte]` en grados, como el `bbox` del catálogo y de GeoJSON. */
export type Bbox = readonly [number, number, number, number];

/** Lo que MapLibre llama `maxBounds`: `[oeste, sur, este, norte]`. */
export type LimitesDelMapa = [number, number, number, number];

/**
 * Lo más lejos que se deja alejar el mapa. A z11 una ventana de escritorio abarca ~60 km, más que cualquier ciudad (Montevideo
 * mide ~35 km); más lejos solo se ve el rectángulo del paquete flotando en el vacío. Acercar sigue hasta `ZOOM_MAXIMO`.
 */
export const ZOOM_MINIMO = 11;

/**
 * Cuánto se agranda el rectángulo de la ciudad hacia cada lado, para que se vea algo de los alrededores: un cuarto de su
 * tamaño, y nunca menos de 0,03° (~3 km). El mínimo cubre las ciudades chicas (el 65 % de los paquetes mide menos de 2 km de lado).
 */
export const MARGEN_RELATIVO = 0.25;
export const MARGEN_MINIMO_GRADOS = 0.03;

const esNumero = (valor: unknown): valor is number => typeof valor === "number" && Number.isFinite(valor);

/** Un `bbox` del catálogo con la forma que dice el contrato (4 números, oeste < este, sur < norte, dentro del globo), o `null`. */
export function leerBbox(valor: unknown): Bbox | null {
  if (!Array.isArray(valor) || valor.length !== 4 || !valor.every(esNumero)) return null;
  const [oeste, sur, este, norte] = valor as number[];
  if (oeste < -180 || este > 180 || sur < -90 || norte > 90) return null;
  if (oeste >= este || sur >= norte) return null;
  return [oeste, sur, este, norte];
}

/** El rectángulo mínimo que contiene a los dos; con uno solo, ese. */
export function unirBbox(a: Bbox | null, b: Bbox | null): Bbox | null {
  return b === null ? a : unirBboxSinValidar(a, b);
}

/** El rectángulo mínimo que contiene a los puntos (con uno solo, queda de ancho cero), o `null` si no hay ninguno válido. */
export function bboxDePuntos(puntos: readonly { lon: number; lat: number }[]): Bbox | null {
  let caja: Bbox | null = null;
  for (const { lon, lat } of puntos) {
    if (!esNumero(lon) || !esNumero(lat)) continue;
    caja = unirBboxSinValidar(caja, [lon, lat, lon, lat]);
  }
  return caja;
}

function unirBboxSinValidar(a: Bbox | null, b: Bbox): Bbox {
  return a === null ? b : [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
}

/**
 * Los límites de la cámara: el rectángulo del paquete, ampliado con un margen. Sin rectángulo (la ciudad no tiene paquete,
 * el catálogo no trae `bbox` o es inválido) devuelve `undefined`: el mapa queda sin límites y sigue funcionando.
 */
export function limitesDelMapa(bbox: Bbox | null): LimitesDelMapa | undefined {
  if (bbox === null) return undefined;
  const [oeste, sur, este, norte] = bbox;
  const margenX = Math.max((este - oeste) * MARGEN_RELATIVO, MARGEN_MINIMO_GRADOS);
  const margenY = Math.max((norte - sur) * MARGEN_RELATIVO, MARGEN_MINIMO_GRADOS);
  return [
    Math.max(-180, oeste - margenX),
    Math.max(-85, sur - margenY),
    Math.min(180, este + margenX),
    Math.min(85, norte + margenY),
  ];
}

/** El zoom con el que se abre el mapa no puede ser menor que el mínimo (un valor no numérico cae al mínimo). */
export function zoomInicial(zoom: number): number {
  return esNumero(zoom) ? Math.max(zoom, ZOOM_MINIMO) : ZOOM_MINIMO;
}
