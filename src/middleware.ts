import { defineMiddleware } from "astro:middleware";
import { env } from "cloudflare:workers";
import { verifyAccess } from "./lib/auth";

const PROTECTED = ["/admin", "/api/admin"];

export const onRequest = defineMiddleware(async (ctx, next) => {
  const path = ctx.url.pathname;
  const isProtected = PROTECTED.some((p) => path === p || path.startsWith(`${p}/`));
  if (!isProtected) return next();

  const user = await verifyAccess(ctx.request, env);
  if (!user) {
    return path.startsWith("/api/")
      ? Response.json({ error: "No autorizado" }, { status: 401 })
      : new Response("No autorizado", { status: 401 });
  }

  ctx.locals.user = user;
  const res = await next();
  res.headers.set("Cache-Control", "no-store");
  return res;
});
