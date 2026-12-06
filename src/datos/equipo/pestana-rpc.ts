import type {
  AcompanamientoDeColportor,
  CargadoPor,
  CiudadDeEquipo,
  ColportorDeEquipo,
  DatosDeAcompanamiento,
  DatosDeBecas,
  DatosEquipoPorCiudad,
  FuenteDatosEquipo,
  JornadaParaAcompanar,
  OrigenDeAcompanamiento,
  ResultadoAcompanamiento,
  ResultadoAcompanantes,
  ResultadoBeca,
  ResultadoJornadas,
  ResultadoQuitados,
  ResultadoQuitarDeCampania,
  ZonaAnterior,
} from "@/datos/equipo/contrato";
import { LARGO_MAXIMO_NOTA } from "@/datos/equipo/contrato";
import { asignarTipoDeBecaRpc, elegirCarreraRpc, leerBecas } from "@/datos/equipo/becas-rpc";
import { diaEnMontevideo } from "@/datos/cuentas/fechas";
import { bajaDeCuentaDe } from "@/datos/supabase/baja-de-cuenta";
import { campaniaProvisoriaConFechas } from "@/datos/supabase/campania-provisoria";
import { causaDe, ErrorSupabase, type ClienteRpc } from "@/datos/supabase/cliente";
import {
  booleano,
  booleanoONulo,
  cadena,
  cadenaONula,
  filas,
  listaDeObjetos,
  nombreVisible,
  numero,
  type Objeto,
  RespuestaInesperada,
  UUID,
} from "@/datos/supabase/respuesta";
import { llamarRpcPorPaginas } from "@/datos/supabase/paginas";
import { esDiaIso, hoyEnMontevideo } from "@/lib/dias";
import { MENSAJE_SESION_VENCIDA } from "@/lib/mensajes";
import { unirNombres } from "@/lib/texto";

/**
 * Fuente de la vista 33 (HU-JOR-004, HU-CAM-006) contra las RPC de Supabase (ADR-013): `campanias_del_coordinador()`,
 * `ciudades_de_campania()`, `zonas_por_colportor()` (la zona de hoy, las anteriores con sus fechas y las casas),
 * `historial_de_acompaniamientos()` (todos los acompañamientos de la campaña de una sola vez, con su origen, su nota y quién los cargó desde el panel),
 * `acompaniamientos_por_colportor()` (solo por `contado_desde`), `jornadas_cerradas_de_colportor()` y
 * `agregar_acompaniamiento()` (con otro colportor y una nota opcional, migración 0100) y `quitar_de_campania()` (HU-CAM-005,
 * migración 0192: `p_campania_id` y `p_usuario_id`, la misma pareja que el resto de las escrituras sobre un colportor). Habla con un `ClienteRpc`, o sea
 * con el JWT del coordinador.
 *
 * Los «días sin acompañar» y el total de cada colportor no se piden a `acompaniamientos_por_colportor()`: salen del mismo
 * historial que se muestra en «Ver historial», así que la tabla y el historial no se pueden contradecir. De esa RPC sale
 * una sola cosa, `contado_desde`: desde cuándo se cuentan los días de quien nunca fue acompañado.
 *
 * El departamento de cada ciudad sale de `ciudades_de_campania()` (0066): una ciudad vieja sin cargar queda en `null`.
 * Las becas (catálogo, beca de cada uno, elegir carrera y tipo) salen de `becas-rpc.ts`. Lo que la base todavía no tiene y por eso queda sin conectar: las solicitudes para entrar a la campaña
 * (`solicitudesPendientes` es siempre 0). Ver los pendientes del PR.
 *
 * Los rechazos de la base (`JO001`…`JO005`, `CZ001`, `CZ011`, `42501`, `22023`) se traducen al texto para mostrar: las
 * pantallas no conocen códigos. Una falla de conexión, de servicio o de sesión no es un rechazo y sale como excepción
 * (la vista la muestra como «sin conexión»). **Ninguna falla se toma por una lista vacía.**
 */

