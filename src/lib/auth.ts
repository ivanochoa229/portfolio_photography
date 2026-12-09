import { createRemoteJWKSet, jwtVerify } from "jose";

type AuthEnv = {
  ACCESS_TEAM_DOMAIN: string;
  ACCESS_AUD: string;
  DEV_BYPASS_AUTH?: string;
  DEV_USER_EMAIL?: string;
};

// Cache de JWKS por isolate
let jwks: ReturnType<typeof createRemoteJWKSet> | null = null;

/**
 * Verifica el JWT que Cloudflare Access agrega en cada request
 * (header Cf-Access-Jwt-Assertion). Devuelve el email o null.
 *
 * Aunque Access bloquee la ruta en el edge, validamos igual:
 * si alguien llega al Worker por otra ruta (*.workers.dev, mala config),
 * no puede subir nada.
 */
export async function verifyAccess(
  request: Request,
  env: AuthEnv,
): Promise<{ email: string } | null> {
  if (env.DEV_BYPASS_AUTH === "true") {
    return { email: env.DEV_USER_EMAIL || "dev@localhost" };
  }

  const token = request.headers.get("Cf-Access-Jwt-Assertion");
  if (!token) return null;

  jwks ??= createRemoteJWKSet(
    new URL(`${env.ACCESS_TEAM_DOMAIN}/cdn-cgi/access/certs`),
  );

  try {
    const { payload } = await jwtVerify(token, jwks, {
      issuer: env.ACCESS_TEAM_DOMAIN,
      audience: env.ACCESS_AUD,
    });
    return typeof payload.email === "string" ? { email: payload.email } : null;
  } catch {
    return null;
  }
}
