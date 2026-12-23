// Normalize only the Presentation 2 and 3 fields used by the browser.
type Json = {
  id?: string;
  "@id"?: string;
  type?: string;
  "@type"?: string;
  label?: unknown;
  summary?: unknown;
  description?: unknown;
  thumbnail?: unknown;
  items?: Json[];
  members?: Json[];
  manifests?: Json[];
  collections?: Json[];
  sequences?: { canvases?: Json[] }[];
  images?: { resource?: Json }[];
  body?: Json | Json[];
  service?: unknown;
};
export type Resource = {
  url: string;
  label: string;
  collection: boolean;
  thumbnail?: string;
};

function first<T>(value: T | T[]): T {
  return Array.isArray(value) ? value[0] : value;
}

export function source(value: unknown): string | undefined {
  const ref = value as Json | null;
  const id = typeof value === "string" ? value : (ref?.id ?? ref?.["@id"]);
  if (typeof id !== "string" || !URL.canParse(id)) return;
  const url = new URL(id);
  if (url.username || url.password) return;
  if (
    url.protocol === "https:" ||
    (url.protocol === "http:" &&
      (url.hostname === "localhost" || url.hostname.endsWith(".localhost")))
  )
    return url.href;
}

export function label(value: unknown, locale: string): string {
  if (typeof value === "string") return value;
  if (!value || typeof value !== "object") return "";
  if (Array.isArray(value))
    return label(
      value.find((v) => v?.["@language"] === locale) ?? value[0],
      locale,
    );
  const map = value as Record<string, unknown>;
  return label(
    map["@value"] ??
      map[locale] ??
      map.en ??
      map.cy ??
      map.none ??
      Object.values(value)[0],
    locale,
  );
}

export function preview(canvas: Json | undefined, width: number) {
  const body = first(
    canvas?.items?.[0]?.items?.[0]?.body ?? canvas?.images?.[0]?.resource,
  );
  const service = source(first(body?.service));
  if (service)
    return `${service.replace(/\/$/, "")}/full/${width},/0/default.jpg`;
  return source(first(canvas?.thumbnail)) ?? source(body);
}

export function parseDocument(doc: Json, locale: string) {
  const type = doc?.type ?? doc?.["@type"];
  const collection = type === "Collection" || type === "sc:Collection";
  if (!collection && type !== "Manifest" && type !== "sc:Manifest")
    throw Error("Invalid IIIF document");
  const items: Resource[] = [];
  const canvases: Json[] = collection
    ? []
    : (doc.items ?? doc.sequences?.[0]?.canvases ?? []);
  if (collection) {
    const children = doc.items ??
      doc.members ?? [...(doc.collections ?? []), ...(doc.manifests ?? [])];
    const seen = new Set<string>();
    for (const child of children) {
      const url = source(child);
      if (!url || seen.has(url)) continue;
      seen.add(url);
      items.push({
        url,
        label: label(child.label, locale),
        collection: ["Collection", "sc:Collection"].includes(
          child.type ?? child["@type"] ?? "",
        ),
        thumbnail: source(first(child.thumbnail)),
      });
    }
  }
  return {
    collection,
    items,
    canvases,
    title: label(doc.label, locale),
    thumbnail: source(first(doc.thumbnail)) ?? preview(canvases[0], 400),
    summary: label(doc.summary ?? doc.description, locale),
  };
}

export async function loadDocument(
  url: string,
  locale: string,
  signal: AbortSignal,
) {
  const response = await fetch(url, {
    credentials: "omit",
    referrerPolicy: "no-referrer",
    signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
  });
  if (!response.ok || !response.body) throw Error("IIIF fetch failed");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let json = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 10 * 1024 * 1024) {
      await reader.cancel();
      throw Error("IIIF document too large");
    }
    json += decoder.decode(value, { stream: true });
  }
  return parseDocument(JSON.parse(json + decoder.decode()), locale);
}
