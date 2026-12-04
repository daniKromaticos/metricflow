import "server-only";

import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { usuarios, usuariosClientes } from "@/db/schema";
import type { FilaUsuario } from "./autorizacion";
import { leerConReintento } from "./reintento";

/** Estado de la cuenta para decidir el acceso. */
export type CuentaAcceso = {
  /** auth.users.email_confirmed_at no es null (fuente fiable, no el JWT). */
  emailConfirmado: boolean;
  /** Fila de `usuarios`, o null si no tiene perfil (p. ej. admin de arranque). */
  perfil: FilaUsuario | null;
};

/**
 * Cuenta de Supabase Auth + perfil de acceso, en UNA consulta. Lo lee lib/dal.ts en cada
 * request, antes de decidir permisos: por eso NO llama a requireUser() (es parte de la
 * puerta). Requiere que DATABASE_URL pueda leer auth.users (el rol postgres puede).
 */
export async function buscarCuenta(id: string): Promise<CuentaAcceso> {
  // Es la puerta de CADA request: un corte puntual del pooler no debe tumbar la página.
  return leerConReintento("dal", () => leerCuenta(id));
}

async function leerCuenta(id: string): Promise<CuentaAcceso> {
  const filas = await db().execute<{
    email_confirmado: boolean;
    id: string | null;
    email: string | null;
    rol: FilaUsuario["rol"] | null;
    client_id: string | null;
    secciones: string[] | null;
    activo: boolean | null;
    clientes_adicionales: string[] | null;
  }>(sql`
    select au.email_confirmed_at is not null as email_confirmado,
           u.id, u.email, u.rol, u.client_id, u.secciones, u.activo,
           array(
             select uc.client_id::text from ${usuariosClientes} uc
             where uc.usuario_id = u.id order by uc.client_id
           ) as clientes_adicionales
    from auth.users au
    left join ${usuarios} u on u.id = au.id
    where au.id = ${id}
    limit 1
  `);
  const fila = [...filas][0];
  if (!fila) return { emailConfirmado: false, perfil: null };
  return {
    emailConfirmado: fila.email_confirmado,
    perfil:
      fila.id && fila.email && fila.rol && fila.activo !== null
        ? {
            id: fila.id,
            email: fila.email,
            rol: fila.rol,
            clientId: fila.client_id,
            clientesAdicionales: fila.clientes_adicionales ?? [],
            secciones: fila.secciones ?? [],
            activo: fila.activo,
          }
        : null,
  };
}

/**
 * ¿Este email tiene una cuenta activa en `usuarios`? Para la recuperación de contraseña
 * (solo se envía el correo a cuentas con acceso). Tampoco llama a requireUser(): se usa
 * antes de que exista sesión.
 */
export async function emailConPerfilActivo(email: string): Promise<boolean> {
  const [fila] = await db()
    .select({ id: usuarios.id })
    .from(usuarios)
    .where(and(eq(usuarios.email, email.trim().toLowerCase()), eq(usuarios.activo, true)))
    .limit(1);
  return fila !== undefined;
}
