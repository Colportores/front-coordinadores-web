import type {
  CifrasAnteriores,
  CifrasDeFicha,
  ColportorDeFicha,
  FichaDelColportor,
  FilaDeFicha,
  FuenteDatosFicha,
  MapaDeFicha,
  PeriodoDeLaFicha,
} from "@/datos/equipo/ficha/contrato";
import type { FuenteDatosZonas } from "@/datos/equipo/zonas/contrato";
import type { EstadoJornada, FuenteDatosInicio } from "@/datos/inicio/contrato";
import { bajaDeCuentaDe } from "@/datos/supabase/baja-de-cuenta";
import { campaniaProvisoriaConFechas } from "@/datos/supabase/campania-provisoria";
import { ErrorSupabase, type ClienteRpc } from "@/datos/supabase/cliente";
import { llamarRpcPorPaginas } from "@/datos/supabase/paginas";
import {
  cadena,
  cadenaONula,
  filas,
  nombreVisible,
  numero,
  RespuestaInesperada,
  type Objeto,
} from "@/datos/supabase/respuesta";
import { diasDeTrabajo } from "@/datos/equipo/ficha/dias-de-trabajo";
import { diasEntre, hoyEnMontevideo, lunesDe, sumarDias } from "@/lib/dias";

/**
 * Fuente de la ficha del colportor (vista 33 · F, HU-CAM-008, front-coordinadores-web#82) contra las RPC de Supabase (ADR-013).
 * No tiene una RPC propia: arma la ficha con las que ya usan Equipo, Inicio y Reportes, filtradas a una sola persona.
 *
 *   · `zonas_por_colportor()` (0047/0062/0219): su zona de hoy, desde cuándo, su ciudad y si la cuenta está dada de baja.
 *     Quien no figura ahí ya no está en la campaña: la ficha es `null`.
 *   · `ventas_por_ciudad_y_colportor()` (0061/0215) y `horas_por_ciudad_y_colportor()` (0060), con `p_colportor_ids` en ese
 *     colportor, por semana desde el primer día de la campaña y por día los últimos siete: visitas, casas, presentaciones,
 *     ventas, monto y horas. Una semana o un día sin fila es una semana o un día sin datos: va con ceros.
 *   · `tablero_de_inicio()` (por la fuente de Inicio): si hoy está en jornada y cuándo llegó su última sincronización.
 *   · La fuente de zonas (vista 24): la forma de su zona y sus casas (`casas_de_la_ciudad()` filtradas a esa zona), con la
 *     dirección del lugar. Nunca nombres ni teléfonos de clientes.
 *
 * «Esta semana» son las cifras de la última semana COMPLETA (de lunes a sábado en pantalla, como el diseño) comparadas con la
 * anterior; si la campaña todavía no cerró ninguna, la que está en curso. «Campaña» suma las semanas; las casas visitadas son las
 * de su zona que ya no están en «Sin visita» (una casa se cuenta una vez aunque tenga varias visitas: no se arma sumando semanas).
 *
 * Lo cobrado es V2 (la RPC lo manda en `null`): sin cobros no hay «% por cobrar» y la pantalla pone «—».
 *
 * Una falla de conexión, de servicio o de sesión, y un rechazo de la base, salen como excepción. Solo una campaña que ya no
 * existe (`CZ001`, `CZ011`) o que todavía no empezó es «sin ficha» (`null`).
 */

const RPC_INSCRIPTOS = "zonas_por_colportor";
const RPC_VENTAS = "ventas_por_ciudad_y_colportor";
const RPC_HORAS = "horas_por_ciudad_y_colportor";

/** Lo más largo que acepta la RPC por pedido (`22023` si se pasa): una campaña permanente se mira por su último año. */
export const TOPE_DIAS_FICHA = 366;

const ESTADO_DE_CASA_SIN_VISITA = "SIN_VISITA";

function campaniaYaNoVigente(error: unknown): boolean {
  return (
    error instanceof ErrorSupabase &&
    (error.codigo === "CZ001" || error.codigo === "CZ011")
  );
}

function numeroONulo(rpc: string, fila: Objeto, campo: string): number | null {
  const valor = fila[campo];
  if (valor === null || valor === undefined) return null;
  if (typeof valor !== "number" || !Number.isFinite(valor))
    throw new RespuestaInesperada(rpc, `\`${campo}\` no es un número ni null`);
  return valor;
}

const aPesos = (centavos: number) => Math.round(centavos) / 100;

/** Lo que una semana o un día lleva de cada cifra, ya en $U. */
interface Cuenta {
  horas: number;
  jornadas: number;
  visitas: number;
  casas: number;
  presentaciones: number;
  ventas: number;
  montoPesos: number;
  /** `null`: la base no lo sabe (V2). */
  cobradoPesos: number | null;
}

