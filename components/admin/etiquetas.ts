import { DatosUsuario, type Rol } from "@/lib/contracts";

export const ETIQUETA_ROL: Record<Rol, string> = {
  admin: "Admin",
  equipo: "Equipo",
  cliente: "Cliente",
};

export const DESCRIPCION_ROL: Record<Rol, string> = {
  admin: "Ve todo, opera y gestiona usuarios.",
  equipo: "Ve y opera todos los clientes.",
  cliente: "Solo ve su cliente (o los que le asignes).",
};

/** Estado editable de los campos de acceso (rol, cliente principal y otros clientes). */
export type ValorAcceso = {
  rol: Rol;
  clienteId: string | null;
  /** Ids de los otros workspaces que ve un usuario cliente (nunca incluye el principal). */
  clientesAdicionales: string[];
};

/** Valida con el contrato y devuelve los datos listos para enviar o el primer error en español. */
export function validarAcceso(
  email: string,
  valor: ValorAcceso,
): { ok: true; datos: DatosUsuario } | { ok: false; mensaje: string } {
  const correo = email.trim();
  const candidato =
    valor.rol === "cliente"
      ? {
          email: correo,
          rol: valor.rol,
          clienteId: valor.clienteId ?? "",
          clientesAdicionales: valor.clientesAdicionales,
        }
      : { email: correo, rol: valor.rol };
  const r = DatosUsuario.safeParse(candidato);
  if (r.success) return { ok: true, datos: r.data };
  return { ok: false, mensaje: r.error.issues[0]?.message ?? "Datos inválidos." };
}
