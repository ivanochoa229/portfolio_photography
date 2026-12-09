# Portfolio de fotografía: Astro + Cloudflare (R2 · D1 · Access)

- **Sitio público**: álbumes y galería masonry con placeholder blur, `srcset` responsive y lightbox (PhotoSwipe).
- **/admin**: login con Cloudflare Access. Permite crear, renombrar, publicar y borrar álbumes; subir fotos con drag & drop; reordenar y borrar.
- **Subida**: el navegador redimensiona cada foto a WebP en 3 tamaños (480 / 1280 / 2400 px) y genera un LQIP. Después las sube **directo a R2** con URLs prefirmadas, así que el Worker nunca toca los bytes.

```
src/
├─ middleware.ts              # protege /admin y /api/admin (valida JWT de Access)
├─ site.config.ts             # nombre, mail, instagram de la fotógrafa
├─ lib/  auth.ts · r2.ts · db.ts · http.ts
├─ pages/
│  ├─ index.astro             # grilla de álbumes
│  ├─ album/[slug].astro      # galería + lightbox
│  ├─ admin/index.astro       # panel
│  └─ api/admin/  albums.ts · photos.ts · upload-url.ts
└─ scripts/admin.ts           # lógica del panel (resize, subida, reorden)
schema.sql                    # tablas D1
wrangler.jsonc                # bindings y variables
```

---

## 1. Desarrollo local

```bash
npm install
cp .dev.vars.example .dev.vars     # DEV_BYPASS_AUTH=true saltea el login
npm run db:init:local
npm run dev                        # http://localhost:4321  y  /admin
```

> Para probar la **subida real** en local necesitás el bucket R2 creado (paso 2) con credenciales reales en `.dev.vars` y `http://localhost:4321` en el CORS. D1 y el binding de R2 se emulan localmente.

---

## 2. Setup en Cloudflare (una sola vez)

### 2.1 R2
1. **R2 → Create bucket** → `portfolio-fotos`.
2. **Settings → Custom Domains** → `img.tudominio.com` (el dominio tiene que estar en Cloudflare). Esto hace públicas las imágenes **solo para lectura**.
3. **Settings → CORS policy**:
   ```json
   [
     {
       "AllowedOrigins": ["https://tudominio.com", "http://localhost:4321"],
       "AllowedMethods": ["PUT"],
       "AllowedHeaders": ["content-type"],
       "MaxAgeSeconds": 3600
     }
   ]
   ```
4. **R2 → Manage API tokens → Create** con permiso **Object Read & Write**, limitado **solo a este bucket**. Guardá el Access Key ID, el Secret y el Account ID.

### 2.2 D1
```bash
npx wrangler d1 create portfolio-db     # copiá el database_id a wrangler.jsonc
npm run db:init:remote
```

### 2.3 Variables y secrets
En `wrangler.jsonc` completá `PUBLIC_R2_URL`, `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD` y `database_id`. Después:
```bash
npx wrangler secret put R2_ACCOUNT_ID
npx wrangler secret put R2_ACCESS_KEY_ID
npx wrangler secret put R2_SECRET_ACCESS_KEY
npm run types        # regenera los tipos de Env si cambiaste wrangler.jsonc
```

### 2.4 Deploy
```bash
npm run deploy
```
En **Workers → portfolio-fotografia → Settings → Domains & Routes**, agregá `tudominio.com` como Custom Domain.

### 2.5 Cloudflare Access (login del admin)
1. **Zero Trust → Access → Applications → Add → Self-hosted**.
2. Dominios: `tudominio.com/admin` y `tudominio.com/api/admin`.
3. Policy **Allow** → *Emails*: el mail de la fotógrafa (y el tuyo).
4. Login method: *One-time PIN* (le llega un código por mail) o Google.
5. Copiá el **Application Audience (AUD) Tag** a `ACCESS_AUD`, y tu team domain (`https://<team>.cloudflareaccess.com`) a `ACCESS_TEAM_DOMAIN`. Redeploy.

> El middleware **también** valida el JWT. Si alguien llega por `*.workers.dev` o Access queda mal configurado, igual recibe 401. Igual conviene desactivar el subdominio `workers.dev` del Worker.

### 2.6 Cache de imágenes (recomendado)
Las keys son inmutables (UUID), así que podés cachear agresivo:
**Caching → Cache Rules** → hostname `img.tudominio.com` → *Eligible for cache*, Edge TTL 1 mes, Browser TTL 1 año.

---

## 3. Notas

- **Navegador del admin**: Chrome, Edge o Firefox actualizados. Safari viejo no genera WebP y el panel lo avisa.
- **HEIC (iPhone)** no está soportado. Exportar a JPG antes, o configurar el iPhone en *Ajustes → Cámara → Formatos → Más compatible*.
- **Originales**: no se suben. Lo más grande que queda público es 2400 px en WebP. Cambiá `SIZES` en `src/scripts/admin.ts` y `src/lib/r2.ts` (deben coincidir).
- **Portada del álbum**: la primera foto según el orden.
- **Costos**: un portfolio típico entra en el free tier de R2 (10 GB, egress gratis), D1, Workers y Access.

## Próximos pasos posibles
- Reordenar álbumes con drag & drop (el endpoint `PATCH /api/admin/albums { order }` ya existe).
- Títulos/alt por foto desde el panel (`PATCH /api/admin/photos { id, title }` ya existe).
- Marca de agua al generar la versión `lg` (en el canvas, dentro de `admin.ts`).
- Página "Sobre mí" y formulario de contacto.