const VACIA: Cuenta = {
  horas: 0,
  jornadas: 0,
  visitas: 0,
  casas: 0,
  presentaciones: 0,
  ventas: 0,
  montoPesos: 0,
  cobradoPesos: null,
};

function cuentasDe(
  rpcVentas: string,
  ventas: Objeto[],
  rpcHoras: string,
  horas: Objeto[],
  aClave: (dia: string) => string = (dia) => dia,
): Map<string, Cuenta> {
  const cuentas = new Map<string, Cuenta>();
  const de = (clave: string) => cuentas.get(clave) ?? { ...VACIA };
  // Una fila por ciudad: quien cambió de ciudad a mitad de período tiene dos (o más) del mismo día o semana, y se suman. Las casas
  // son de ciudades distintas, así que también suman.
  for (const fila of ventas) {
    const clave = aClave(cadena(rpcVentas, fila, "periodo_inicio"));
    const antes = de(clave);
    const cobrado = numeroONulo(rpcVentas, fila, "cobrado");
    cuentas.set(clave, {
      ...antes,
      visitas: antes.visitas + numero(rpcVentas, fila, "visitas"),
      casas: antes.casas + numero(rpcVentas, fila, "casas"),
      presentaciones: antes.presentaciones + numero(rpcVentas, fila, "presentaciones"),
      ventas: antes.ventas + numero(rpcVentas, fila, "ventas"),
      montoPesos: Math.round((antes.montoPesos + aPesos(numero(rpcVentas, fila, "monto_total"))) * 100) / 100,
      cobradoPesos: cobrado === null ? antes.cobradoPesos : (antes.cobradoPesos ?? 0) + aPesos(cobrado),
    });
  }
  for (const fila of horas) {
    const clave = aClave(cadena(rpcHoras, fila, "periodo_inicio"));
    const jornadas = numero(rpcHoras, fila, "jornadas");
    if (jornadas <= 0) continue;
    const antes = de(clave);
    cuentas.set(clave, {
      ...antes,
      horas: Math.round((antes.horas + numero(rpcHoras, fila, "horas")) * 100) / 100,
      jornadas: antes.jornadas + jornadas,
    });
  }
  return cuentas;
}

function porCobrarDe(
  montoPesos: number,
  cobradoPesos: number | null,
): { pesos: number | null; porcentaje: number | null } {
  if (cobradoPesos === null || montoPesos <= 0)
    return { pesos: null, porcentaje: null };
  const pesos = Math.max(montoPesos - cobradoPesos, 0);
  return { pesos, porcentaje: Math.round((pesos / montoPesos) * 100) };
}

function anteriorDe(c: Cuenta): CifrasAnteriores {
  return {
    casasVisitadas: c.casas,
    visitas: c.visitas,
    presentaciones: c.presentaciones,
    ventas: c.ventas,
    porCobrarPorcentaje: porCobrarDe(c.montoPesos, c.cobradoPesos).porcentaje,
  };
}

function cifrasDe(
  c: Cuenta,
  casasEnLaZona: number | null,
  anterior: Cuenta | null,
): CifrasDeFicha {
  const porCobrar = porCobrarDe(c.montoPesos, c.cobradoPesos);
  return {
    casasVisitadas: c.casas,
    casasEnLaZona,
    visitas: c.visitas,
    presentaciones: c.presentaciones,
    ventas: c.ventas,
    montoPesos: c.montoPesos,
    porCobrarPesos: porCobrar.pesos,
    porCobrarPorcentaje: porCobrar.porcentaje,
    anterior: anterior ? anteriorDe(anterior) : null,
  };
}

function suma(cuentas: readonly Cuenta[]): Cuenta {
  const total: Cuenta = { ...VACIA };
  let cobrado: number | null = null;
  for (const c of cuentas) {
    total.horas += c.horas;
    total.jornadas += c.jornadas;
    total.visitas += c.visitas;
    total.casas += c.casas;
    total.presentaciones += c.presentaciones;
    total.ventas += c.ventas;
    total.montoPesos += c.montoPesos;
    if (c.cobradoPesos !== null) cobrado = (cobrado ?? 0) + c.cobradoPesos;
  }
  total.horas = Math.round(total.horas * 100) / 100;
  total.montoPesos = Math.round(total.montoPesos * 100) / 100;
  total.cobradoPesos = cobrado;
  return total;
}

