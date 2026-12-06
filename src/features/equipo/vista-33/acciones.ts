import type {
  DatosDeAcompanamiento,
  ResultadoAcompanamiento,
  ResultadoAcompanantes,
  ResultadoBeca,
  ResultadoJornadas,
  ResultadoQuitados,
  ResultadoQuitarDeCampania,
  TipoDeBeca,
} from "@/datos/equipo/contrato";
import type { ColportorDeFicha, ResultadoFicha } from "@/datos/equipo/ficha/contrato";

/**
 * Lo que la vista 33 le pide al servidor después de abrirse (server actions): las jornadas entre las que elegir,
 * registrar el acompañamiento (a nombre de la coordinación o de otro colportor, con una nota opcional), y elegir la carrera o el tipo de beca de un colportor. `campaniaId` queda atado a cada acción, el navegador no lo puede cambiar. Un rechazo de la
 * regla vuelve como `ok: false`; una falla de conexión, como excepción.
 */
export interface AccionesEquipo {
  /**
   * Los coordinadores y administradores para «Quién lo acompañó». Opcional: sin ella (o si falla) el selector ofrece solo
   * a los colportores de la campaña, como antes.
   */
  acompanantesDelPanel?(): Promise<ResultadoAcompanantes>;
  jornadasParaAcompanar(colportorId: string): Promise<ResultadoJornadas>;
  registrarAcompanamiento(jornadaId: string, datos?: DatosDeAcompanamiento): Promise<ResultadoAcompanamiento>;
  elegirCarrera(colportorId: string, carreraId: string): Promise<ResultadoBeca>;
  asignarTipoDeBeca(colportorId: string, tipo: TipoDeBeca | null): Promise<ResultadoBeca>;
  /**
   * «Quitar de la campaña» (HU-CAM-005). Opcional: sin ella (o sin `sePuedeQuitar` en los datos) la fila no ofrece el botón.
   */
  quitarDeCampania?(colportorId: string): Promise<ResultadoQuitarDeCampania>;
  /**
   * Vuelve a leer a quienes se quitó de la campaña: el «Reintentar» del filtro «Dados de baja» cuando la primera lectura falló (0224).
   * Opcional: sin ella el aviso no ofrece el botón.
   */
  quitadosDeLaCampania?(): Promise<ResultadoQuitados>;
  /**
   * La ficha de un colportor (vista 33 · F, #82). Opcional: sin ella el nombre de cada fila es solo texto, no abre nada.
   */
  obtenerFicha?(colportor: ColportorDeFicha): Promise<ResultadoFicha>;
}