const CUENTA_SIN_NOMBRE = "Cuenta sin nombre";

/**
 * Los rechazos de `quitar_de_campania()` (0192) cuyo `message` es el texto para mostrar: `QC001` la campaña no existe o se dio de
 * baja, `QC002` ya terminó. `QC003` (no está en el equipo o ya lo quitaron) no es un error: ver `quitarDeCampania`.
 */
const CODIGOS_DE_QUITAR_CON_TEXTO = new Set(["QC001", "QC002"]);

/** Los códigos cuyo `message` es el texto para mostrar (migraciones 0006, 0008, 0033 y 0043). */
const CODIGOS_CON_TEXTO = new Set(["CZ001", "CZ011", "JO001", "JO002", "JO003", "JO004", "JO005", "22023"]);

// Los mismos textos que manda la base, por si un rechazo llega sin mensaje o un id inválido se frena antes de llamar.
const SIN_PERMISO_JORNADAS = "Solo el coordinador de la campaña puede ver las jornadas de su equipo.";
const SIN_PERMISO_REGISTRAR = "Solo el coordinador de la campaña puede registrar acompañamientos en ella.";
const JORNADA_INEXISTENTE = "La jornada no existe o no es de un colportor de esta campaña. Recargá las jornadas y elegí otra.";
const COLPORTOR_FUERA_DE_CAMPANIA = "El colportor no está en esta campaña.";
const ACOMPANANTE_FUERA_DE_CAMPANIA = "Ese colportor no está inscripto en esta campaña. Elegí a alguien de su equipo.";
const NOTA_LARGA = `La nota admite hasta ${LARGO_MAXIMO_NOTA} caracteres. Acortala; no pongas datos de clientes.`;
const JORNADAS_RECHAZADAS = "No se pudieron traer las jornadas. Probá de nuevo más tarde.";
const SIN_PERMISO_ACOMPANANTES = "Solo el coordinador de la campaña puede ver a quién anotar como acompañante.";
const ACOMPANANTES_RECHAZADOS = "No se pudieron traer los coordinadores y administradores. Probá de nuevo más tarde.";
const SIN_PERMISO_QUITAR = "Solo el coordinador de la campaña o un administrador puede quitar colportores de ella. Entrá con la cuenta de un coordinador de esta campaña.";
const QUITAR_RECHAZADO = "No se pudo quitar a la persona de la campaña. Probá de nuevo más tarde.";
const QUITAR_SIN_FUNCION = "Todavía no se puede quitar a alguien de la campaña desde el panel. Probá de nuevo más tarde.";
const REGISTRO_RECHAZADO = "No se pudo registrar el acompañamiento. Probá de nuevo más tarde.";

/** Un rechazo de la regla se traduce; una caída, un 5xx o una sesión vencida siguen como excepción. */
function esRechazo(error: unknown): error is ErrorSupabase {
  return error instanceof ErrorSupabase && causaDe(error) === "rechazo";
}

/**
 * La base todavía no tiene la función (PostgREST contesta 404 `PGRST202`; Postgres, `42883`): no es un permiso negado ni una
 * caída, es que el backend aún no la publicó (backend-supabase#257).
 */
function laRpcNoExiste(error: unknown): boolean {
  return error instanceof ErrorSupabase && (error.codigo === "PGRST202" || error.codigo === "42883");
}

/** La campaña se terminó o se dio de baja entre una llamada y la siguiente: ya no hay campaña que mostrar. */
function campaniaYaNoVigente(error: unknown): boolean {
  return error instanceof ErrorSupabase && (error.codigo === "CZ001" || error.codigo === "CZ011");
}

function dia(rpc: string, fila: Objeto, campo: string): string {
  const valor = cadena(rpc, fila, campo);
  if (!esDiaIso(valor)) throw new RespuestaInesperada(rpc, `\`${campo}\` no es un día (${valor})`);
  return valor;
}

