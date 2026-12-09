import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { listAlbums, listPhotos, slugify, getAlbumById } from "../../../lib/db";
import { keysFor } from "../../../lib/r2";
import { json, badRequest, notFound, readJson } from "../../../lib/http";

export const GET: APIRoute = async () => {
  return json(await listAlbums(env.DB, false));
};

export const POST: APIRoute = async ({ request }) => {
  const body = await readJson<{ title?: string; description?: string }>(request);
  const title = body?.title?.trim();
  if (!title) return badRequest("Falta el título");

  const base = slugify(title) || "album";
  // Evitar colisión de slug
  let slug = base;
  for (let i = 2; await env.DB.prepare("SELECT 1 FROM albums WHERE slug = ?").bind(slug).first(); i++) {
    slug = `${base}-${i}`;
  }

  const maxPos = await env.DB.prepare("SELECT COALESCE(MAX(position), -1) AS m FROM albums").first<{ m: number }>();
  const album = await env.DB
    .prepare("INSERT INTO albums (slug, title, description, position) VALUES (?, ?, ?, ?) RETURNING *")
    .bind(slug, title, body?.description?.trim() || null, (maxPos?.m ?? -1) + 1)
    .first();

  return json(album, 201);
};

export const PATCH: APIRoute = async ({ request }) => {
  const body = await readJson<{ id?: number; title?: string; description?: string; published?: boolean; order?: number[] }>(request);
  if (!body) return badRequest("JSON inválido");

  // Reordenar álbumes: { order: [id, id, ...] }
  if (Array.isArray(body.order)) {
    await env.DB.batch(
      body.order.map((id, i) => env.DB.prepare("UPDATE albums SET position = ? WHERE id = ?").bind(i, id)),
    );
    return json({ ok: true });
  }

  if (!body.id) return badRequest("Falta id");
  const album = await getAlbumById(env.DB, body.id);
  if (!album) return notFound();

  await env.DB
    .prepare("UPDATE albums SET title = ?, description = ?, published = ? WHERE id = ?")
    .bind(
      body.title?.trim() || album.title,
      body.description !== undefined ? body.description.trim() || null : album.description,
      body.published !== undefined ? Number(body.published) : album.published,
      album.id,
    )
    .run();

  return json(await getAlbumById(env.DB, album.id));
};

export const DELETE: APIRoute = async ({ url }) => {
  const id = Number(url.searchParams.get("id"));
  const album = id ? await getAlbumById(env.DB, id) : null;
  if (!album) return notFound();

  // Borrar archivos en R2 (máx. 1000 keys por llamada)
  const photos = await listPhotos(env.DB, album.id);
  const keys = photos.flatMap((p) => keysFor(p.base_key));
  for (let i = 0; i < keys.length; i += 1000) {
    await env.BUCKET.delete(keys.slice(i, i + 1000));
  }

  await env.DB.batch([
    env.DB.prepare("DELETE FROM photos WHERE album_id = ?").bind(album.id),
    env.DB.prepare("DELETE FROM albums WHERE id = ?").bind(album.id),
  ]);

  return json({ ok: true, deletedFiles: keys.length });
};
