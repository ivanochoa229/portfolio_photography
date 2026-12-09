import imageCompression from "browser-image-compression";

// ---------- Config ----------
const SIZES = { sm: 480, md: 1280, lg: 2400 } as const;
type SizeName = keyof typeof SIZES;
const QUALITY = 0.82;
const CONCURRENCY = 2; // fotos procesándose a la vez (cuidado con la RAM en celulares)

type Album = {
  id: number; slug: string; title: string; description: string | null;
  published: number; photo_count: number;
};
type Photo = { id: number; base_key: string; width: number; height: number; lqip: string | null; position: number };

const PUBLIC_URL = document.body.dataset.publicUrl!;
const $ = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel)!;

const els = {
  albumList: $<HTMLUListElement>("#album-list"),
  newAlbum: $<HTMLFormElement>("#new-album"),
  main: $("#main"),
  placeholder: $("#placeholder"),
  title: $<HTMLInputElement>("#album-title"),
  desc: $<HTMLTextAreaElement>("#album-desc"),
  published: $<HTMLInputElement>("#album-published"),
  view: $<HTMLAnchorElement>("#album-view"),
  del: $<HTMLButtonElement>("#album-delete"),
  dropzone: $("#dropzone"),
  fileInput: $<HTMLInputElement>("#file-input"),
  queue: $<HTMLUListElement>("#queue"),
  grid: $<HTMLUListElement>("#photo-grid"),
  count: $("#photo-count"),
  saveOrder: $<HTMLButtonElement>("#save-order"),
};

let albums: Album[] = [];
let current: Album | null = null;

// ---------- API ----------
async function api<T = unknown>(path: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: init?.json !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: init?.json !== undefined ? JSON.stringify(init.json) : init?.body,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error || `Error ${res.status}`);
  return data as T;
}

// ---------- Álbumes ----------
async function loadAlbums(selectId?: number) {
  albums = await api<Album[]>("/api/admin/albums");
  if (selectId) {
    const target = albums.find((a) => a.id === selectId);
    if (target) return selectAlbum(target);
  }
  // Solo refrescar datos/contadores sin recargar la vista
  if (current) current = albums.find((a) => a.id === current!.id) ?? null;
  renderAlbums();
}

function renderAlbums() {
  els.albumList.replaceChildren(
    ...albums.map((a) => {
      const li = document.createElement("li");
      li.className = [a.id === current?.id ? "active" : "", a.published ? "" : "draft"].join(" ");
      li.innerHTML = `<span class="name"></span><span class="count">${a.photo_count}</span>`;
      li.querySelector(".name")!.textContent = a.title;
      li.onclick = () => selectAlbum(a);
      return li;
    }),
  );
}

async function selectAlbum(a: Album) {
  current = a;
  renderAlbums();
  els.placeholder.hidden = true;
  els.main.hidden = false;
  els.title.value = a.title;
  els.desc.value = a.description ?? "";
  els.published.checked = !!a.published;
  els.view.href = `/album/${a.slug}`;
  els.queue.replaceChildren();
  await loadPhotos();
}

els.newAlbum.onsubmit = async (e) => {
  e.preventDefault();
  const input = els.newAlbum.elements.namedItem("title") as HTMLInputElement;
  const album = await api<Album>("/api/admin/albums", { method: "POST", json: { title: input.value } });
  input.value = "";
  await loadAlbums(album.id);
};

async function patchAlbum(data: Partial<{ title: string; description: string; published: boolean }>) {
  if (!current) return;
  await api("/api/admin/albums", { method: "PATCH", json: { id: current.id, ...data } });
  await loadAlbums();
}
els.title.onchange = () => patchAlbum({ title: els.title.value });
els.desc.onchange = () => patchAlbum({ description: els.desc.value });
els.published.onchange = () => patchAlbum({ published: els.published.checked });

els.del.onclick = async () => {
  if (!current) return;
  if (!confirm(`¿Eliminar "${current.title}" y sus ${current.photo_count} fotos? No se puede deshacer.`)) return;
  await api(`/api/admin/albums?id=${current.id}`, { method: "DELETE" });
  current = null;
  els.main.hidden = true;
  els.placeholder.hidden = false;
  await loadAlbums();
};

// ---------- Fotos ----------
async function loadPhotos() {
  if (!current) return;
  const photos = await api<Photo[]>(`/api/admin/photos?album_id=${current.id}`);
  els.count.textContent = String(photos.length);
  els.saveOrder.hidden = true;
  els.grid.replaceChildren(...photos.map(photoItem));
}

function photoItem(p: Photo) {
  const li = document.createElement("li");
  li.draggable = true;
  li.dataset.id = String(p.id);
  if (p.lqip) li.style.backgroundImage = `url(${p.lqip})`;

  const img = document.createElement("img");
  img.src = `${PUBLIC_URL}/${p.base_key}/sm.webp`;
  img.loading = "lazy";
  img.alt = "";

  const del = document.createElement("button");
  del.className = "del";
  del.textContent = "✕";
  del.title = "Eliminar foto";
  del.onclick = async (e) => {
    e.stopPropagation();
    if (!confirm("¿Eliminar esta foto?")) return;
    await api(`/api/admin/photos?id=${p.id}`, { method: "DELETE" });
    li.remove();
    els.count.textContent = String(els.grid.children.length);
    loadAlbums();
  };

  li.appendChild(img);
  li.appendChild(del);
  return li;
}

