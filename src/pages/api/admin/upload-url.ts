import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { getAlbumById } from "../../../lib/db";
import { presignPut, SIZE_NAMES } from "../../../lib/r2";
import { json, badRequest, notFound, readJson } from "../../../lib/http";

/**
 * Devuelve URLs prefirmadas (PUT) para las 3 versiones de UNA foto.
 * El navegador sube directo a R2; este Worker nunca toca los bytes.
 */
export const POST: APIRoute = async ({ request }) => {
  const body = await readJson<{ album_id?: number }>(request);
  if (!body?.album_id) return badRequest("Falta album_id");

  const album = await getAlbumById(env.DB, body.album_id);
  if (!album) return notFound("Álbum inexistente");

  const baseKey = `${album.slug}/${crypto.randomUUID()}`;
  const entries = await Promise.all(
    SIZE_NAMES.map(async (s) => [s, await presignPut(env, `${baseKey}/${s}.webp`)] as const),
  );

  return json({ baseKey, urls: Object.fromEntries(entries) });
};
