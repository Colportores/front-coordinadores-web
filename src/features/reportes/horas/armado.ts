import type { DatosHoras, Fecha } from "@/datos/reportes/contrato";
import type { ClaveDeCifra, GraficoElegido, PeriodoDeGrafico, TipoDeGrafico } from "@/datos/reportes/preferencias";
import type { BajaDeCuenta } from "@/datos/supabase/baja-de-cuenta";
import { diaYMes, nombreDelDia } from "@/datos/reportes/fechas";

import { acotarAColportores, pluralColportores, type Ambito, type AmbitoResuelto, resolverAmbito } from "./ambito";
import {
  CIFRA_SIN_DATOS,
  compararCon,
  crearCalendario,
  domingosConDatos,
  domingosComparables,
  esPorcentajeDeCasas,
  formatearCifra,
  formatearDecimal,
  formatearEntero,
  periodosDe,
  ultimoDatoAntesDe,
  type Calendario,
  type Cifra,
  type ColumnaDeReporte,
  type Granularidad,
  type Periodo,
  type Tendencia,
} from "./calculo";
import {
  agregadoresDe,
  cifrasDelRango,
  cifrasVisibles,
  definicionDe,
  listarNombres,
  MOSTRAR_POR_COBRAR,
  tendenciaDeCifra,
  type Agregadores,
  type DefinicionDeCifra,
} from "./metricas";
import { diasDelRango, fechaConAnio, limitesDelRango, textoDelRango, validarRango } from "./rango";
import type { CeldaDeTabla, FilaDeTabla } from "./TablaDeReporte";
import type { BarraDeCifra } from "./TarjetaDeCifra";

export function textoSinDatosDesde(fecha: Fecha): string {
  return `sin datos desde el ${diaYMes(fecha)}`;
}

/** Los gráficos de todos (quien nunca cambió nada, vista 32 · K · 01): horas, presentaciones, ventas y % por cobrar, en barras. */
export const GRAFICOS_DE_TODOS: readonly GraficoElegido[] = (["horas", "presentaciones", "ventas", "porCobrar"] as const).map((cifra) => ({
  cifra,
  tipo: "barras" as const,
  periodo: "toda_la_campania" as const,
}));

/** Cuántos períodos dibuja cada opción de período de un gráfico (`null`: todos los de la campaña). */
const PERIODOS_DIBUJADOS: Record<PeriodoDeGrafico, number | null> = { ultimas_8: 8, ultimas_12: 12, toda_la_campania: null };

/** Una tarjeta de la vista: la cifra del período con su tendencia, su gráfico y el total de la campaña. */
export interface TarjetaArmada {
  /** Su lugar en la lista de gráficos elegidos (`OpcionesDelReporte.graficos`): con él se edita o se quita. */
  indice: number;
  tipo: TipoDeGrafico;
  periodo: PeriodoDeGrafico;
  /** «Promedio por colportor: 27,4», si se pidió el promedio del grupo y hay varios colportores; si no, `null`. */
  promedio: string | null;
  /** Solo en los porcentajes y con el promedio del grupo: la altura del promedio en el gráfico (0 a 1). */
  alturaDelPromedio: number | null;
  clave: ColumnaDeReporte;
  etiqueta: string;
  valor: string;
  tendencia: Tendencia | null;
  nota: string;
  campania: string;
  barras: BarraDeCifra[];
  resumenDelGrafico: string;
}

