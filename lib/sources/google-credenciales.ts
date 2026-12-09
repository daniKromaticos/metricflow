import "server-only";

import type { BetaAnalyticsDataClient } from "@google-analytics/data";
import { getVercelOidcToken } from "@vercel/oidc";
import { ExternalAccountClient, GoogleAuth } from "google-auth-library";
import { ErrorGa4 } from "./ga4-errores";

/** Solo lectura: GA4 Data API y Admin API. */
export const ALCANCE_GA4 = "https://www.googleapis.com/auth/analytics.readonly";

/** Cliente de autenticación que aceptan las librerías de Google (`authClient`). */
export type ClienteAuthGoogle = NonNullable<
  ConstructorParameters<typeof BetaAnalyticsDataClient>[0]
>["authClient"];

const VARIABLES_GCP = [
  "GCP_PROJECT_NUMBER",
  "GCP_WORKLOAD_IDENTITY_POOL_ID",
  "GCP_WORKLOAD_IDENTITY_POOL_PROVIDER_ID",
  "GCP_SERVICE_ACCOUNT_EMAIL",
] as const;

/**
 * Credenciales de Google sin claves JSON:
 * - En Vercel: Workload Identity Federation con el token OIDC de Vercel, suplantando a la
 *   cuenta de servicio.
 * - En local: Application Default Credentials (`gcloud auth application-default login
 *   --impersonate-service-account=<SA>`).
 *
 * Lee `process.env` directamente (no `env()`) para que el script local no exija las
 * variables de Supabase.
 */
export function crearAuthClientGoogle(
  entorno: Record<string, string | undefined> = process.env,
): ClienteAuthGoogle {
  if (entorno.VERCEL !== "1") {
    return new GoogleAuth({ scopes: [ALCANCE_GA4] }) as unknown as ClienteAuthGoogle;
  }

  // Sin espacios: un espacio pegado en el panel de Vercel acaba en la URL (%20) y Google da 404.
  const valor = (clave: (typeof VARIABLES_GCP)[number]) => entorno[clave]?.trim() ?? "";
  const faltan = VARIABLES_GCP.filter((clave) => !valor(clave));
  if (faltan.length > 0) {
    throw new ErrorGa4(
      `Falta configurar Google en Vercel: ${faltan.join(", ")}. ` +
        "Las variables GCP_* de Workload Identity Federation son obligatorias en producción.",
      "credenciales",
    );
  }

  const proyecto = valor("GCP_PROJECT_NUMBER");
  const pool = valor("GCP_WORKLOAD_IDENTITY_POOL_ID");
  const proveedor = valor("GCP_WORKLOAD_IDENTITY_POOL_PROVIDER_ID");
  const cuenta = valor("GCP_SERVICE_ACCOUNT_EMAIL");

  const cliente = ExternalAccountClient.fromJSON({
    type: "external_account",
    audience: `//iam.googleapis.com/projects/${proyecto}/locations/global/workloadIdentityPools/${pool}/providers/${proveedor}`,
    subject_token_type: "urn:ietf:params:oauth:token-type:jwt",
    token_url: "https://sts.googleapis.com/v1/token",
    service_account_impersonation_url: `https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${cuenta}:generateAccessToken`,
    subject_token_supplier: { getSubjectToken: () => getVercelOidcToken() },
    scopes: [ALCANCE_GA4],
  });
  if (!cliente) {
    throw new ErrorGa4(
      "No se pudo crear el cliente de Workload Identity Federation para Google.",
      "credenciales",
    );
  }
  return cliente as unknown as ClienteAuthGoogle;
}