function horasONulas(rpc: string, fila: Objeto, campo: string): number | null {
  return fila[campo] === null || fila[campo] === undefined ? null : numero(rpc, fila, campo);
}

/** `COLPORTOR`, `COORDINADOR` o `null`; cualquier otra cosa es una respuesta que el panel no entiende. */
function origenDe(rpc: string, fila: Objeto): OrigenDeAcompanamiento | null {
  const valor = cadenaONula(rpc, fila, "acompaniamiento_origen");
  if (valor === null || valor === "COLPORTOR" || valor === "COORDINADOR") return valor;
  throw new RespuestaInesperada(rpc, `\`acompaniamiento_origen\` no es un origen conocido (${valor})`);
}

/**
 * Quién cargó el acompañamiento (0116): el servidor manda el id y el nombre de quien lo registró desde el panel. Si es
 * quien tiene la sesión, «vos»; si no, su nombre. Sin id (lo marcó el colportor o es anterior a la 0116) o sin nombre
 * que mostrar, `null`: no se inventa quién fue.
 */
function cargadoPorDe(rpc: string, fila: Objeto, yo: string | null): CargadoPor | null {
  const id = cadenaONula(rpc, fila, "acompaniamiento_cargado_por");
  if (id === null) return null;
  if (yo !== null && id === yo) return { esVos: true };
  const nombre = nombreVisible(
    cadenaONula(rpc, fila, "acompaniamiento_cargado_por_nombre") ?? "",
    cadenaONula(rpc, fila, "acompaniamiento_cargado_por_apellido") ?? "",
    "",
  );
  return nombre === "" ? null : { esVos: false, nombre };
}

const RPC_QUITADOS = "inscripciones_dadas_de_baja_de_la_campania";
/** Lo que deja la lectura de los quitados cuando falló (y no es que la base no tenga la función). */
const QUITADOS_NO_LEIDOS = Symbol("quitados-no-leidos");

/**
 * Alguien a quien se quitó de la campaña (0224), como una fila de Equipo: sin zona de hoy, con la última que tuvo como «zona
 * anterior» (de su alta a su baja) y sin acompañamientos ni casas que contar. Su ciudad es la de esa última zona; si no está entre las de la
 * campaña, figura con los que no tienen zona.
 */
function aQuitado(fila: Objeto): ColportorDeEquipo {
  const rpc = RPC_QUITADOS;
  const ciudadId = cadenaONula(rpc, fila, "ciudad_id");
  const instante = (campo: string) => {
    const valor = cadena(rpc, fila, campo);
    const diaDeLaBase = diaEnMontevideo(valor);
    if (diaDeLaBase === null) throw new RespuestaInesperada(rpc, `\`${campo}\` no es una fecha (${valor})`);
    return diaDeLaBase;
  };
  const alta = instante("alta_en");
  const baja = instante("baja_en");
  const zonaNombre = cadenaONula(rpc, fila, "zona_nombre");
  const cuenta = bajaDeCuentaDe(rpc, fila);
  return {
    id: cadena(rpc, fila, "usuario_id"),
    nombre: nombreVisible(cadena(rpc, fila, "nombre"), cadena(rpc, fila, "apellido"), CUENTA_SIN_NOMBRE),
    ciudadId,
    zonaActual: null,
    zonasAnteriores:
      zonaNombre === null ? [] : [{ nombre: zonaNombre, desde: alta, hasta: baja, eliminada: booleanoONulo(rpc, fila, "zona_eliminada") ?? false, inicial: false }],
    casasRegistradas: 0,
    acompanamientos: [],
    contadoDesde: alta,
    quitadoDeLaCampania: { alta, baja },
    ...(cuenta ? { cuentaDadaDeBaja: cuenta } : {}),
  };
}

