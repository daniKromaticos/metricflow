import type { Rol, SeccionTablero } from "@/lib/contracts";

/** Estado de acceso de una cuenta, tal como se muestra en el panel. */
export type EstadoUsuario = "activo" | "desactivado" | "pendiente";

/** Fila del panel de usuarios. `id` es null solo para admins de arranque sin fila en `usuarios`. */
export type UsuarioListado = {
  id: string | null;
  email: string;
  rol: Rol;
  clienteId: string | null;
  clienteNombre: string | null;
  /** Otros workspaces que ve un usuario cliente (no archivados, por nombre); [] si no es cliente. */
  clientesAdicionales: { id: string; nombre: string }[];
  secciones: SeccionTablero[];
  estado: EstadoUsuario;
  invitadoPor: string | null;
  /** Email de ALLOWED_EMAILS: admin de arranque, solo lectura en el panel. */
  esArranque: boolean;
  /** Último inicio de sesión (ISO 8601, de auth.users.last_sign_in_at); null si nunca entró. */
  ultimaConexion: string | null;
};

/** Cliente (no archivado) al que se puede asignar un usuario de rol cliente. */
export type ClienteAsignable = { id: string; nombre: string };

/** Resultado de las Server Actions del panel. */
export type ResultadoAdmin<T = object> = ({ ok: true } & T) | { ok: false; mensaje: string };
