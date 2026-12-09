export type Album = {
  id: number;
  slug: string;
  title: string;
  description: string | null;
  position: number;
  published: number;
  created_at: string;
};

export type Photo = {
  id: number;
  album_id: number;
  base_key: string;
  title: string | null;
  width: number;
  height: number;
  lqip: string | null;
  position: number;
  created_at: string;
};

export type AlbumWithCover = Album & {
  cover_key: string | null;
  cover_lqip: string | null;
  photo_count: number;
};

const ALBUM_WITH_COVER = `
  SELECT a.*,
    (SELECT p.base_key FROM photos p WHERE p.album_id = a.id ORDER BY p.position, p.id LIMIT 1) AS cover_key,
    (SELECT p.lqip     FROM photos p WHERE p.album_id = a.id ORDER BY p.position, p.id LIMIT 1) AS cover_lqip,
    (SELECT COUNT(*)   FROM photos p WHERE p.album_id = a.id) AS photo_count
  FROM albums a`;

export async function listAlbums(db: D1Database, onlyPublished: boolean) {
  const where = onlyPublished ? "WHERE a.published = 1" : "";
  const { results } = await db
    .prepare(`${ALBUM_WITH_COVER} ${where} ORDER BY a.position, a.id`)
    .all<AlbumWithCover>();
  return results;
}

export async function getAlbumBySlug(db: D1Database, slug: string) {
  return db.prepare("SELECT * FROM albums WHERE slug = ?").bind(slug).first<Album>();
}

export async function getAlbumById(db: D1Database, id: number) {
  return db.prepare("SELECT * FROM albums WHERE id = ?").bind(id).first<Album>();
}

export async function listPhotos(db: D1Database, albumId: number) {
  const { results } = await db
    .prepare("SELECT * FROM photos WHERE album_id = ? ORDER BY position, id")
    .bind(albumId)
    .all<Photo>();
  return results;
}

export function slugify(input: string) {
  return input
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}
