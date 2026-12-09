import { beforeEach, describe, expect, it, vi } from "vitest";

const { fromJSON, GoogleAuth } = vi.hoisted(() => ({ fromJSON: vi.fn(), GoogleAuth: vi.fn() }));

vi.mock("google-auth-library", () => ({
  ExternalAccountClient: { fromJSON },
  GoogleAuth: class {
    constructor(opciones: unknown) {
      GoogleAuth(opciones);
    }
  },
}));
vi.mock("@vercel/oidc", () => ({ getVercelOidcToken: async () => "token-oidc" }));

import { crearAuthClientGoogle } from "./google-credenciales";

const gcp = {
  GCP_PROJECT_NUMBER: "123456",
  GCP_WORKLOAD_IDENTITY_POOL_ID: "vercel",
  GCP_WORKLOAD_IDENTITY_POOL_PROVIDER_ID: "vercel-oidc",
  GCP_SERVICE_ACCOUNT_EMAIL: "ga4@proyecto.iam.gserviceaccount.com",
};

beforeEach(() => {
  fromJSON.mockReset();
  GoogleAuth.mockReset();
});

describe("crearAuthClientGoogle", () => {
  it("en Vercel usa Workload Identity Federation con el token OIDC", async () => {
    fromJSON.mockReturnValue({ cliente: "wif" });
    const cliente = crearAuthClientGoogle({ VERCEL: "1", ...gcp });

    expect(cliente).toEqual({ cliente: "wif" });
    const opciones = fromJSON.mock.calls[0]![0];
    expect(opciones.audience).toBe(
      "//iam.googleapis.com/projects/123456/locations/global/workloadIdentityPools/vercel/providers/vercel-oidc",
    );
    expect(opciones.service_account_impersonation_url).toBe(
      "https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/ga4@proyecto.iam.gserviceaccount.com:generateAccessToken",
    );
    expect(opciones.token_url).toBe("https://sts.googleapis.com/v1/token");
    expect(opciones.scopes).toEqual(["https://www.googleapis.com/auth/analytics.readonly"]);
    expect(await opciones.subject_token_supplier.getSubjectToken()).toBe("token-oidc");
    expect(GoogleAuth).not.toHaveBeenCalled();
  });

  it("quita los espacios pegados en las variables (si no, la URL lleva %20 y Google da 404)", () => {
    fromJSON.mockReturnValue({ cliente: "wif" });
    crearAuthClientGoogle({
      VERCEL: "1",
      GCP_PROJECT_NUMBER: " 123456 ",
      GCP_WORKLOAD_IDENTITY_POOL_ID: "vercel\n",
      GCP_WORKLOAD_IDENTITY_POOL_PROVIDER_ID: " vercel-oidc",
      GCP_SERVICE_ACCOUNT_EMAIL: " ga4@proyecto.iam.gserviceaccount.com",
    });
    const opciones = fromJSON.mock.calls[0]![0];
    expect(opciones.audience).toBe(
      "//iam.googleapis.com/projects/123456/locations/global/workloadIdentityPools/vercel/providers/vercel-oidc",
    );
    expect(opciones.service_account_impersonation_url).toBe(
      "https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/ga4@proyecto.iam.gserviceaccount.com:generateAccessToken",
    );
  });

  it("una variable con solo espacios cuenta como ausente", () => {
    expect(() =>
      crearAuthClientGoogle({ VERCEL: "1", ...gcp, GCP_SERVICE_ACCOUNT_EMAIL: "  " }),
    ).toThrow(/GCP_SERVICE_ACCOUNT_EMAIL/);
  });

  it("en Vercel falla con un mensaje claro si faltan variables", () => {
    expect(() => crearAuthClientGoogle({ VERCEL: "1", GCP_PROJECT_NUMBER: "123456" })).toThrow(
      /GCP_WORKLOAD_IDENTITY_POOL_ID.*GCP_SERVICE_ACCOUNT_EMAIL/,
    );
    expect(fromJSON).not.toHaveBeenCalled();
  });

  it("en local usa Application Default Credentials sin variables", () => {
    crearAuthClientGoogle({});
    expect(GoogleAuth).toHaveBeenCalledWith({
      scopes: ["https://www.googleapis.com/auth/analytics.readonly"],
    });
    expect(fromJSON).not.toHaveBeenCalled();
  });
});