function aAnterior(rpc: string, tramo: Objeto): ZonaAnterior {
  return {
    nombre: cadena(rpc, tramo, "nombre"),
    desde: dia(rpc, tramo, "desde"),
    hasta: dia(rpc, tramo, "hasta"),
    eliminada: booleano(rpc, tramo, "eliminada"),
    inicial: booleano(rpc, tramo, "inicial"),
  };
}

/** Las jornadas acompañadas de la campaña por colportor, la más nueva primero (el orden en que las manda la base). */
function acompanamientosPorColportor(filasHistorial: Objeto[], yo: string | null): Map<string, AcompanamientoDeColportor[]> {
  const rpc = "historial_de_acompaniamientos";
  const porColportor = new Map<string, AcompanamientoDeColportor[]>();
  for (const fila of filasHistorial) {
    const colportorId = cadena(rpc, fila, "colportor_id");
    const lista = porColportor.get(colportorId) ?? [];
    lista.push({
      jornadaId: cadena(rpc, fila, "jornada_id"),
      dia: dia(rpc, fila, "dia"),
      horas: horasONulas(rpc, fila, "horas"),
      acompanante: nombreVisible(
        cadenaONula(rpc, fila, "acompaniante_nombre") ?? "",
        cadenaONula(rpc, fila, "acompaniante_apellido") ?? "",
        CUENTA_SIN_NOMBRE,
      ),
      acompananteEsVos: yo !== null && cadenaONula(rpc, fila, "acompaniante_id") === yo,
      origen: origenDe(rpc, fila),
      cargadoPor: cargadoPorDe(rpc, fila, yo),
      nota: cadenaONula(rpc, fila, "acompaniamiento_nota"),
    });
    porColportor.set(colportorId, lista);
  }
  return porColportor;
}

/** El id de quien tiene la sesión (`mi_perfil()`), para escribir «(vos)» donde el acompañante es el propio coordinador. */
async function miId(cliente: ClienteRpc): Promise<string | null> {
  const rpc = "mi_perfil";
  const [fila] = filas(rpc, await cliente.llamarRpc(rpc, {}));
  return fila ? cadena(rpc, fila, "usuario_id") : null;
}

/**
 * Las jornadas cerradas del colportor, una por jornada: desde la 0177 la base manda una fila por acompañante (una jornada con dos
 * sale dos veces, la que no tiene acompañante una vez con el acompañante en null). Con varios, `acompanante` los nombra a todos
 * y el «(vos)» va en el nombre de quien tiene la sesión; con uno solo, el «(vos)» lo pone la vista como siempre.
 */
function aJornadas(filasCrudas: Objeto[], yo: string | null): JornadaParaAcompanar[] {
  const rpc = "jornadas_cerradas_de_colportor";
  const porJornada = new Map<string, { base: Omit<JornadaParaAcompanar, "acompanante" | "acompananteEsVos" | "acompanantes">; acompanantes: { nombre: string; esVos: boolean }[] }>();
  for (const fila of filasCrudas) {
    const id = cadena(rpc, fila, "jornada_id");
    const acompananteId = cadenaONula(rpc, fila, "acompaniante_id");
    const entrada = porJornada.get(id) ?? { base: { id, dia: dia(rpc, fila, "dia"), horas: numero(rpc, fila, "horas") }, acompanantes: [] };
    if (acompananteId !== null) {
      entrada.acompanantes.push({
        nombre: nombreVisible(cadenaONula(rpc, fila, "acompaniante_nombre") ?? "", cadenaONula(rpc, fila, "acompaniante_apellido") ?? "", CUENTA_SIN_NOMBRE),
        esVos: acompananteId === yo,
      });
    }
    porJornada.set(id, entrada);
  }
  return Array.from(porJornada.values(), ({ base, acompanantes }) => {
    if (acompanantes.length === 0) return { ...base, acompanante: null, acompananteEsVos: false };
    if (acompanantes.length === 1) return { ...base, acompanante: acompanantes[0].nombre, acompananteEsVos: acompanantes[0].esVos, acompanantes };
    return { ...base, acompanante: unirNombres(acompanantes.map((a) => (a.esVos ? `${a.nombre} (vos)` : a.nombre))), acompananteEsVos: false, acompanantes };
  });
}

