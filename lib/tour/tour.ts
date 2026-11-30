import "server-only";

import { eq } from "drizzle-orm";
import { db } from "@/db";
import { usuarios } from "@/db/schema";
import { requireUser } from "@/lib/dal";

/**
 * ¿Hay que mostrarle el tour de bienvenida automáticamente? Solo al rol cliente que aún no lo
 * ha visto (usuarios.tour_visto_en NULL). La agencia lo abre a mano desde «Ver recorrido».
 */
export async function tourPendiente(): Promise<boolean> {
  const usuario = await requireUser();
  if (usuario.rol !== "cliente") return false;
  const [fila] = await db()
    .select({ tourVistoEn: usuarios.tourVistoEn })
    .from(usuarios)
    .where(eq(usuarios.id, usuario.id))
    .limit(1);
  return fila !== undefined && fila.tourVistoEn === null;
}
