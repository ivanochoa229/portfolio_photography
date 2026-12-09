// @ts-check
import { defineConfig } from "astro/config";
import cloudflare from "@astrojs/cloudflare";

export default defineConfig({
  output: "server",
  // Las imágenes ya llegan optimizadas desde el admin (WebP en 3 tamaños),
  // así que no necesitamos Cloudflare Images ni sesiones en KV.
  adapter: cloudflare({ imageService: "passthrough" }),
  session: false,
});
