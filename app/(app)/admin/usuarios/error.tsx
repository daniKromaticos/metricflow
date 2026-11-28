"use client";

import { useEffect } from "react";
import { TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

// Frontera de errores del panel de usuarios. No se muestra el mensaje original.
export default function ErrorUsuarios({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col items-start gap-3 px-4 py-10 sm:px-6">
      <TriangleAlert className="size-6 text-destructive" aria-hidden="true" />
      <h1 className="text-2xl font-semibold tracking-tight">No pudimos cargar los usuarios</h1>
      <p role="alert" className="max-w-prose text-sm text-muted-foreground">
        Ocurrió un problema al obtener la lista. Puedes intentarlo de nuevo; si persiste, avisa al
        equipo de desarrollo.
      </p>
      <Button variant="outline" onClick={() => retry()}>
        Reintentar
      </Button>
    </main>
  );
}
