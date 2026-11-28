"use client";

const FORMATO = new Intl.DateTimeFormat("es", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

/**
 * Último inicio de sesión. Se formatea en el navegador para usar la zona horaria de quien mira;
 * el servidor puede renderizar otra hora, por eso se suprime el aviso de hidratación.
 */
export function UltimaConexion({ fecha }: { fecha: string | null }) {
  if (!fecha) return <span className="text-xs text-muted-foreground">Nunca</span>;
  return (
    <time dateTime={fecha} className="text-xs whitespace-nowrap" suppressHydrationWarning>
      {FORMATO.format(new Date(fecha))}
    </time>
  );
}
