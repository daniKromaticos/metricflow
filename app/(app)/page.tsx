import { Suspense } from "react";
import { requireUser } from "@/lib/dal";

// Placeholder de la Fase 1. La vista general real llega en T-12.
export default function Inicio() {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-10 sm:px-6">
      <Suspense
        fallback={<div className="h-8 w-48 animate-pulse rounded bg-muted" aria-hidden="true" />}
      >
        <Saludo />
      </Suspense>
      <p className="mt-2 text-sm text-muted-foreground">
        La vista general de tus clientes llega en la tarea T-12.
      </p>
    </main>
  );
}

async function Saludo() {
  const usuario = await requireUser();
  return (
    <h1 className="text-2xl font-semibold tracking-tight">
      Bienvenido/a, <span className="text-muted-foreground">{usuario.email}</span>
    </h1>
  );
}
