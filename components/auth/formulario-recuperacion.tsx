"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Aviso } from "@/components/auth/aviso";
import { Campo } from "@/components/auth/campo";
import { Button } from "@/components/ui/button";
import { solicitarRecuperacion } from "@/lib/auth/acciones";
import { estadoInicial } from "@/lib/auth/formularios";

const enlaceVolver =
  "self-center rounded-sm text-sm text-muted-foreground underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-3 focus-visible:ring-ring/50";

export function FormularioRecuperacion() {
  const [estado, accion, pendiente] = useActionState(solicitarRecuperacion, estadoInicial);

  if (estado.mensaje) {
    return (
      <div className="flex flex-col gap-4">
        <Aviso tipo="exito">{estado.mensaje}</Aviso>
        <Link href="/login" className={enlaceVolver}>
          Volver al inicio de sesión
        </Link>
      </div>
    );
  }

  return (
    <form action={accion} className="flex flex-col gap-4" noValidate>
      <Campo
        nombre="email"
        etiqueta="Email"
        type="email"
        autoComplete="username"
        defaultValue={estado.email}
        error={estado.campos?.email}
        required
      />
      <Button type="submit" size="lg" disabled={pendiente} aria-busy={pendiente}>
        {pendiente ? "Enviando…" : "Enviar enlace"}
      </Button>
      <Link href="/login" className={enlaceVolver}>
        Volver al inicio de sesión
      </Link>
    </form>
  );
}