function fila(
  desde: string,
  c: Cuenta,
  enCurso: boolean,
  extra: Partial<FilaDeFicha> = {},
): FilaDeFicha {
  const sinJornada = c.jornadas === 0 && c.visitas === 0 && c.ventas === 0;
  return {
    desde,
    enCurso,
    sinJornada,
    horas: c.jornadas > 0 ? c.horas : null,
    casas: c.casas,
    presentaciones: c.presentaciones,
    ventas: c.ventas,
    montoPesos: c.montoPesos,
    ...extra,
  };
}

/** El lunes de cada semana de la campaña, de la más vieja a la más nueva (la que contiene `hoy` es la última). */
function lunesDeLaCampania(desde: string, hoy: string): string[] {
  const lunes: string[] = [];
  for (let l = lunesDe(desde); l <= hoy; l = sumarDias(l, 7)) lunes.push(l);
  return lunes;
}

async function mapaDe(
  zonas: FuenteDatosZonas,
  campaniaId: string,
  zonaId: string | null,
  zonaDesde: string | null,
): Promise<MapaDeFicha | null> {
  if (zonaId === null) return null;
  const datos = await zonas.obtenerZonas();
  const ciudad = datos?.ciudades.find((c) =>
    c.zonas.some((z) => z.id === zonaId),
  );
  const zona = ciudad?.zonas.find((z) => z.id === zonaId);
  if (!datos || !ciudad || !zona) return null;
  const casas = (await zonas.casasDeLaCiudad(campaniaId, ciudad.id)).filter(
    (c) => c.zonaIds.includes(zonaId),
  );
  // Solo la zona de ella en el mapa: el resto de la ciudad no va en lo que viaja a la pantalla.
  return {
    ciudad: { ...ciudad, zonas: [zona], colportores: [] },
    zona,
    zonaDesde,
    casas,
  };
}

export interface DependenciasDeFicha {
  campaniaElegida?: () => Promise<string | null>;
  zonas: FuenteDatosZonas;
  inicio: FuenteDatosInicio;
  ahora?: () => Date;
}

