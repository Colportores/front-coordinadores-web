import type {
  AcompanamientoDeColportor,
  CargadoPor,
  ColportorDeEquipo,
  DatosEquipoPorCiudad,
  FuenteDatosEquipo,
  AcompananteDelPanel,
  JornadaParaAcompanar,
  OrigenDeAcompanamiento,
  ZonaAnterior,
} from "@/datos/equipo/contrato";
import { crearBecasSimuladas } from "@/datos/equipo/becas-simuladas";
import { LARGO_MAXIMO_NOTA } from "@/datos/equipo/contrato";
import type { BajaDeCuenta } from "@/datos/supabase/baja-de-cuenta";
import { diasEntre, sumarDias } from "@/lib/dias";
import { unirNombres } from "@/lib/texto";

/**
 * Datos de ejemplo de la vista 33 (diseño «33 Equipo», canvas del 21/10): tres ciudades de dos departamentos, con
 * acompañamientos, zonas anteriores y una colportora sin zona. El día de hoy está fijo (21/10/2026) para que los
 * «hace N días» no cambien con el reloj. Lo que el diseño no dice (casas, horas de cada jornada, quién acompañó) sale de
 * un generador determinista: los mismos datos en cada arranque.
 */

export const HOY_SIMULADO = "2026-10-21";
const INICIO = "2026-09-01";
const FIN = "2026-12-19";
/** El coordinador de la sesión del ejemplo: el que figura como acompañante al registrar uno. */
export const COORDINADOR_SIMULADO = "Mariana Pérez";
const COORDINADOR_ID = "usr-mariana-perez";
const OTRO_COORDINADOR = "Tomás Ibarra";
const OTRO_COORDINADOR_ID = "usr-tomas-ibarra";
/** Coordinadores (de esta y de otras campañas) y administradores que el panel ofrece además de los colportores; sin quien tiene la sesión. */
const ACOMPANANTES_DEL_PANEL: readonly AcompananteDelPanel[] = [
  { id: OTRO_COORDINADOR_ID, nombre: OTRO_COORDINADOR },
  { id: "usr-marta-rivas", nombre: "Marta Rivas" },
  { id: "usr-alicia-benitez", nombre: "Alicia Benítez" },
];

/** Las notas de ejemplo del diseño (la vacía es «sin nota»). */
const NOTAS = ["Buena presentación; practicar el cierre.", "Trabajamos juntos el sector norte de la zona.", "", "Le costó arrancar; mejoró a la tarde.", "Repasamos cómo ofrecer la colección.", ""];

export const CIUDADES = [
  { id: "riv", nombre: "Rivera", departamento: "Rivera" },
  { id: "art", nombre: "Artigas", departamento: "Artigas" },
  { id: "bu", nombre: "Bella Unión", departamento: "Artigas" },
];

export const NOMBRES: Record<string, string[]> = {
  riv: ["Lucía Fernández", "Bruno Techera", "Valentina Silva", "Joaquín Duarte", "Martín Olivera", "Florencia Pintos", "Camila Núñez", "Santiago Pereira", "Micaela Rodríguez", "Emiliano Sosa"],
  art: ["Sofía Cabral", "Agustina Rey", "Julieta Moreira", "Carolina Píriz", "Martina Correa", "Paula Ferreira", "Natalia Vidal", "Lorena Acuña"],
  bu: ["Gonzalo Méndez", "Federico Da Rosa", "Ignacio Bentancor", "Rodrigo Cardozo", "Matías Rivero", "Diego Machado", "Nicolás Viera"],
};

/**
 * Dos de las personas inscriptas tienen la cuenta dada de baja (HU-AUTH-013, #242): su inscripción sigue viva, con su zona, sus
 * casas y sus jornadas, y siguen en la lista con el aviso. Una la dio de baja ella misma desde la app y el otro la administración.
 * Son personas del ejemplo del canvas, no sumadas: las cifras y los totales que el canvas fija no cambian.
 */
export const BAJAS_SIMULADAS: Record<string, BajaDeCuenta> = {
  "Lorena Acuña": { origen: "PROPIA", en: "2026-10-14" },
  "Nicolás Viera": { origen: "ADMIN", en: "2026-10-09" },
};