// Drag & drop para reordenar
let dragging: HTMLElement | null = null;
els.grid.addEventListener("dragstart", (e) => {
  dragging = (e.target as HTMLElement).closest("li");
  dragging?.classList.add("dragging");
});
els.grid.addEventListener("dragend", () => {
  dragging?.classList.remove("dragging");
  dragging = null;
});
els.grid.addEventListener("dragover", (e) => {
  if (!dragging) return;
  e.preventDefault();
  const over = (e.target as HTMLElement).closest("li");
  if (!over || over === dragging) return;
  const rect = over.getBoundingClientRect();
  const after = e.clientX > rect.left + rect.width / 2;
  over.parentElement!.insertBefore(dragging, after ? over.nextSibling : over);
  els.saveOrder.hidden = false;
});

els.saveOrder.onclick = async () => {
  if (!current) return;
  const order = [...els.grid.children].map((li) => Number((li as HTMLElement).dataset.id));
  els.saveOrder.disabled = true;
  await api("/api/admin/photos", { method: "PATCH", json: { album_id: current.id, order } });
  els.saveOrder.disabled = false;
  els.saveOrder.hidden = true;
  loadAlbums();
};

// ---------- Subida ----------
const supportsWebp = (() => {
  const c = document.createElement("canvas");
  c.width = c.height = 1;
  return c.toDataURL("image/webp").startsWith("data:image/webp");
})();

function resize(file: File, max: number) {
  return imageCompression(file, {
    maxWidthOrHeight: max,
    fileType: "image/webp",
    initialQuality: QUALITY,
    useWebWorker: true,
    alwaysKeepResolution: false,
  });
}

function blobToDataUrl(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = reject;
    r.readAsDataURL(blob);
  });
}

async function uploadOne(file: File, albumId: number, setStatus: (s: string) => void) {
  setStatus("Optimizando…");
  const versions = {} as Record<SizeName, Blob>;
  for (const s of Object.keys(SIZES) as SizeName[]) {
    versions[s] = await resize(file, SIZES[s]);
  }
  const lqip = await blobToDataUrl(await resize(file, 24));
  const bmp = await createImageBitmap(versions.lg);
  const { width, height } = bmp;
  bmp.close();

  setStatus("Subiendo…");
  const { baseKey, urls } = await api<{ baseKey: string; urls: Record<SizeName, string> }>(
    "/api/admin/upload-url",
    { method: "POST", json: { album_id: albumId } },
  );

  await Promise.all(
    (Object.keys(urls) as SizeName[]).map(async (s) => {
      const res = await fetch(urls[s], {
        method: "PUT",
        body: versions[s],
        headers: { "Content-Type": "image/webp" },
      });
      if (!res.ok) throw new Error(`R2 respondió ${res.status} (¿CORS del bucket?)`);
    }),
  );

  setStatus("Guardando…");
  const photo = await api<Photo>("/api/admin/photos", {
    method: "POST",
    json: { album_id: albumId, base_key: baseKey, width, height, lqip },
  });

  const kb = Math.round(Object.values(versions).reduce((n, b) => n + b.size, 0) / 1024);
  setStatus(`Listo · ${(file.size / 1048576).toFixed(1)} MB → ${kb} KB`);
  return photo;
}

async function handleFiles(files: FileList | File[]) {
  if (!current) return;
  if (!supportsWebp) {
    alert("Este navegador no puede generar WebP. Usá Chrome, Edge o Firefox actualizado.");
    return;
  }
  const albumId = current.id;
  const list = [...files].filter((f) => f.type.startsWith("image/"));
  const queue = list.map((file) => {
    const li = document.createElement("li");
    li.innerHTML = `<span class="name"></span><span class="status">En cola</span>`;
    li.querySelector(".name")!.textContent = file.name;
    els.queue.appendChild(li);
    return { file, li };
  });

  let i = 0;
  const worker = async () => {
    while (i < queue.length) {
      const { file, li } = queue[i++];
      const status = li.querySelector(".status")!;
      try {
        const photo = await uploadOne(file, albumId, (s) => (status.textContent = s));
        li.className = "done";
        if (current?.id === albumId) {
          els.grid.appendChild(photoItem(photo));
          els.count.textContent = String(els.grid.children.length);
        }
      } catch (err) {
        li.className = "error";
        status.textContent = err instanceof Error ? err.message : "Error";
      }
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  loadAlbums();
}

els.fileInput.onchange = () => {
  if (els.fileInput.files) handleFiles(els.fileInput.files);
  els.fileInput.value = "";
};
["dragenter", "dragover"].forEach((ev) =>
  els.dropzone.addEventListener(ev, (e) => {
    e.preventDefault();
    els.dropzone.classList.add("over");
  }),
);
["dragleave", "drop"].forEach((ev) =>
  els.dropzone.addEventListener(ev, () => els.dropzone.classList.remove("over")),
);
els.dropzone.addEventListener("drop", (e) => {
  e.preventDefault();
  if (e.dataTransfer?.files.length) handleFiles(e.dataTransfer.files);
});

// Evitar abandonar la página con subidas en curso
window.addEventListener("beforeunload", (e) => {
  if (els.queue.querySelector("li:not(.done):not(.error)")) e.preventDefault();
});

loadAlbums().catch((e) => alert(e.message));