export function crearFuenteFichaRpc(
  cliente: ClienteRpc,
  {
    campaniaElegida = async () => null,
    zonas,
    inicio,
    ahora = () => new Date(),
  }: DependenciasDeFicha,
): FuenteDatosFicha {
  async function leer(
    rpc: string,
    campaniaId: string,
    desde: string,
    hasta: string,
    agrupar: "dia" | "semana",
    colportorId: string,
  ): Promise<Objeto[]> {
    return filas(
      rpc,
      await cliente.llamarRpc(rpc, {
        p_campania_id: campaniaId,
        p_desde: desde,
        p_hasta: hasta,
        p_agrupar: agrupar,
        p_ciudad_id: null,
        p_colportor_ids: [colportorId],
      }),
    );
  }

  async function obtenerFicha(
    colportor: ColportorDeFicha,
  ): Promise<FichaDelColportor | null> {
    const campania = await campaniaProvisoriaConFechas(
      cliente,
      await campaniaElegida(),
    );
    if (!campania) return null;
    const hoy = hoyEnMontevideo(ahora());
    // Una campaña por empezar no tiene nada que leer (la RPC rechazaría un rango al revés).
    if (campania.fechaInicio > hoy) return null;
    const hasta =
      campania.fechaFin !== null && campania.fechaFin < hoy
        ? campania.fechaFin
        : hoy;
    const desdeCampania =
      diasEntre(campania.fechaInicio, hasta) + 1 > TOPE_DIAS_FICHA
        ? sumarDias(hasta, -(TOPE_DIAS_FICHA - 1))
        : campania.fechaInicio;
    // Las últimas jornadas son los últimos siete días de trabajo (de lunes a sábado: el domingo no figura, como en el diseño).
    const dias = diasDeTrabajo(hasta, desdeCampania);
    const desdeJornadas = dias[dias.length - 1] ?? hasta;

    try {
      const [
        inscriptos,
        ventasSemana,
        horasSemana,
        ventasDia,
        horasDia,
        tablero,
      ] = await Promise.all([
        llamarRpcPorPaginas(cliente, RPC_INSCRIPTOS, {
          p_campania_id: campania.id,
        }),
        leer(
          RPC_VENTAS,
          campania.id,
          desdeCampania,
          hasta,
          "semana",
          colportor.id,
        ),
        leer(
          RPC_HORAS,
          campania.id,
          desdeCampania,
          hasta,
          "semana",
          colportor.id,
        ),
        leer(
          RPC_VENTAS,
          campania.id,
          desdeJornadas,
          hasta,
          "dia",
          colportor.id,
        ),
        leer(RPC_HORAS, campania.id, desdeJornadas, hasta, "dia", colportor.id),
        inicio.obtenerTablero({ campaniaId: campania.id }),
      ]);

      const propia = filas(RPC_INSCRIPTOS, inscriptos).find(
        (f) => f.colportor_id === colportor.id,
      );
      if (!propia) return null;

      const zonaId = cadenaONula(RPC_INSCRIPTOS, propia, "zona_id");
      const zonaDesde = cadenaONula(RPC_INSCRIPTOS, propia, "zona_desde");
      const mapa = await mapaDe(zonas, campania.id, zonaId, zonaDesde);
      const casasEnLaZona = mapa ? mapa.casas.length : null;
      const casasVisitadas = mapa
        ? mapa.casas.filter((c) => c.estado !== ESTADO_DE_CASA_SIN_VISITA)
            .length
        : null;

      // De hoy: si está en jornada y cuándo llegó su última sincronización (Inicio). Quien no figura, todavía no hizo nada.
      const delDia =
        tablero?.ciudades
          .flatMap((c) => c.colportores)
          .find((c) => c.id === colportor.id) ??
        tablero?.sinZona.find((c) => c.id === colportor.id) ??
        null;
      const estadoDeJornada: EstadoJornada = delDia?.estado ?? "sin-iniciar";
      const ciudadDelTablero = tablero?.ciudades.find((c) =>
        c.colportores.some((x) => x.id === colportor.id),
      );

      // Semanas, de la más vieja a la más nueva, cada una con sus cuentas (sin fila: cero).
      // La primera semana puede empezar a mitad de semana: se junta por su lunes.
      const porSemana = cuentasDe(
        RPC_VENTAS,
        ventasSemana,
        RPC_HORAS,
        horasSemana,
        lunesDe,
      );
      const lunes = lunesDeLaCampania(desdeCampania, hasta);
      const numeroDe = (l: string) =>
        Math.floor(diasEntre(lunesDe(campania.fechaInicio), l) / 7) + 1;
      const semanas = lunes.map((l) => ({
        lunes: l,
        numero: numeroDe(l),
        cuenta: porSemana.get(l) ?? { ...VACIA },
        enCurso: sumarDias(l, 6) >= hoy,
      }));
      const completas = semanas.filter((s) => !s.enCurso);
      const elegida =
        completas[completas.length - 1] ?? semanas[semanas.length - 1];
      const previa = semanas[semanas.indexOf(elegida) - 1] ?? null;
      const actual = semanas[semanas.length - 1];

      const porDia = cuentasDe(RPC_VENTAS, ventasDia, RPC_HORAS, horasDia);
      const jornadas = dias.map((d) =>
        fila(d, porDia.get(d) ?? { ...VACIA }, d === hoy),
      );

      const total = suma(semanas.map((s) => s.cuenta));
      const semana: PeriodoDeLaFicha = {
        cifras: cifrasDe(elegida.cuenta, casasEnLaZona, previa?.cuenta ?? null),
        filas: jornadas,
        semana: {
          numero: elegida.numero,
          desde: elegida.lunes,
          hasta: sumarDias(elegida.lunes, 5),
          enCurso: elegida.enCurso,
          actual: actual.numero,
        },
      };
      const campaniaPeriodo: PeriodoDeLaFicha = {
        cifras: cifrasDe(
          { ...total, casas: casasVisitadas ?? total.casas },
          casasEnLaZona,
          null,
        ),
        filas: [...semanas]
          .reverse()
          .map((s) => fila(s.lunes, s.cuenta, s.enCurso, { semana: s.numero })),
      };

      return {
        id: colportor.id,
        nombre: nombreVisible(
          cadena(RPC_INSCRIPTOS, propia, "nombre"),
          cadena(RPC_INSCRIPTOS, propia, "apellido"),
          colportor.nombre,
        ),
        ciudad: cadenaONula(RPC_INSCRIPTOS, propia, "ciudad_nombre"),
        departamento: ciudadDelTablero?.departamento ?? null,
        nombreDeLaCampania: campania.nombre,
        enLaCampaniaDesde: campania.fechaInicio,
        estadoDeJornada,
        jornadaDesde: null,
        ultimoPushAt: delDia?.ultimoPushAt ?? null,
        cuentaDadaDeBaja: bajaDeCuentaDe(RPC_INSCRIPTOS, propia),
        sinJornadas:
          total.jornadas === 0 &&
          total.visitas === 0 &&
          total.ventas === 0 &&
          estadoDeJornada === "sin-iniciar",
        mapa,
        semana,
        campania: campaniaPeriodo,
        calculadaA: ahora().toISOString(),
      };
    } catch (error) {
      if (campaniaYaNoVigente(error)) return null;
      throw error;
    }
  }

  return { obtenerFicha };
}