export interface ReporteArmado {
  resuelto: AmbitoResuelto;
  titulo: string;
  subtitulo: string;
  /** El período que se mira y contra cuál se compara: «S7 contra S6». Vacío si todavía no hay un período completo. */
  periodo: string;
  /** El rótulo del período que se mira («S7»), o `null` si todavía no hay uno completo. */
  rotuloDelPeriodo: string | null;
  /** En semanas, con una semana en curso: «La S2 está en curso: se compara cuando termine.» (#167). */
  avisoDelPeriodo: string | null;
  /**
   * Con un colportor elegido que tiene la cuenta dada de baja: su nombre y la baja, para avisarlo bajo el título
   * («<nombre> eliminó su cuenta»). Es solo para mostrar: no va en lo que se exporta.
   */
  bajaDelElegido?: { nombre: string; baja: BajaDeCuenta } | null;
  /** Con un colportor elegido: la ciudad a la que se vuelve. */
  volverA: { nombre: string; ambito: Ambito } | null;
  tarjetas: TarjetaArmada[];
  tabla: {
    descripcion: string;
    primeraColumna: string;
    columnas: { clave: ColumnaDeReporte; encabezado: string }[];
    filas: FilaDeTabla[];
    /**
     * «Mostrar promedio del grupo»: el promedio por colportor de cada columna, solo si se pidió y hay varios colportores. Va aparte
     * de las filas (no es un colportor: no se exporta ni cuenta como dato).
     */
    promedio: FilaDePromedio | null;
  };
  /**
   * Solo en el rango libre: por qué no se puede armar el reporte con las fechas escritas («desde» después de «hasta»,
   * fuera de la campaña, sin completar), dicho para la persona. Entonces no hay tarjetas ni filas. `null` si no hay problema.
   */
  problemaDeRango: string | null;
}

/** La fila «PROMEDIO · por colportor · N» de la tabla (vista 32 · K · 02). */
export interface FilaDePromedio {
  /** «por colportor · 10». */
  nota: string;
  /** Una por columna, en el mismo orden; sin tendencia. */
  celdas: { clave: ColumnaDeReporte; valor: string }[];
}

export interface OpcionesDelReporte {
  /** Mostrar el % por cobrar (V2). Por omisión, lo que diga `MOSTRAR_POR_COBRAR`. */
  porCobrar?: boolean;
  /** Las columnas de la tabla y su orden (la elección del coordinador); vacío o ausente = las de todos. Solo en días, semanas y meses. */
  columnas?: readonly ClaveDeCifra[];
  /** Los gráficos (la elección del coordinador); vacío o ausente = los de todos (la base toma `[]` así: no se puede quitar el último). Solo en días, semanas y meses. */
  graficos?: readonly GraficoElegido[] | null;
  /** «Mostrar promedio del grupo»: suma la fila PROMEDIO a la tabla y el promedio por colportor a las tarjetas. */
  promedioDelGrupo?: boolean;
  /** Los colportores elegidos del ámbito (issue #107); vacío o ausente = todos los del ámbito. */
  elegidos?: readonly string[];
}

const NOMBRE_DE_GRANULARIDAD: Record<Granularidad, string> = { dia: "día", semana: "semana", mes: "mes" };
const PRIMERA_COLUMNA_DEL_COLPORTOR: Record<Granularidad, string> = { dia: "DÍA", semana: "SEMANA", mes: "MES" };

