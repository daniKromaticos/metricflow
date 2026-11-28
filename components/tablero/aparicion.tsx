import type { ReactNode } from "react";

/**
 * Aparición suave del contenido de una sección al sustituir a su esqueleto. Respeta
 * "reducir movimiento" del sistema.
 */
export function Aparicion({ children }: { children: ReactNode }) {
  return (
    <div className="animate-in fade-in-0 duration-300 ease-out motion-reduce:animate-none">
      {children}
    </div>
  );
}
