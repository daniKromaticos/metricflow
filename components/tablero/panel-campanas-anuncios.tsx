"use client";

import { X } from "lucide-react";
import { useState } from "react";
import type { CampanaAnuncios, SeccionAnuncios, TotalesCampanas } from "@/lib/contracts";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Panel, SinDatos } from "./seccion";
import { TablaAnuncios } from "./tabla-anuncios";
import { TablaCampanas } from "./tabla-campanas";

type Pestana = "campanas" | "anuncios";

/**
 * Panel único con pestañas Campañas | Anuncios, como el Administrador de anuncios de Meta.
 * Sin campañas (vista de cliente) no hay pestañas: solo el panel Anuncios.
 */
export function PanelCampanasAnuncios({
  campanas,
  totales,
  tablaAnuncios,
  tablaAnunciosDisponible,
  moneda,
  presupuestoVisible,
}: {
  campanas?: CampanaAnuncios[];
  totales?: TotalesCampanas;
  tablaAnuncios?: SeccionAnuncios["tablaAnuncios"];
  tablaAnunciosDisponible: boolean;
  moneda: string;
  presupuestoVisible: boolean;
}) {
  const [pestana, setPestana] = useState<Pestana>("campanas");
  const [campanaId, setCampanaId] = useState<string | null>(null);

  const descripcionAnuncios = tablaAnuncios?.some((f) => f.gasto !== undefined)
    ? "Ordenados por gasto en el periodo"
    : "Ordenados por impresiones en el periodo";

  const nombreCampana = campanaId
    ? (campanas?.find((c) => c.campanaId === campanaId)?.campana ??
      tablaAnuncios?.find((f) => f.campanaId === campanaId)?.campana ??
      campanaId)
    : null;

  const anuncios = tablaAnuncios ? (
    <div className="flex flex-col gap-3">
      {nombreCampana ? (
        <div className="flex items-center">
          <span className="inline-flex max-w-full items-center gap-1 rounded-full border bg-muted py-1 pr-1 pl-3 text-sm">
            <span className="truncate">
              Campaña: <span className="font-medium">{nombreCampana}</span>
            </span>
            <button
              type="button"
              onClick={() => setCampanaId(null)}
              className="inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <X aria-hidden className="size-3.5" />
              Quitar filtro
            </button>
          </span>
        </div>
      ) : null}
      <ContenidoAnuncios
        filas={campanaId ? tablaAnuncios.filter((f) => f.campanaId === campanaId) : tablaAnuncios}
        filtrado={campanaId !== null}
        disponible={tablaAnunciosDisponible}
        moneda={moneda}
      />
    </div>
  ) : null;

  if (!campanas) {
    return (
      <Panel titulo="Anuncios" descripcion={descripcionAnuncios}>
        {anuncios}
      </Panel>
    );
  }

  const tablaCampanas =
    campanas.length === 0 ? (
      <SinDatos texto="Ninguna campaña tuvo actividad en este periodo." />
    ) : (
      <TablaCampanas
        campanas={campanas}
        totales={totales}
        moneda={moneda}
        presupuestoVisible={presupuestoVisible}
        onVerAnuncios={
          tablaAnuncios
            ? (id) => {
                setCampanaId(id);
                setPestana("anuncios");
              }
            : undefined
        }
      />
    );

  if (!tablaAnuncios) {
    return (
      <Panel titulo="Campañas" descripcion="Ordenadas por gasto en el periodo">
        {tablaCampanas}
      </Panel>
    );
  }

  return (
    <Panel titulo="Campañas y anuncios">
      <Tabs value={pestana} onValueChange={(v) => setPestana(v as Pestana)}>
        <TabsList variant="line">
          <TabsTrigger value="campanas">Campañas</TabsTrigger>
          <TabsTrigger value="anuncios">Anuncios</TabsTrigger>
        </TabsList>
        <TabsContent value="campanas" className="flex flex-col gap-3">
          <p className="text-sm text-muted-foreground">Ordenadas por gasto en el periodo</p>
          {tablaCampanas}
        </TabsContent>
        <TabsContent value="anuncios" className="flex flex-col gap-3">
          <p className="text-sm text-muted-foreground">{descripcionAnuncios}</p>
          {anuncios}
        </TabsContent>
      </Tabs>
    </Panel>
  );
}

function ContenidoAnuncios({
  filas,
  filtrado,
  disponible,
  moneda,
}: {
  filas: NonNullable<SeccionAnuncios["tablaAnuncios"]>;
  filtrado: boolean;
  disponible: boolean;
  moneda: string;
}) {
  if (!disponible) {
    return (
      <SinDatos texto="La tabla de anuncios está disponible solo para los periodos predefinidos (7, 28 o 90 días, este mes o mes pasado)." />
    );
  }
  if (filas.length === 0) {
    return (
      <SinDatos
        texto={
          filtrado
            ? "Esta campaña no tuvo anuncios con actividad en el periodo."
            : "Ningún anuncio tuvo actividad en este periodo."
        }
      />
    );
  }
  return <TablaAnuncios filas={filas} moneda={moneda} />;
}
