/**
 * Único punto de selección de la fuente de datos de la ficha del colportor (vista 33 · F). Las vistas importan `fuenteFicha`.
 *
 * Igual que Equipo, Inicio y Zonas: con `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_ANON_KEY` (`src/auth/modo.ts`) la fuente
 * arma la ficha con las RPC y la sesión de la coordinadora que entró; el puente de la demo (#45) solo vale sin ellas y en
 * desarrollo. En cualquier build de producción la configuración se ignora y queda la simulada, igual que en el sitio de prueba.
 */
import { modoDeAcceso } from "@/auth/modo";
import type { FuenteDatosFicha } from "@/datos/equipo/ficha/contrato";
import { crearFuenteFichaRpc } from "@/datos/equipo/ficha/rpc";
import { fuenteFichaSimulada } from "@/datos/equipo/ficha/simulado";
import { crearFuenteZonasRpc } from "@/datos/equipo/zonas/rpc";
import { crearFuenteInicioRpc } from "@/datos/inicio/rpc";
import { leerCampaniaElegida } from "@/datos/shell/campania-elegida-servidor";
import { crearClienteSupabase } from "@/datos/supabase/cliente";
import { leerConfigSupabase } from "@/datos/supabase/config";
import { fuenteDeSesion } from "@/datos/supabase/fuente-de-sesion";

export type {
  AccionesFicha,
  CifrasAnteriores,
  CifrasDeFicha,
  ColportorDeFicha,
  FichaDelColportor,
  FilaDeFicha,
  FuenteDatosFicha,
  MapaDeFicha,
  OrigenDeFicha,
  PeriodoDeFicha,
  PeriodoDeLaFicha,
  ResultadoFicha,
} from "@/datos/equipo/ficha/contrato";

const configSupabase = leerConfigSupabase();

const conCliente = (cliente: Parameters<typeof crearFuenteZonasRpc>[0]) =>
  crearFuenteFichaRpc(cliente, {
    campaniaElegida: leerCampaniaElegida,
    zonas: crearFuenteZonasRpc(cliente, leerCampaniaElegida),
    inicio: crearFuenteInicioRpc(cliente, leerCampaniaElegida),
  });

export const fuenteFicha: FuenteDatosFicha =
  modoDeAcceso() !== "apagado"
    ? fuenteDeSesion(conCliente)
    : configSupabase
      ? conCliente(crearClienteSupabase(configSupabase))
      : fuenteFichaSimulada;