/**
 * Alguien a quien se quitó de la campaña (HU-CAM-005): sale en el filtro «Dados de baja» con su ficha de solo lectura («del 01/09 al
 * 13/10», 33F·07 del canvas). No suma a las cifras ni a los totales del canvas: no está entre los inscriptos.
 */
export const QUITADOS_SIMULADOS: Record<string, { id: string; ciudadId: string; zona: string; alta: string; baja: string }> = {
  "Agustín Barreto": { id: "quitado-agustin-barreto", ciudadId: "riv", zona: "Lagunón", alta: "2026-09-01", baja: "2026-10-13" },
};

/** Los quitados de ejemplo como filas de Equipo (sin zona de hoy, con la última como zona anterior). */
function quitadosSimulados(): ColportorDeEquipo[] {
  return Object.entries(QUITADOS_SIMULADOS).map(([nombre, q]) => ({
    id: q.id,
    nombre,
    ciudadId: q.ciudadId,
    zonaActual: null,
    zonasAnteriores: [{ nombre: q.zona, desde: q.alta, hasta: q.baja, eliminada: false, inicial: false }],
    casasRegistradas: 0,
    acompanamientos: [],
    contadoDesde: q.alta,
    quitadoDeLaCampania: { alta: q.alta, baja: q.baja },
  }));
}

export const ZONAS: Record<string, string[]> = {
  riv: ["Centro", "Cerro del Marco", "Villa Sara", "Mandubí", "Rivera Chico", "Pueblo Nuevo", "Lagunón", "Bisso", "Santa Isabel", "La Pedrera"],
  art: ["Centro", "Cerro Ejido", "Pintadito", "Zorrilla", "Cuaró", "Ayuí", "Las Láminas", "Rampla"],
  bu: ["Centro", "Las Piedras", "Coronado", "Cainsa", "Barrio Este", "Mevir", "Tres Bocas"],
};

/** Zonas que algunos colportores tuvieron antes (nombre, desde, hasta) y desde cuándo tienen la actual. */
const ANTERIORES: Record<string, [string, string, string][]> = {
  "Martín Olivera": [["Bisso", "2026-09-01", "2026-10-05"]],
  "Sofía Cabral": [
    ["Ayuí", "2026-09-01", "2026-09-20"],
    ["Rampla", "2026-09-21", "2026-10-11"],
  ],
  "Federico Da Rosa": [["Mevir", "2026-09-01", "2026-09-27"]],
  "Joaquín Duarte": [["Santa Isabel", "2026-09-01", "2026-09-13"]],
};
const ACTUAL_DESDE: Record<string, string> = {
  "Martín Olivera": "2026-10-06",
  "Sofía Cabral": "2026-10-12",
  "Federico Da Rosa": "2026-09-28",
  "Joaquín Duarte": "2026-09-14",
};

/** Días de las jornadas con acompañamiento que el diseño fija a mano; los demás salen del generador. */
const ACOMPANADOS_FIJOS: Record<string, string[]> = {
  "Emiliano Sosa": ["2026-09-08", "2026-10-02"],
  "Florencia Pintos": [],
};