/** Todo lo que muestra la vista 32 para un ámbito y una granularidad: las tarjetas con su gráfico y la tabla. */
export function armarReporte(
  datos: DatosHoras,
  ambito: Ambito,
  granularidad: Granularidad,
  opciones: OpcionesDelReporte = {},
): ReporteArmado {
  const porCobrar = opciones.porCobrar ?? MOSTRAR_POR_COBRAR;
  const cifras = columnasDeLaTabla(opciones.columnas, porCobrar);
  const resuelto = acotarAColportores(resolverAmbito(datos, ambito), opciones.elegidos ?? []);
  const calendario = crearCalendario(
    datos.inicioCampania,
    datos.hoy,
    datos.finCampania,
    domingosConDatos(resuelto.colportores),
    domingosComparables(resuelto.colportores),
  );
  const elegido = resuelto.colportor;
  // Una cifra de varios colportores se muestra entera; la de uno solo, con un decimal.
  const esTotal = elegido === null;

  const periodos = periodosDe(granularidad, calendario);
  const agregadores = agregadoresDe(resuelto.colportores, granularidad);
  // Cada colportor con sus cifras: de acá salen las filas y los promedios del grupo.
  const deCadaColportor = new Map(resuelto.colportores.map((c) => [c.id, agregadoresDe([c], granularidad)]));
  const delGrupo = (clave: ColumnaDeReporte) =>
    resuelto.colportores.map((c) => compararCon(granularidad, deCadaColportor.get(c.id)![clave], calendario)?.actual ?? CIFRA_SIN_DATOS);
  const conPromedio = (opciones.promedioDelGrupo ?? false) && esTotal && resuelto.colportores.length > 0;
  const tarjetas = graficosDeLaVista(opciones.graficos, porCobrar).flatMap(({ grafico, indice }) => {
    const tarjeta = armarTarjeta(
      { grafico, indice, cifra: definicionDe(grafico.cifra) },
      agregadores,
      granularidad,
      calendario,
      periodos,
      esTotal,
      conPromedio ? promedioDe(delGrupo(grafico.cifra)) : null,
    );
    return tarjeta ? [tarjeta] : [];
  });

  // Qué período se compara no depende de la cifra: sale de los días y las semanas del calendario.
  const comparacion = compararCon(granularidad, agregadores.horas, calendario);
  const rotuloActual = comparacion?.rotulo ?? null;
  // En semanas, «S1 · última semana completa contra S0»: la que está en curso no se compara (canvas 32, #167).
  const frasePeriodo = comparacion
    ? [[comparacion.rotulo, comparacion.aclaracion].filter(Boolean).join(" · "), comparacion.contra].filter(Boolean).join(" ")
    : "";

  const ubicacion = textoDeUbicacion(resuelto);

  const nombres = listarNombres(cifras);
  let filas: FilaDeTabla[];
  let primeraColumna: string;
  let descripcion: string;

  if (elegido) {
    descripcion = `${capitalizar(nombres)} de ${elegido.colportor.nombre} por ${NOMBRE_DE_GRANULARIDAD[granularidad]}`;
    primeraColumna = PRIMERA_COLUMNA_DEL_COLPORTOR[granularidad];
    const propios = deCadaColportor.get(elegido.colportor.id)!;
    const cifrasDePeriodos = periodos.map((p) => cifras.map((c) => propios[c.clave](p.dias)));
    filas = periodos.map((p, i) => {
      const sinDatos = !propios.horas(p.dias).hayDatos;
      const ultimo = sinDatos ? ultimoDatoAntesDe(elegido.colportor, p.inicio) : null;
      return {
        tipo: "fila",
        clave: p.inicio,
        nombre: granularidad === "semana" ? `${p.rotulo} · ${p.detalle}` : p.detalle,
        nota: sinDatos
          ? ultimo
            ? `sin datos · últimos datos el ${diaYMes(ultimo)}`
            : "sin datos"
          : p.enCurso
            ? "en curso"
            : null,
        enCurso: p.enCurso,
        celdas: cifras.map((c, k): CeldaDeTabla => {
          const cifra = cifrasDePeriodos[i][k];
          return {
            clave: c.clave,
            valor: formatearCifra(cifra, false, c.clave),
            crudo: cifra.hayDatos ? cifra.valor : null,
            sinDatos: !cifra.hayDatos,
            // Cada fila compara con la anterior; la que está en curso no lleva tendencia.
            tendencia: i > 0 && !p.enCurso ? tendenciaDeCifra(c.clave, cifra, cifrasDePeriodos[i - 1][k]) : null,
          };
        }),
      };
    });
  } else {
    descripcion = `${capitalizar(nombres)} por colportor, ${NOMBRE_DE_GRANULARIDAD[granularidad]}`;
    primeraColumna = rotuloActual ? `COLPORTOR · ${rotuloActual.toUpperCase()}` : "COLPORTOR";
    filas = [];
    for (const ciudad of resuelto.ciudades) {
      if (resuelto.ciudades.length > 1) {
        filas.push({
          tipo: "grupo",
          clave: `ciudad:${ciudad.id}`,
          nombre: ciudad.nombre,
          detalle: pluralColportores(ciudad.colportores.length),
        });
      }
      for (const colportor of ciudad.colportores) {
        const propios = deCadaColportor.get(colportor.id)!;
        const comparaciones = cifras.map((c) => compararCon(granularidad, propios[c.clave], calendario));
        const horas = compararCon(granularidad, propios.horas, calendario)?.actual ?? CIFRA_SIN_DATOS;
        filas.push({
          tipo: "fila",
          clave: colportor.id,
          nombre: colportor.nombre,
          baja: colportor.cuentaDadaDeBaja ?? null,
          nota: horas.hayDatos ? null : colportor.sinDatosDesde ? textoSinDatosDesde(colportor.sinDatosDesde) : "sin datos",
          enCurso: false,
          celdas: cifras.map((c, k): CeldaDeTabla => {
            const propia = comparaciones[k];
            const actual = propia?.actual ?? CIFRA_SIN_DATOS;
            return {
              clave: c.clave,
              valor: formatearCifra(actual, false, c.clave),
              crudo: actual.hayDatos ? actual.valor : null,
              sinDatos: !actual.hayDatos,
              tendencia: propia ? tendenciaDeCifra(c.clave, propia.actual, propia.base) : null,
            };
          }),
        });
      }
    }
  }

  return {
    resuelto,
    titulo: resuelto.titulo,
    subtitulo: [ubicacion, frasePeriodo].filter(Boolean).join(" · "),
    periodo: frasePeriodo,
    rotuloDelPeriodo: rotuloActual,
    avisoDelPeriodo: comparacion?.enCurso ?? null,
    bajaDelElegido: bajaDelElegido(resuelto),
    volverA: volverALaCiudad(resuelto),
    tarjetas,
    tabla: {
      descripcion,
      primeraColumna,
      columnas: cifras.map((c) => ({ clave: c.clave, encabezado: c.columna })),
      filas,
      promedio: conPromedio ? filaDePromedio(cifras, resuelto.colportores.length, delGrupo) : null,
    },
    problemaDeRango: null,
  };
}

