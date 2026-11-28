import { DatosUsuario, type Rol, type SeccionTablero } from "@/lib/contracts";

export const ETIQUETA_ROL: Record<Rol, string> = {
  admin: "Admin",
  equipo: "Equipo",
  cliente: "Cliente",
};

export const DESCRIPCION_ROL: Record<Rol, string> = {
  admin: "Ve todo, opera y gestiona usuarios.",
  equipo: "Ve y opera todos los clientes.",
  cliente: "Solo ve su cliente y las secciones que elijas.",
};

export const ETIQUETA_SECCION: Record<SeccionTablero, string> = {
  resumen: "Resumen",
  seo: "SEO",
  trafico: "Tráfico",
  anuncios: "Anuncios",
  tendencias: "Tendencias",
  geo: "GEO",
  reportes: "Reportes",
};

/** Secciones que aún no existen en el tablero: se muestran deshabilitadas. */
export const SECCIONES_PROXIMAMENTE: readonly SeccionTablero[] = ["reportes"];

/** Estado editable de los campos de acceso (rol, cliente y secciones). */
export type ValorAcceso = {
  rol: Rol;
  clienteId: string | null;
  secciones: SeccionTablero[];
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
          secciones: valor.secciones,
        }
      : { email: correo, rol: valor.rol };
  const r = DatosUsuario.safeParse(candidato);
  if (r.success) return { ok: true, datos: r.data };
  return { ok: false, mensaje: r.error.issues[0]?.message ?? "Datos inválidos." };
}

/** Nombres cortos para los chips de la tabla (los mismos que las pestañas del tablero). */
export const ETIQUETA_SECCION_CORTA: Record<SeccionTablero, string> = {
  resumen: "Resumen",
  seo: "Google",
  trafico: "Tráfico",
  anuncios: "Anuncios",
  tendencias: "Tendencias",
  geo: "GEO",
  reportes: "Reportes",
};
