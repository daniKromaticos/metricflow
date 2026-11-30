"use server";

import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { usuarios } from "@/db/schema";
import { requireUser } from "@/lib/dal";

/**
 * Marca el tour de bienvenida como visto (al terminarlo o cerrarlo). Solo sobre la fila del
 * propio usuario de la sesión; idempotente (no pisa la primera fecha). Un admin de
 * ALLOWED_EMAILS sin fila no actualiza nada.
 */
export async function marcarTourVisto(): Promise<{ ok: boolean }> {
  // Fuera del try: requireUser() redirige si no hay sesión y Next debe verlo.
  const usuario = await requireUser();
  try {
    await db()
      .update(usuarios)
      .set({ tourVistoEn: new Date() })
      .where(and(eq(usuarios.id, usuario.id), isNull(usuarios.tourVistoEn)));
    return { ok: true };
  } catch (error) {
    console.error("[tour] no se pudo marcar como visto", error instanceof Error ? error.name : "?");
    return { ok: false };
  }
}
