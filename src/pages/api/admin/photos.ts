import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { getAlbumById, listPhotos, type Photo } from "../../../lib/db";
import { keysFor } from "../../../lib/r2";
import { json, badRequest, notFound, readJson } from "../../../lib/http";

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

export const GET: APIRoute = async ({ url }) => {
  const albumId = Number(url.searchParams.get("album_id"));
  if (!albumId) return badRequest("Falta album_id");
  return json(await listPhotos(env.DB, albumId));
};

/** Registra en D1 una foto ya subida a R2. */
export const POST: APIRoute = async ({ request }) => {
  const b = await readJson<{
    album_id?: number; base_key?: string; width?: number; height?: number;
    lqip?: string; title?: string;
  }>(request);
  if (!b?.album_id || !b.base_key || !b.width || !b.height) return badRequest("Datos incompletos");

  const album = await getAlbumById(env.DB, b.album_id);
  if (!album) return notFound("Álbum inexistente");

  // El base_key debe ser uno que generamos nosotros para ESTE álbum
  if (!new RegExp(`^${album.slug}/${UUID}$`).test(b.base_key)) return badRequest("base_key inválido");

  // Confirmar que los archivos realmente están en R2
  const heads = await Promise.all(keysFor(b.base_key).map((k) => env.BUCKET.head(k)));
  if (heads.some((h) => !h)) return badRequest("Faltan archivos en R2; reintentá la subida");

  // LQIP: solo data URLs chicas de imagen
  const lqip = b.lqip && b.lqip.startsWith("data:image/") && b.lqip.length < 4000 ? b.lqip : null;

  const maxPos = await env.DB
    .prepare("SELECT COALESCE(MAX(position), -1) AS m FROM photos WHERE album_id = ?")
    .bind(album.id)
    .first<{ m: number }>();

  const photo = await env.DB
    .prepare(
      `INSERT INTO photos (album_id, base_key, title, width, height, lqip, position)
       VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING *`,
    )
    .bind(album.id, b.base_key, b.title?.trim() || null, Math.round(b.width), Math.round(b.height), lqip, (maxPos?.m ?? -1) + 1)
    .first<Photo>();

  return json(photo, 201);
};

/** Reordenar: { album_id, order: [photoId, ...] }  |  Editar: { id, title } */
export const PATCH: APIRoute = async ({ request }) => {
  const b = await readJson<{ album_id?: number; order?: number[]; id?: number; title?: string }>(request);
  if (!b) return badRequest("JSON inválido");

  if (b.album_id && Array.isArray(b.order)) {
    await env.DB.batch(
      b.order.map((id, i) =>
        env.DB.prepare("UPDATE photos SET position = ? WHERE id = ? AND album_id = ?").bind(i, id, b.album_id),
      ),
    );
    return json({ ok: true });
  }

  if (b.id && b.title !== undefined) {
    await env.DB.prepare("UPDATE photos SET title = ? WHERE id = ?").bind(b.title.trim() || null, b.id).run();
    return json({ ok: true });
  }

  return badRequest("Nada para actualizar");
};

export const DELETE: APIRoute = async ({ url }) => {
  const id = Number(url.searchParams.get("id"));
  const photo = id
    ? await env.DB.prepare("SELECT * FROM photos WHERE id = ?").bind(id).first<Photo>()
    : null;
  if (!photo) return notFound();

  await env.BUCKET.delete(keysFor(photo.base_key));
  await env.DB.prepare("DELETE FROM photos WHERE id = ?").bind(id).run();
  return json({ ok: true });
};
