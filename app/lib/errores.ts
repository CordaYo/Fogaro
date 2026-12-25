/** Error esperado, con un mensaje apto para mostrar a la persona. */
export class ErrorDeUso extends Error {
  readonly campo?: string;
  readonly estado: number;
  constructor(mensaje: string, opciones: { campo?: string; estado?: number } = {}) {
    super(mensaje);
    this.campo = opciones.campo;
    this.estado = opciones.estado ?? 422;
  }
}
export const noExiste = () => new ErrorDeUso("Esta publicación ya no está disponible.", { estado: 404 });
