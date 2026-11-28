"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Aviso } from "@/components/auth/aviso";
import { Campo } from "@/components/auth/campo";
import { Button } from "@/components/ui/button";
import { iniciarSesion } from "@/lib/auth/acciones";
import { estadoInicial } from "@/lib/auth/formularios";

export function FormularioLogin({ siguiente }: { siguiente: string }) {
  const [estado, accion, pendiente] = useActionState(iniciarSesion, estadoInicial);

  return (
    <form action={accion} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="next" value={siguiente} />
      {estado.error ? <Aviso tipo="error">{estado.error}</Aviso> : null}
      <Campo
        nombre="email"
        etiqueta="Email"
        type="email"
        autoComplete="username"
        defaultValue={estado.email}
        error={estado.campos?.email}
        required
      />
      <Campo
        nombre="password"
        etiqueta="Contraseña"
        type="password"
        autoComplete="current-password"
        error={estado.campos?.password}
        required
      />
      <Button type="submit" size="lg" disabled={pendiente} aria-busy={pendiente}>
        {pendiente ? "Entrando…" : "Entrar"}
      </Button>
      <Link
        href="/recuperar-contrasena"
        className="self-center rounded-sm text-sm text-muted-foreground underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        ¿Olvidaste tu contraseña?
      </Link>
    </form>
  );
}
