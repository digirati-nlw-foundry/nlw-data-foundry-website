import type { CollectionEntry } from "astro:content";
import { fetchPublicResource, validatePublicUrl } from "iiif-hss/library";

type ImageSource = { url: string; resizable: boolean };

const imageSources = new Map<string, Promise<ImageSource | undefined>>();

async function resolveImageSource(manifestUrl: string): Promise<ImageSource | undefined> {
  try {
    const response = await fetchPublicResource(manifestUrl, { signal: AbortSignal.timeout(5000) });
    if (!response.ok) return;

    const manifest = await response.json();
    const canvas = manifest.sequences?.[0]?.canvases?.[0];
    const image = canvas?.images?.[0]?.resource;
    const explicit = manifest.thumbnail ?? canvas?.thumbnail;
    const thumbnail = Array.isArray(explicit) ? explicit[0] : explicit;
    const thumbnailUrl = thumbnail?.id ?? thumbnail?.["@id"];
    if (typeof thumbnailUrl === "string") {
      return { url: validatePublicUrl(thumbnailUrl).href, resizable: false };
    }

    const service = image?.service?.["@id"];
    if (typeof service === "string") {
      return { url: validatePublicUrl(service).href.replace(/\/$/, ""), resizable: true };
    }

    const imageUrl = image?.["@id"];
    if (typeof imageUrl === "string") {
      return { url: validatePublicUrl(imageUrl).href, resizable: false };
    }
  } catch {
    // An unavailable manifest leaves the exhibition card or banner text-only.
    return undefined;
  }
}

export async function getExhibitionImage(entry: CollectionEntry<"exhibitions">, width: number) {
  const { id, data: { manifestUrl } } = entry;

  // Limit the IIIF image trial to Peace Petition Story.
  if (id !== "peace-petition-story" || !manifestUrl) return;

  const lookup = imageSources.get(manifestUrl) ?? resolveImageSource(manifestUrl);
  imageSources.set(manifestUrl, lookup);
  const source = await lookup;
  if (!source) {
    if (imageSources.get(manifestUrl) === lookup) imageSources.delete(manifestUrl);
    return;
  }

  return source.resizable ? `${source.url}/full/${width},/0/default.jpg` : source.url;
}
