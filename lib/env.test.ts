import { describe, expect, it } from "vitest";
import { parseServerEnv } from "./env";
import { EnvError, parsePublicEnv } from "./env-public";

const base = {
  NEXT_PUBLIC_SUPABASE_URL: "https://demo.supabase.co",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_x",
  DATABASE_URL: "postgresql://postgres:secreto-db@localhost:5432/postgres",
  ALLOWED_EMAILS: "Ana@Agencia.com, beto@agencia.com,,ana@agencia.com",
};

const gcp = {
  GCP_PROJECT_NUMBER: "123456789",
  GCP_WORKLOAD_IDENTITY_POOL_ID: "vercel",
  GCP_WORKLOAD_IDENTITY_POOL_PROVIDER_ID: "vercel",
  GCP_SERVICE_ACCOUNT_EMAIL: "ga4@proyecto.iam.gserviceaccount.com",
};

function errorDe(fn: () => unknown): EnvError {
  try {
    fn();
  } catch (error) {
    if (error instanceof EnvError) return error;
    throw error;
  }
  throw new Error("se esperaba un EnvError");
}

describe("parseServerEnv", () => {
  it("acepta el mínimo y normaliza la allowlist", () => {
    const env = parseServerEnv(base);
    expect(env.ALLOWED_EMAILS).toEqual(["ana@agencia.com", "beto@agencia.com"]);
    expect(env.NODE_ENV).toBe("development");
    expect(env.ANTHROPIC_API_KEY).toBeUndefined();
  });

  it("trata las variables opcionales vacías como ausentes", () => {
    const env = parseServerEnv({ ...base, ANTHROPIC_API_KEY: "", GCP_PROJECT_NUMBER: "  " });
    expect(env.ANTHROPIC_API_KEY).toBeUndefined();
    expect(env.GCP_PROJECT_NUMBER).toBeUndefined();
  });

  it("lista todas las variables faltantes", () => {
    const { message } = errorDe(() => parseServerEnv({}));
    for (const variable of ["NEXT_PUBLIC_SUPABASE_URL", "DATABASE_URL", "ALLOWED_EMAILS"]) {
      expect(message).toContain(variable);
    }
  });

  it("explica los errores en español", () => {
    const { message } = errorDe(() => parseServerEnv({}));
    expect(message).toContain("se esperaba texto");
  });

  it("rechaza una DATABASE_URL que no es postgres", () => {
    const { message } = errorDe(() => parseServerEnv({ ...base, DATABASE_URL: "mysql://x@y/z" }));
    expect(message).toContain("DATABASE_URL");
  });

  it("rechaza emails inválidos en la allowlist", () => {
    const { message } = errorDe(() =>
      parseServerEnv({ ...base, ALLOWED_EMAILS: "ana@agencia.com,no-es-email" }),
    );
    expect(message).toContain("ALLOWED_EMAILS");
  });

  it("rechaza una allowlist vacía", () => {
    expect(() => parseServerEnv({ ...base, ALLOWED_EMAILS: " , " })).toThrow(EnvError);
  });

  it("exige las variables GCP_* todas juntas", () => {
    expect(parseServerEnv({ ...base, ...gcp }).GCP_PROJECT_NUMBER).toBe("123456789");

    const { message } = errorDe(() =>
      parseServerEnv({ ...base, GCP_PROJECT_NUMBER: gcp.GCP_PROJECT_NUMBER }),
    );
    expect(message).toContain("GCP_SERVICE_ACCOUNT_EMAIL");
    expect(message).not.toContain("GCP_PROJECT_NUMBER:");
  });

  it("nunca incluye valores en el mensaje de error", () => {
    const { message } = errorDe(() =>
      parseServerEnv({ ...base, ANTHROPIC_API_KEY: "clave-filtrada-123", ALLOWED_EMAILS: "" }),
    );
    expect(message).not.toContain("clave-filtrada-123");
    expect(message).not.toContain("secreto-db");
  });
});

describe("parseServerEnv: revisión", () => {
  it("no filtra el valor de una variable inválida", () => {
    const { message } = errorDe(() =>
      parseServerEnv({ ...base, DATABASE_URL: "mysql://user:secreto-db@host/db" }),
    );
    expect(message).toContain("DATABASE_URL");
    expect(message).not.toContain("secreto-db");
  });

  it("reporta GCP incompleto junto con los demás errores", () => {
    const { issues } = errorDe(() =>
      parseServerEnv({ ...base, DATABASE_URL: undefined, GCP_PROJECT_NUMBER: "1" }),
    );
    const variables = issues.map((issue) => issue.variable);
    expect(variables).toContain("DATABASE_URL");
    expect(variables).toContain("GCP_SERVICE_ACCOUNT_EMAIL");
  });

  it("recorta espacios y saltos de línea pegados", () => {
    const env = parseServerEnv({
      ...base,
      ANTHROPIC_API_KEY: "sk-ant-abc\n",
      ...gcp,
      GCP_PROJECT_NUMBER: " 42 ",
    });
    expect(env.ANTHROPIC_API_KEY).toBe("sk-ant-abc");
    expect(env.GCP_PROJECT_NUMBER).toBe("42");
  });

  it("exige https para Supabase en producción", () => {
    const http = { ...base, NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321" };
    expect(parseServerEnv(http).NEXT_PUBLIC_SUPABASE_URL).toBe("http://127.0.0.1:54321");
    const { issues } = errorDe(() => parseServerEnv({ ...http, NODE_ENV: "production" }));
    expect(issues).toEqual([
      { variable: "NEXT_PUBLIC_SUPABASE_URL", mensaje: "debe usar https en producción" },
    ]);
  });
});

describe("parsePublicEnv", () => {
  it("rechaza una URL de Supabase inválida", () => {
    expect(() => parsePublicEnv({ ...base, NEXT_PUBLIC_SUPABASE_URL: "no-es-url" })).toThrow(
      EnvError,
    );
  });
});
