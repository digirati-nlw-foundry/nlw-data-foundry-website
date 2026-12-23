import type { APIRoute } from "astro";
import { getDataCards } from "../../lib/data-cards";

export async function getStaticPaths() {
  const cards = await getDataCards();
  return cards.flatMap(({ slug, coverImage }) =>
    coverImage ? [{ params: { slug }, props: { data: coverImage.data } }] : [],
  );
}

export const GET: APIRoute = ({ props }) => {
  const encoded = props.data.slice("data:image/webp;base64,".length);
  const bytes = Buffer.from(encoded, "base64");
  if (
    bytes.toString("ascii", 0, 4) !== "RIFF" ||
    bytes.toString("ascii", 8, 12) !== "WEBP"
  ) {
    throw new Error("Invalid dataset cover image");
  }

  return new Response(new Uint8Array(bytes), {
    headers: { "Content-Type": "image/webp" },
  });
};
