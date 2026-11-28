import "server-only";

/** Error de GA4 con mensaje en español para el equipo (sin secretos): se puede mostrar tal cual. */
export class ErrorGa4 extends Error {
  constructor(
    mensaje: string,
    readonly codigo: "permiso" | "api-deshabilitada" | "cuota" | "credenciales" | "otro",
  ) {
    super(mensaje);
    this.name = "ErrorGa4";
  }
}