/**
 * Las columnas de la tabla: las que eligió el coordinador y en su orden, o las de todos. El % por cobrar (V2) no se muestra hasta que
 * se conecte. Si lo elegido no deja ninguna columna que mostrar, se ven las de todos: la tabla nunca queda sin cifras.
 */
export function columnasDeLaTabla(elegidas: readonly ClaveDeCifra[] | undefined, porCobrar: boolean): DefinicionDeCifra[] {
  const visibles = (elegidas ?? []).filter((clave) => porCobrar || clave !== "porCobrar").map(definicionDe);
  return visibles.length > 0 ? visibles : cifrasVisibles(porCobrar);
}

/**
 * Los gráficos que se dibujan: los elegidos (ninguno si la lista está vacía) o los de todos (`null` o sin dato: nunca se eligió), cada
 * uno con su lugar en la lista (sin el % por cobrar mientras es V2).
 */
export function graficosDeLaVista(
  elegidos: readonly GraficoElegido[] | null | undefined,
  porCobrar: boolean,
): { grafico: GraficoElegido; indice: number }[] {
  const lista = elegidos ?? GRAFICOS_DE_TODOS;
  return lista.map((grafico, indice) => ({ grafico, indice })).filter(({ grafico }) => porCobrar || grafico.cifra !== "porCobrar");
}

/** El promedio de las cifras que tienen datos, o `null` si ninguna (un colportor sin datos no baja el promedio). */
function promedioDe(cifras: Cifra[]): number | null {
  const conDatos = cifras.filter((c) => c.hayDatos);
  return conDatos.length === 0 ? null : conDatos.reduce((suma, c) => suma + c.valor, 0) / conDatos.length;
}

/** El promedio por colportor de una cifra, dicho como la cifra: las cantidades enteras si dan justo, con un decimal si no. */
function formatearPromedio(valor: number | null, clave: ColumnaDeReporte): string {
  if (valor === null) return "—";
  if (clave === "porCobrar" || esPorcentajeDeCasas(clave)) return `${Math.round(valor)}%`;
  if (clave === "monto") return `$U ${formatearEntero(valor)}`;
  return clave === "horas" || clave === "promedio" || !Number.isInteger(valor) ? formatearDecimal(valor) : formatearEntero(valor);
}

function filaDePromedio(
  cifras: DefinicionDeCifra[],
  colportores: number,
  delGrupo: (clave: ColumnaDeReporte) => Cifra[],
): FilaDePromedio {
  return {
    nota: `por colportor · ${colportores}`,
    celdas: cifras.map((c) => ({ clave: c.clave, valor: formatearPromedio(promedioDe(delGrupo(c.clave)), c.clave) })),
  };
}

/** El aviso de la cuenta dada de baja del colportor elegido (HU-AUTH-013), o `null` si no hay uno elegido o su cuenta está viva. */
function bajaDelElegido(resuelto: AmbitoResuelto): ReporteArmado["bajaDelElegido"] {
  const elegido = resuelto.colportor?.colportor;
  return elegido?.cuentaDadaDeBaja ? { nombre: elegido.nombre, baja: elegido.cuentaDadaDeBaja } : null;
}

