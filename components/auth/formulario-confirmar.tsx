"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Aviso } from "@/components/auth/aviso";
import { Button } from "@/components/ui/button";
import { confirmarEnlace } from "@/lib/auth/acciones";
import { estadoInicial } from "@/lib/auth/formularios";

type Props = { tokenHash: string; tipo: "invite" | "recovery"; siguiente: string };

/** Botón que canjea el enlace del correo por POST (ver confirmarEnlace). */
export function FormularioConfirmar({ tokenHash, tipo, siguiente }: Props) {
  const [estado, accion, pendiente] = useActionState(confirmarEnlace, estadoInicial);

  if (estado.error) {
    return (
      <div className="flex flex-col gap-4">
        <Aviso tipo="error">{estado.error}</Aviso>
        <EnlaceRecuperar />
      </div>
    );
  }

  return (
    <form action={accion} className="flex flex-col gap-4">
      <input type="hidden" name="token_hash" value={tokenHash} />
      <input type="hidden" name="type" value={tipo} />
      <input type="hidden" name="next" value={siguiente} />
      <Button type="submit" size="lg" disabled={pendiente} aria-busy={pendiente}>
        {pendiente ? "Verificando…" : "Continuar"}
      </Button>
    </form>
  );
}

export function EnlaceRecuperar() {
  return (
    <Link
      href="/recuperar-contrasena"
      className="self-center rounded-sm text-sm text-muted-foreground underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      Pedir un enlace nuevo
    </Link>
  );
}