function textoDeRechazo(error: ErrorSupabase, sinPermiso: string, generico: string): string {
  if (error.codigo === "42501") return sinPermiso;
  return CODIGOS_CON_TEXTO.has(error.codigo) && error.message !== "" ? error.message : generico;
}

type FuentePestana = Pick<
  FuenteDatosEquipo,
  | "obtenerEquipoPorCiudad"
  | "acompanantesDelPanel"
  | "jornadasParaAcompanar"
  | "registrarAcompanamiento"
  | "elegirCarrera"
  | "asignarTipoDeBeca"
> &
  Required<Pick<FuenteDatosEquipo, "quitarDeCampania" | "quitadosDeLaCampania">>;

export function crearFuentePestanaRpc(
  cliente: ClienteRpc,
  ahora: () => Date = () => new Date(),
  campaniaElegida: () => Promise<string | null> = async () => null,
): FuentePestana {
  return {
    async obtenerEquipoPorCiudad(): Promise<DatosEquipoPorCiudad | null> {
      const campania = await campaniaProvisoriaConFechas(cliente, await campaniaElegida());
      if (!campania) return null;
      const argumentos = { p_campania_id: campania.id };

      let respuestas: unknown[];
      try {
        respuestas = await Promise.all([
          llamarRpcPorPaginas(cliente, "ciudades_de_campania", argumentos),
          llamarRpcPorPaginas(cliente, "zonas_por_colportor", argumentos),
          llamarRpcPorPaginas(cliente, "historial_de_acompaniamientos", { ...argumentos, p_colportor_id: null }),
          llamarRpcPorPaginas(cliente, "acompaniamientos_por_colportor", argumentos),
          miId(cliente),
          // Solo para saber quién tiene la cuenta suspendida: `zonas_por_colportor()` no lo trae (#167). Esta no lee una
          // campaña terminada (`CZ011`), que Equipo sí muestra: ahí nadie queda marcado (no hay zonas que asignar).
          llamarRpcPorPaginas(cliente, "colportores_de_campania", argumentos).catch((error: unknown) => {
            if (error instanceof ErrorSupabase && error.codigo === "CZ011") return [];
            throw error;
          }),
          // Las becas (`becas-rpc.ts`): sin sus RPC publicadas o con la campaña terminada vienen en null (sin pestaña «Becas»).
          leerBecas(cliente, campania.id),
          // Los quitados de la campaña (0224): solo los usa el filtro «Dados de baja», así que su falla no tira la pestaña. Sin la RPC
          // publicada, `undefined`: el filtro muestra solo las cuentas dadas de baja, como antes. Con otra falla (la sesión vencida sigue
          // siendo de toda la pestaña), `QUITADOS_NO_LEIDOS`: el filtro avisa y ofrece «Reintentar»; nunca una lista vacía por una caída.
          llamarRpcPorPaginas(cliente, RPC_QUITADOS, argumentos).catch((error: unknown) => {
            if (laRpcNoExiste(error)) return undefined;
            if (causaDe(error) === "sesion-vencida") throw error;
            return QUITADOS_NO_LEIDOS;
          }),
        ]);
      } catch (error) {
        if (campaniaYaNoVigente(error)) return null;
        throw error;
      }
      const [ciudadesCrudas, colportoresCrudos, historialCrudo, tablaCruda, yo, inscriptosCrudos, becas, quitadosCrudos] = respuestas as [
        unknown,
        unknown,
        unknown,
        unknown,
        string | null,
        unknown,
        DatosDeBecas | null,
        unknown,
      ];

      const rpcInscriptos = "colportores_de_campania";
      const suspendidos = new Set<string>();
      for (const fila of filas(rpcInscriptos, inscriptosCrudos)) {
        if (booleano(rpcInscriptos, fila, "suspendido")) suspendidos.add(cadena(rpcInscriptos, fila, "usuario_id"));
      }

      const ciudades = new Map<string, CiudadDeEquipo>();
      for (const fila of filas("ciudades_de_campania", ciudadesCrudas)) {
        const id = cadena("ciudades_de_campania", fila, "ciudad_id");
        ciudades.set(id, { id, nombre: cadena("ciudades_de_campania", fila, "nombre"), departamento: cadenaONula("ciudades_de_campania", fila, "departamento") });
      }

      // `contado_desde` de cada uno; a quien la tabla no trae se le cuenta desde el inicio de la campaña, como decía el diseño.
      const rpcTabla = "acompaniamientos_por_colportor";
      const contadoDesde = new Map<string, string>();
      for (const fila of filas(rpcTabla, tablaCruda)) contadoDesde.set(cadena(rpcTabla, fila, "colportor_id"), dia(rpcTabla, fila, "contado_desde"));

      const acompanamientos = acompanamientosPorColportor(filas("historial_de_acompaniamientos", historialCrudo), yo);
      const rpc = "zonas_por_colportor";
      const colportores: ColportorDeEquipo[] = filas(rpc, colportoresCrudos).map((fila) => {
        const id = cadena(rpc, fila, "colportor_id");
        const ciudadId = cadenaONula(rpc, fila, "ciudad_id");
        const ciudadNombre = cadenaONula(rpc, fila, "ciudad_nombre");
        // Una zona de una ciudad que la lista de la campaña no trae (se dio de baja): la ciudad figura igual.
        if (ciudadId !== null && ciudadNombre !== null && !ciudades.has(ciudadId)) {
          ciudades.set(ciudadId, { id: ciudadId, nombre: ciudadNombre, departamento: null });
        }
        const zonaId = cadenaONula(rpc, fila, "zona_id");
        // 0219 (#343): la persona con la cuenta dada de baja sigue en la lista, con la fecha y quién la dio.
        const baja = bajaDeCuentaDe(rpc, fila);
        return {
          id,
          nombre: nombreVisible(cadena(rpc, fila, "nombre"), cadena(rpc, fila, "apellido"), CUENTA_SIN_NOMBRE),
          ciudadId,
          zonaActual:
            zonaId === null
              ? null
              : {
                  id: zonaId,
                  nombre: cadena(rpc, fila, "zona_nombre"),
                  desde: dia(rpc, fila, "zona_desde"),
                  desdeInicial: booleano(rpc, fila, "zona_desde_inicial"),
                },
          zonasAnteriores: listaDeObjetos(rpc, fila, "zonas_anteriores").map((tramo) => aAnterior(rpc, tramo)),
          casasRegistradas: numero(rpc, fila, "casas_registradas"),
          acompanamientos: acompanamientos.get(id) ?? [],
          contadoDesde: contadoDesde.get(id) ?? campania.fechaInicio,
          ...(suspendidos.has(id) ? { suspendido: true } : {}),
          ...(baja ? { cuentaDadaDeBaja: baja } : {}),
        };
      });

      const quitadosNoLeidos = quitadosCrudos === QUITADOS_NO_LEIDOS;
      const quitados =
        quitadosCrudos === undefined || quitadosNoLeidos
          ? undefined
          : filas(RPC_QUITADOS, quitadosCrudos).map(aQuitado);

      return {
        campaniaId: campania.id,
        campania: campania.nombre,
        campaniaInicio: campania.fechaInicio,
        campaniaFin: campania.fechaFin,
        campaniaTipo: campania.tipo,
        hoy: hoyEnMontevideo(ahora()),
        ciudades: Array.from(ciudades.values()).sort((a, b) => a.nombre.localeCompare(b.nombre, "es")),
        colportores,
        ...(quitados ? { quitados } : {}),
        ...(quitadosNoLeidos ? { quitadosNoLeidos: true } : {}),
        solicitudesPendientes: 0,
        becas,
        // `quitar_de_campania()` ya está publicada (0192): la fila ofrece «Quitar de la campaña».
        sePuedeQuitar: true,
      };
    },

    async quitadosDeLaCampania(campaniaId): Promise<ResultadoQuitados> {
      // El id viene del navegador (atado a la acción): si no es una campaña, no hay a quién leer.
      if (!UUID.test(campaniaId)) return { ok: false, causa: "error" };
      try {
        const crudas = await llamarRpcPorPaginas(cliente, RPC_QUITADOS, { p_campania_id: campaniaId });
        return { ok: true, quitados: crudas.map(aQuitado) };
      } catch (error) {
        if (error instanceof RespuestaInesperada || laRpcNoExiste(error)) return { ok: false, causa: "error" };
        const causa = causaDe(error);
        if (causa === "sesion-vencida") return { ok: false, causa: "sesion-vencida" };
        return { ok: false, causa: causa === "rechazo" ? "error" : "sin-conexion" };
      }
    },

    async elegirCarrera(campaniaId, colportorId, carreraId): Promise<ResultadoBeca> {
      return elegirCarreraRpc(cliente, campaniaId, colportorId, carreraId);
    },

    async asignarTipoDeBeca(campaniaId, colportorId, tipo): Promise<ResultadoBeca> {
      return asignarTipoDeBecaRpc(cliente, campaniaId, colportorId, tipo);
    },

    async quitarDeCampania(campaniaId, colportorId): Promise<ResultadoQuitarDeCampania> {
      // El id del colportor viene del navegador: si no es una cuenta, no está en la campaña (se lo toma como ya quitado).
      if (!UUID.test(colportorId)) return { ok: true, yaEstaba: true };
      try {
        await cliente.llamarRpc("quitar_de_campania", { p_campania_id: campaniaId, p_usuario_id: colportorId });
        return { ok: true };
      } catch (error) {
        // Sin sesión (401 con 42501 o PGRST3xx): vuelve como resultado para que la pantalla diga que hay que volver a entrar.
        if (error instanceof ErrorSupabase && causaDe(error) === "sesion-vencida") {
          return { ok: false, mensaje: MENSAJE_SESION_VENCIDA, sesionVencida: true };
        }
        // La función no está publicada en esa base: no es un permiso negado ni una caída.
        if (laRpcNoExiste(error)) return { ok: false, mensaje: QUITAR_SIN_FUNCION };
        if (!esRechazo(error)) throw error;
        // Ya lo habían quitado (otra pestaña, otro coordinador): para quien mira es lo mismo, la fila se va.
        if (error.codigo === "QC003") return { ok: true, yaEstaba: true };
        if (error.codigo === "42501") return { ok: false, mensaje: SIN_PERMISO_QUITAR };
        if (CODIGOS_DE_QUITAR_CON_TEXTO.has(error.codigo) && error.message !== "") return { ok: false, mensaje: error.message };
        return { ok: false, mensaje: QUITAR_RECHAZADO };
      }
    },

    async acompanantesDelPanel(campaniaId): Promise<ResultadoAcompanantes> {
      const rpc = "acompaniantes_del_panel";
      try {
        const [crudas, yo] = await Promise.all([cliente.llamarRpc(rpc, { p_campania_id: campaniaId }), miId(cliente)]);
        const vistos = new Set<string>();
        const acompanantes = [];
        for (const fila of filas(rpc, crudas)) {
          const id = cadena(rpc, fila, "usuario_id");
          // Quien tiene la sesión es «Yo», no «otro»; y la base puede traer a la misma persona por más de un rol.
          if (id === yo || vistos.has(id)) continue;
          vistos.add(id);
          acompanantes.push({ id, nombre: nombreVisible(cadenaONula(rpc, fila, "nombre") ?? "", cadenaONula(rpc, fila, "apellido") ?? "", CUENTA_SIN_NOMBRE) });
        }
        return { ok: true, acompanantes };
      } catch (error) {
        // Sin la RPC publicada el selector queda como antes (solo los colportores): no es un error que mostrarle a nadie.
        if (laRpcNoExiste(error)) return { ok: true, acompanantes: [] };
        if (esRechazo(error)) return { ok: false, mensaje: textoDeRechazo(error, SIN_PERMISO_ACOMPANANTES, ACOMPANANTES_RECHAZADOS) };
        throw error;
      }
    },

    async jornadasParaAcompanar(campaniaId, colportorId): Promise<ResultadoJornadas> {
      // El id del colportor viene del navegador: si no es una cuenta, no hay jornadas que pedir.
      if (!UUID.test(colportorId)) return { ok: false, mensaje: COLPORTOR_FUERA_DE_CAMPANIA };
      try {
        const [crudas, yo] = await Promise.all([
          llamarRpcPorPaginas(cliente, "jornadas_cerradas_de_colportor", { p_campania_id: campaniaId, p_colportor_id: colportorId }),
          miId(cliente),
        ]);
        return { ok: true, jornadas: aJornadas(filas("jornadas_cerradas_de_colportor", crudas), yo) };
      } catch (error) {
        if (esRechazo(error)) return { ok: false, mensaje: textoDeRechazo(error, SIN_PERMISO_JORNADAS, JORNADAS_RECHAZADAS) };
        throw error;
      }
    },

    async registrarAcompanamiento(campaniaId, jornadaId, datos: DatosDeAcompanamiento = {}): Promise<ResultadoAcompanamiento> {
      if (!UUID.test(jornadaId)) return { ok: false, mensaje: JORNADA_INEXISTENTE, recargar: true };
      // El id del acompañante viene del navegador: si no es una cuenta, no es nadie de la campaña.
      if (datos.acompananteId !== undefined && !UUID.test(datos.acompananteId)) return { ok: false, mensaje: ACOMPANANTE_FUERA_DE_CAMPANIA };
      // La nota se recorta acá igual que en el servidor; el tope se cuenta en caracteres, no en unidades de UTF-16.
      const nota = datos.nota?.trim() ?? "";
      if (Array.from(nota).length > LARGO_MAXIMO_NOTA) return { ok: false, mensaje: NOTA_LARGA };
      try {
        const rpc = "agregar_acompaniamiento";
        // Sin `p_acompaniante_id` es «Yo»; sin `p_nota`, sin nota. Se mandan solo si hay algo: la RPC de antes sigue andando igual.
        const argumentos = {
          p_campania_id: campaniaId,
          p_jornada_id: jornadaId,
          ...(datos.acompananteId !== undefined ? { p_acompaniante_id: datos.acompananteId } : {}),
          ...(nota !== "" ? { p_nota: nota } : {}),
        };
        const [fila] = filas(rpc, await cliente.llamarRpc(rpc, argumentos));
        if (!fila) throw new RespuestaInesperada(rpc, "no devolvió el acompañamiento registrado");
        return {
          ok: true,
          dia: dia(rpc, fila, "dia"),
          acompanante: nombreVisible(
            cadenaONula(rpc, fila, "acompaniante_nombre") ?? "",
            cadenaONula(rpc, fila, "acompaniante_apellido") ?? "",
            CUENTA_SIN_NOMBRE,
          ),
          yaEstaba: booleano(rpc, fila, "ya_estaba"),
          origen: origenDe(rpc, fila),
          nota: cadenaONula(rpc, fila, "acompaniamiento_nota"),
        };
      } catch (error) {
        if (!esRechazo(error)) throw error;
        // La jornada cambió (otra persona la acompañó, la cerraron o ya no es de la campaña): la lista que se ve ya no es cierta.
        const recargar = error.codigo === "JO001" || error.codigo === "JO002" || error.codigo === "JO003";
        return { ok: false, mensaje: textoDeRechazo(error, SIN_PERMISO_REGISTRAR, REGISTRO_RECHAZADO), ...(recargar ? { recargar } : {}) };
      }
    },
  };
}