function generador(semilla: number): () => number {
  let estado = semilla >>> 0;
  return () => {
    estado = (Math.imul(estado ^ (estado >>> 15), 1 | estado) + 0x6d2b79f5) | 0;
    let t = estado;
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function semillaDe(texto: string): number {
  let h = 2166136261;
  for (let i = 0; i < texto.length; i++) h = Math.imul(h ^ texto.charCodeAt(i), 16777619);
  return h >>> 0;
}

function identificador(nombre: string): string {
  return nombre
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-");
}

/** Un acompañante de una jornada (una fila de `jornada_acompaniante`): quién, de dónde salió, quién lo cargó y su nota. */
interface AcompananteSimulado {
  nombre: string;
  /** Quién acompañó, por id: un coordinador o un colportor de la campaña. */
  id: string;
  origen: OrigenDeAcompanamiento | null;
  /** Quién lo cargó desde el panel; `null` si lo marcó el colportor. */
  cargadoPor: CargadoPor | null;
  nota: string | null;
}

interface JornadaSimulada {
  id: string;
  colportorId: string;
  dia: string;
  horas: number;
  /** Cero, uno o varios (0177): el orden en que se fueron sumando. */
  acompanantes: AcompananteSimulado[];
}

interface Armado {
  base: Omit<ColportorDeEquipo, "acompanamientos">[];
  jornadas: JornadaSimulada[];
}

function armar(): Armado {
  const base: Armado["base"] = [];
  const jornadas: JornadaSimulada[] = [];

  for (const ciudad of CIUDADES) {
    NOMBRES[ciudad.id].forEach((nombre, i) => {
      const id = `col-${identificador(nombre)}`;
      const r = generador(semillaDe(nombre));
      const anteriores: ZonaAnterior[] = (ANTERIORES[nombre] ?? []).map(([zona, desde, hasta]) => ({
        nombre: zona,
        desde,
        hasta,
        eliminada: false,
        inicial: false,
      }));
      base.push({
        id,
        nombre,
        ciudadId: ciudad.id,
        zonaActual: { id: `zona-${ciudad.id}-${i}`, nombre: ZONAS[ciudad.id][i], desde: ACTUAL_DESDE[nombre] ?? INICIO, desdeInicial: false },
        zonasAnteriores: anteriores,
        casasRegistradas: 120 + Math.floor(r() * 780),
        contadoDesde: INICIO,
        ...(BAJAS_SIMULADAS[nombre] ? { cuentaDadaDeBaja: BAJAS_SIMULADAS[nombre] } : {}),
      });

      // Una jornada por día de trabajo (de lunes a sábado), con huecos; algunas con acompañamiento.
      const fijos = ACOMPANADOS_FIJOS[nombre];
      for (let dia = INICIO; diasEntre(dia, HOY_SIMULADO) > 0; dia = sumarDias(dia, 1)) {
        const trabaja = fijos?.includes(dia) || (new Date(`${dia}T00:00:00Z`).getUTCDay() !== 0 && r() < 0.8);
        if (!trabaja) continue;
        const horas = Math.round((3.5 + r() * 3) * 10) / 10;
        const sorteo = r();
        const acompanado = fijos ? fijos.includes(dia) : sorteo < 0.07;
        const acompanante = !acompanado ? null : fijos ? (dia === fijos[0] ? OTRO_COORDINADOR : COORDINADOR_SIMULADO) : r() < 0.7 ? COORDINADOR_SIMULADO : OTRO_COORDINADOR;
        const jornadaId = `jor-${id}-${dia}`;
        // El origen y la nota salen de un generador propio (el de la jornada): no mueven los sorteos de arriba.
        const sorteos = generador(semillaDe(jornadaId));
        // Los dos del diseño están fijos: el primero lo marcó el colportor y el segundo lo cargó la coordinación, con su nota.
        const origen: OrigenDeAcompanamiento | null =
          acompanante === null ? null : fijos ? (dia === fijos[0] ? "COLPORTOR" : "COORDINADOR") : sorteos() < 0.5 ? "COLPORTOR" : "COORDINADOR";
        const nota = origen !== "COORDINADOR" ? null : fijos ? NOTAS[1] : NOTAS[Math.floor(sorteos() * NOTAS.length)] || null;
        // Los cargados desde el panel: el del diseño, por «vos»; el resto, casi todos por «vos» y algunos por el otro coordinador.
        const cargadoPor: CargadoPor | null =
          origen !== "COORDINADOR" ? null : fijos || sorteos() < 0.75 ? { esVos: true } : { esVos: false, nombre: OTRO_COORDINADOR };
        jornadas.push({
          id: jornadaId,
          colportorId: id,
          dia,
          horas,
          acompanantes:
            acompanante === null
              ? []
              : [{ nombre: acompanante, id: acompanante === COORDINADOR_SIMULADO ? COORDINADOR_ID : OTRO_COORDINADOR_ID, origen, cargadoPor, nota }],
        });
      }
    });
  }

  // Se sumó hoy: sin zona ni jornadas.
  base.push({
    id: "col-rocio-benitez",
    nombre: "Rocío Benítez",
    ciudadId: null,
    zonaActual: null,
    zonasAnteriores: [],
    casasRegistradas: 0,
    // Se sumó hoy: nunca fue acompañado, y los días se cuentan desde que se sumó.
    contadoDesde: HOY_SIMULADO,
  });
  return { base, jornadas };
}

const SIN_JORNADA = "La jornada no existe o no es de un colportor de esta campaña. Recargá las jornadas y elegí otra.";
const ACOMPANANTE_AJENO = "Ese colportor no está inscripto en esta campaña. Elegí a alguien de su equipo.";
const NO_ESTA_EN_LA_CAMPANIA = "Esa persona no está inscripta en esta campaña. Recargá la página para ver el equipo como quedó.";
const SU_PROPIA_JORNADA = "Un colportor no puede figurar como acompañante de su propia jornada. Elegí a otra persona.";

/** La jornada como la ofrece «Registrar acompañamiento»: con varios acompañantes, sus nombres juntos y el «(vos)» en el de la sesión. */
function aJornadaParaAcompanar(j: JornadaSimulada): JornadaParaAcompanar {
  const acompanantes = j.acompanantes.map((a) => ({ nombre: a.nombre, esVos: a.id === COORDINADOR_ID }));
  const base = { id: j.id, dia: j.dia, horas: j.horas };
  if (acompanantes.length === 0) return { ...base, acompanante: null, acompananteEsVos: false };
  if (acompanantes.length === 1) return { ...base, acompanante: acompanantes[0].nombre, acompananteEsVos: acompanantes[0].esVos, acompanantes };
  return { ...base, acompanante: unirNombres(acompanantes.map((a) => (a.esVos ? `${a.nombre} (vos)` : a.nombre))), acompananteEsVos: false, acompanantes };
}

/** Una fuente con su propio estado: registrar un acompañamiento cambia lo que ve la siguiente lectura. */
export function crearEquipoSimulado(): Pick<
  FuenteDatosEquipo,
  | "obtenerEquipoPorCiudad"
  | "acompanantesDelPanel"
  | "jornadasParaAcompanar"
  | "registrarAcompanamiento"
  | "elegirCarrera"
  | "asignarTipoDeBeca"
> &
  Required<Pick<FuenteDatosEquipo, "quitarDeCampania" | "quitadosDeLaCampania">> {
  const { base, jornadas } = armar();
  // Los que se quitaron de la campaña (HU-CAM-005): dejan de figurar; no se borra nada de lo suyo.
  const quitados = new Set<string>();
  const becas = crearBecasSimuladas(base, HOY_SIMULADO);

  // Una fila por acompañante (HU-JOR-004, 0177): una jornada con dos sale dos veces, la más nueva primero.
  const acompanamientosDe = (colportorId: string): AcompanamientoDeColportor[] =>
    jornadas
      .filter((j) => j.colportorId === colportorId && j.acompanantes.length > 0)
      .sort((a, b) => (a.dia < b.dia ? 1 : a.dia > b.dia ? -1 : 0))
      .flatMap((j) =>
        j.acompanantes.map((a) => ({
          jornadaId: j.id,
          dia: j.dia,
          horas: j.horas,
          acompanante: a.nombre,
          acompananteEsVos: a.id === COORDINADOR_ID,
          origen: a.origen,
          cargadoPor: a.cargadoPor,
          nota: a.nota,
        })),
      );

  return {
    async obtenerEquipoPorCiudad(): Promise<DatosEquipoPorCiudad> {
      return {
        campaniaId: "campania-primavera-2026",
        campania: "Primavera 2026",
        campaniaInicio: INICIO,
        campaniaFin: FIN,
        campaniaTipo: "VERANO",
        hoy: HOY_SIMULADO,
        ciudades: CIUDADES,
        colportores: base.filter((c) => !quitados.has(c.id)).map((c) => ({ ...c, acompanamientos: acompanamientosDe(c.id) })),
        quitados: quitadosSimulados(),
        // Sin flujo de «pedir entrar» (HU-CAM-009, después del 20/11): la franja «SOLICITUD» no aparece.
        solicitudesPendientes: 0,
        becas: becas.datos(),
        sePuedeQuitar: true,
      };
    },

    async quitadosDeLaCampania() {
      return { ok: true, quitados: quitadosSimulados() };
    },

    async acompanantesDelPanel() {
      return { ok: true, acompanantes: ACOMPANANTES_DEL_PANEL.map((a) => ({ ...a })) };
    },

    async jornadasParaAcompanar(_campaniaId, colportorId) {
      if (!base.some((c) => c.id === colportorId)) return { ok: false, mensaje: "El colportor no está en esta campaña." };
      return {
        ok: true,
        jornadas: jornadas
          .filter((j) => j.colportorId === colportorId)
          .sort((a, b) => (a.dia < b.dia ? 1 : a.dia > b.dia ? -1 : 0))
          .map((j) => aJornadaParaAcompanar(j)),
      };
    },

    async registrarAcompanamiento(_campaniaId, jornadaId, datos = {}) {
      const jornada = jornadas.find((j) => j.id === jornadaId);
      if (!jornada) return { ok: false, mensaje: SIN_JORNADA, recargar: true };
      // La misma forma de la nota que en el servidor: sin espacios en los extremos, vacía es sin nota.
      const nota = (datos.nota ?? "").trim();
      const largo = Array.from(nota).length;
      if (largo > LARGO_MAXIMO_NOTA) {
        return { ok: false, mensaje: `La nota admite hasta ${LARGO_MAXIMO_NOTA} caracteres y esta tiene ${largo}. Acortala; no pongas datos de clientes.` };
      }
      const otro =
        datos.acompananteId === undefined
          ? undefined
          : (base.find((c) => c.id === datos.acompananteId) ?? ACOMPANANTES_DEL_PANEL.find((a) => a.id === datos.acompananteId));
      if (datos.acompananteId !== undefined && jornada.colportorId === datos.acompananteId) return { ok: false, mensaje: SU_PROPIA_JORNADA };
      if (datos.acompananteId !== undefined && !otro) return { ok: false, mensaje: ACOMPANANTE_AJENO };
      const acompananteId = otro ? otro.id : COORDINADOR_ID;
      const acompanante = otro ? otro.nombre : COORDINADOR_SIMULADO;
      // Ya registrada por la misma persona: no se toca nada, tampoco la nota.
      const yaFigura = jornada.acompanantes.find((a) => a.id === acompananteId);
      if (yaFigura) return { ok: true, dia: jornada.dia, acompanante, yaEstaba: true, origen: yaFigura.origen, nota: yaFigura.nota };
      // Se suma al lado de los que ya figuran, sin pisar a nadie (0177): ya no hay un rechazo por «jornada ya acompañada».
      const nuevo: AcompananteSimulado = {
        nombre: acompanante,
        id: acompananteId,
        origen: "COORDINADOR",
        cargadoPor: { esVos: true },
        nota: nota === "" ? null : nota,
      };
      jornada.acompanantes.push(nuevo);
      return { ok: true, dia: jornada.dia, acompanante, yaEstaba: false, origen: "COORDINADOR", nota: nuevo.nota };
    },

    async elegirCarrera(_campaniaId, colportorId, carreraId) {
      return becas.elegirCarrera(colportorId, carreraId);
    },

    async asignarTipoDeBeca(_campaniaId, colportorId, tipo) {
      return becas.asignarTipoDeBeca(colportorId, tipo);
    },

    async quitarDeCampania(_campaniaId, colportorId) {
      if (!base.some((c) => c.id === colportorId)) return { ok: false, mensaje: NO_ESTA_EN_LA_CAMPANIA };
      // Un segundo pedido por el mismo (doble envío, otra pestaña) no es un error: ya quedó fuera.
      if (quitados.has(colportorId)) return { ok: true, yaEstaba: true };
      quitados.add(colportorId);
      return { ok: true };
    },
  };
}