/** Debajo del título: la ciudad del colportor, o el departamento y cuántos colportores se ven. */
function textoDeUbicacion(resuelto: AmbitoResuelto): string {
  const elegido = resuelto.colportor;
  const unaCiudad = resuelto.ciudades.length === 1 ? resuelto.ciudades[0] : null;
  return elegido
    ? [elegido.ciudad.nombre, elegido.ciudad.departamento ? `Departamento ${elegido.ciudad.departamento}` : null].filter(Boolean).join(" · ")
    : [unaCiudad?.departamento ? `Departamento ${unaCiudad.departamento}` : null, pluralColportores(resuelto.colportores.length)]
        .filter(Boolean)
        .join(" · ");
}

/** «‹ Rivera» solo si se llegó al colportor desde la lista; uno elegido con las casillas se deja quitando la elección. */
function volverALaCiudad(resuelto: AmbitoResuelto): ReporteArmado["volverA"] {
  const elegido = resuelto.colportor;
  return elegido && resuelto.ambito.tipo === "colportor"
    ? { nombre: elegido.ciudad.nombre, ambito: { tipo: "ciudad", ciudadId: elegido.ciudad.id } }
    : null;
}

function capitalizar(texto: string): string {
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

/** Las cifras que la base cuenta por período y no se arman sumando días: no tienen total de la campaña. */
const SIN_TOTAL_DE_CAMPANIA = new Set<ColumnaDeReporte>(["casas", "porcentajeRechazo", "porcentajeNoContesta"]);

/** La tarjeta de un gráfico, o nada si esa cifra no tiene tarjeta (los días trabajados son del rango libre). */
function armarTarjeta(
  { grafico, indice, cifra }: { grafico: GraficoElegido; indice: number; cifra: DefinicionDeCifra },
  agregadores: Agregadores,
  granularidad: Granularidad,
  calendario: Calendario,
  todosLosPeriodos: Periodo[],
  esTotal: boolean,
  promedioDelGrupo: number | null,
): TarjetaArmada | null {
  if (!cifra.tarjeta) return null;
  const { etiqueta, nombre } = cifra.tarjeta;
  const agregar = agregadores[cifra.clave];
  const comparacion = compararCon(granularidad, agregar, calendario);
  const dibujados = PERIODOS_DIBUJADOS[grafico.periodo];
  const periodos = dibujados === null ? todosLosPeriodos : todosLosPeriodos.slice(-dibujados);
  const cifrasDePeriodos = periodos.map((p) => agregar(p.dias));

  const maximo = Math.max(1, ...cifrasDePeriodos.filter((c) => c.hayDatos).map((c) => c.valor));
  const barras: BarraDeCifra[] = periodos.map((p, i) => ({
    rotulo: p.rotulo,
    proporcion: cifrasDePeriodos[i].valor / maximo,
    sinDatos: !cifrasDePeriodos[i].hayDatos,
    enCurso: p.enCurso,
  }));
  const resumenDelGrafico = `${nombre} por ${NOMBRE_DE_GRANULARIDAD[granularidad]}: ${periodos
    .map((p, i) => {
      const etiquetaDelPeriodo = granularidad === "dia" ? p.detalle : p.rotulo;
      const valor = cifrasDePeriodos[i].hayDatos ? formatearCifra(cifrasDePeriodos[i], esTotal, cifra.clave) : "sin datos";
      return `${etiquetaDelPeriodo}: ${valor}${p.enCurso ? " (en curso)" : ""}`;
    })
    .join("; ")}.`;

  const nota = !comparacion
    ? "Todavía no hay un período completo"
    : comparacion.actual.hayDatos
      ? [comparacion.rotulo, comparacion.contra].filter(Boolean).join(" · ")
      : `${comparacion.rotulo}: sin datos`;

  // Las ventas de la campaña van con lo que sumaron en $U. Las casas y los porcentajes no tienen total: no se arman sumando días.
  const deLaCampania = SIN_TOTAL_DE_CAMPANIA.has(cifra.clave) ? CIFRA_SIN_DATOS : agregar(calendario.diasHabiles);
  const montoDeLaCampania = cifra.clave === "ventas" ? agregadores.monto(calendario.diasHabiles) : CIFRA_SIN_DATOS;
  const campania = [
    SIN_TOTAL_DE_CAMPANIA.has(cifra.clave) ? null : `Campaña: ${formatearCifra(deLaCampania, true, cifra.clave)}`,
    montoDeLaCampania.hayDatos ? formatearCifra(montoDeLaCampania, true, "monto") : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return {
    indice,
    tipo: grafico.tipo,
    periodo: grafico.periodo,
    promedio: promedioDelGrupo === null ? null : `Promedio por colportor: ${formatearPromedio(promedioDelGrupo, cifra.clave)}`,
    // En los porcentajes el promedio es un nivel del mismo gráfico (de 0 a 100): una línea punteada a esa altura.
    alturaDelPromedio:
      promedioDelGrupo !== null && esPorcentajeDeCasas(cifra.clave) ? Math.min(1, Math.max(0, promedioDelGrupo / maximo)) : null,
    clave: cifra.clave,
    etiqueta,
    valor: comparacion ? formatearCifra(comparacion.actual, esTotal, cifra.clave) : "—",
    tendencia: comparacion ? tendenciaDeCifra(cifra.clave, comparacion.actual, comparacion.base) : null,
    nota,
    campania,
    barras,
    resumenDelGrafico,
  };
}

/**
 * El reporte de un rango de fechas libre (issue #107, «Rango horas», HU-REP-001): las cifras de todo el rango (total de
 * horas, promedio por día trabajado y jornadas con acompañamiento) y la tabla por colportor o, con uno solo, por día.
 * `desde` y `hasta` son lo que escribió la persona: si no sirven (vacías, al revés, fuera de la campaña) el reporte
 * viene sin cifras y con `problemaDeRango`. Sin tendencia: un rango libre no tiene período anterior contra el cual comparar.
 */
export function armarReporteDeRango(
  datos: DatosHoras,
  ambito: Ambito,
  rango: { desde: string; hasta: string },
  opciones: OpcionesDelReporte = {},
): ReporteArmado {
  const cifras = cifrasDelRango(opciones.porCobrar ?? MOSTRAR_POR_COBRAR);
  const resuelto = acotarAColportores(resolverAmbito(datos, ambito), opciones.elegidos ?? []);
  const validado = validarRango(rango.desde, rango.hasta, limitesDelRango(datos));
  const ubicacion = textoDeUbicacion(resuelto);
  const columnas = cifras.map((c) => ({ clave: c.clave, encabezado: c.columna }));

  if (!validado.ok) {
    return {
      resuelto,
      titulo: resuelto.titulo,
      subtitulo: ubicacion,
      periodo: "",
      rotuloDelPeriodo: null,
      avisoDelPeriodo: null,
      bajaDelElegido: bajaDelElegido(resuelto),
      volverA: volverALaCiudad(resuelto),
      tarjetas: [],
      tabla: { descripcion: "Reporte del rango de fechas", primeraColumna: "COLPORTOR", columnas, filas: [], promedio: null },
      problemaDeRango: validado.texto,
    };
  }

  const elegido = resuelto.colportor;
  const esTotal = elegido === null;
  const dias = diasDelRango(
    crearCalendario(datos.inicioCampania, datos.hoy, datos.finCampania, domingosConDatos(resuelto.colportores)),
    validado.rango,
  );
  const agregadores = agregadoresDe(resuelto.colportores);
  const periodo = capitalizar(textoDelRango(validado.rango));

  const tarjetas = cifras.flatMap((cifra): TarjetaArmada[] => {
    if (!cifra.tarjeta) return [];
    const valor = agregadores[cifra.clave](dias);
    const monto = agregadores.monto(dias);
    return [
      {
        indice: -1,
        tipo: "cifra",
        periodo: "toda_la_campania",
        promedio: null,
        alturaDelPromedio: null,
        clave: cifra.clave,
        etiqueta: cifra.tarjeta.etiqueta,
        valor: formatearCifra(valor, esTotal, cifra.clave),
        tendencia: null,
        nota: notaDeRango(cifra.clave, valor.hayDatos, agregadores, dias, esTotal, periodo),
        // El monto vendido va dentro de la tarjeta de ventas, como en el resto de la vista.
        campania: cifra.clave === "ventas" && monto.hayDatos ? formatearCifra(monto, true, "monto") : "",
        barras: [],
        resumenDelGrafico: "",
      },
    ];
  });

  const nombres = listarNombres(cifras);
  const celdasDe = (agregar: Agregadores, losDias: Fecha[]): CeldaDeTabla[] =>
    cifras.map((c): CeldaDeTabla => {
      const cifra = agregar[c.clave](losDias);
      return {
        clave: c.clave,
        valor: formatearCifra(cifra, false, c.clave),
        crudo: cifra.hayDatos ? cifra.valor : null,
        sinDatos: !cifra.hayDatos,
        tendencia: null,
      };
    });

  let filas: FilaDeTabla[];
  let primeraColumna: string;
  let descripcion: string;

  if (elegido) {
    descripcion = `${capitalizar(nombres)} de ${elegido.colportor.nombre} por día, ${textoDelRango(validado.rango)}`;
    primeraColumna = "DÍA";
    const propios = agregadoresDe([elegido.colportor]);
    filas = dias.map((fecha): FilaDeTabla => {
      const sinDatos = !propios.horas([fecha]).hayDatos;
      const enCurso = fecha === datos.hoy;
      return {
        tipo: "fila",
        clave: fecha,
        nombre: `${nombreDelDia(fecha)} ${diaYMes(fecha)}`,
        nota: sinDatos ? "sin datos" : enCurso ? "en curso" : null,
        enCurso,
        celdas: celdasDe(propios, [fecha]),
      };
    });
  } else {
    descripcion = `${capitalizar(nombres)} por colportor, ${textoDelRango(validado.rango)}`;
    primeraColumna = "COLPORTOR";
    filas = [];
    for (const ciudad of resuelto.ciudades) {
      if (resuelto.ciudades.length > 1) {
        filas.push({ tipo: "grupo", clave: `ciudad:${ciudad.id}`, nombre: ciudad.nombre, detalle: pluralColportores(ciudad.colportores.length) });
      }
      for (const colportor of ciudad.colportores) {
        const propios = agregadoresDe([colportor]);
        filas.push({
          tipo: "fila",
          clave: colportor.id,
          nombre: colportor.nombre,
          baja: colportor.cuentaDadaDeBaja ?? null,
          nota: propios.horas(dias).hayDatos ? null : colportor.sinDatosDesde ? textoSinDatosDesde(colportor.sinDatosDesde) : "sin datos",
          enCurso: false,
          celdas: celdasDe(propios, dias),
        });
      }
    }
  }

  return {
    resuelto,
    titulo: resuelto.titulo,
    subtitulo: [ubicacion, periodo].filter(Boolean).join(" · "),
    periodo,
    rotuloDelPeriodo: `${fechaConAnio(validado.rango.desde)} al ${fechaConAnio(validado.rango.hasta)}`,
    avisoDelPeriodo: null,
    bajaDelElegido: bajaDelElegido(resuelto),
    volverA: volverALaCiudad(resuelto),
    tarjetas,
    tabla: {
      descripcion,
      primeraColumna,
      columnas,
      filas,
      promedio:
        (opciones.promedioDelGrupo ?? false) && esTotal && resuelto.colportores.length > 0
          ? filaDePromedio(cifras, resuelto.colportores.length, (clave) =>
              resuelto.colportores.map((c) => agregadoresDe([c])[clave](dias)),
            )
          : null,
    },
    problemaDeRango: null,
  };
}

/** La línea chica de cada tarjeta del rango: de qué días es, o por qué no hay cifra. */
function notaDeRango(
  clave: ColumnaDeReporte,
  hayDatos: boolean,
  agregadores: Agregadores,
  dias: Fecha[],
  esTotal: boolean,
  periodo: string,
): string {
  if (!hayDatos) return "Sin datos en estos días";
  if (clave === "promedio") {
    const trabajados = agregadores.diasTrabajados(dias).valor;
    return `${formatearEntero(trabajados)} ${trabajados === 1 ? "día trabajado" : "días trabajados"}${esTotal ? " (sumando colportores)" : ""}`;
  }
  if (clave === "acompaniadas") return "Jornadas cerradas con acompañante";
  return periodo;
}
