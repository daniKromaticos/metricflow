import type { ReactNode } from "react";
import type { EstadoConexionGa4 } from "@/lib/sources/ga4-conexion";
import { TarjetaConexion, TarjetaConexionCargando } from "./tarjeta-conexion";

/** Estado de la conexión GA4 del cliente; el formulario (selector y sincronizar) llega como children. */
export function TarjetaGa4({
  conexion,
  nombrePropiedad,
  ahora,
  children,
}: {
  conexion: EstadoConexionGa4 | null;
  /** Nombre legible de la propiedad conectada, si se pudo resolver. */
  nombrePropiedad: string | null;
  ahora: Date;
  children: ReactNode;
}) {
  return (
    <TarjetaConexion
      titulo="Google Analytics 4"
      descripcion="Sesiones, usuarios y conversiones del sitio del cliente, por canal y campaña."
      etiquetaRecurso="Propiedad"
      idRecurso={conexion?.propiedadId ?? null}
      conexion={conexion}
      nombreRecurso={nombrePropiedad}
      ahora={ahora}
    >
      {children}
    </TarjetaConexion>
  );
}

export function TarjetaGa4Cargando() {
  return <TarjetaConexionCargando titulo="Google Analytics 4" />;
}
