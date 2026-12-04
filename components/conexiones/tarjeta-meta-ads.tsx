import type { ReactNode } from "react";
import type { EstadoConexionMetaAds } from "@/lib/sources/meta-ads-conexion";
import { Badge } from "@/components/ui/badge";
import { ETIQUETA_CREDENCIAL } from "./etiquetas-credencial";
import { TarjetaConexion, TarjetaConexionCargando } from "./tarjeta-conexion";

/** Estado de la conexión Meta Ads del cliente; el formulario llega como children. */
export function TarjetaMetaAds({
  conexion,
  nombreCuenta,
  ahora,
  children,
}: {
  conexion: EstadoConexionMetaAds | null;
  /** Nombre legible de la cuenta publicitaria conectada, si se pudo resolver. */
  nombreCuenta: string | null;
  ahora: Date;
  children: ReactNode;
}) {
  return (
    <TarjetaConexion
      titulo="Meta Ads"
      descripcion="Gasto, alcance y compras de las campañas de Facebook e Instagram del cliente."
      etiquetaRecurso="Cuenta publicitaria"
      idRecurso={conexion?.cuentaId ?? null}
      conexion={conexion}
      nombreRecurso={nombreCuenta}
      ahora={ahora}
      insignias={
        conexion ? (
          <Badge variant="outline" className="font-normal text-muted-foreground">
            {ETIQUETA_CREDENCIAL[conexion.credencial]}
          </Badge>
        ) : null
      }
    >
      {children}
    </TarjetaConexion>
  );
}

export function TarjetaMetaAdsCargando() {
  return <TarjetaConexionCargando titulo="Meta Ads" />;
}
