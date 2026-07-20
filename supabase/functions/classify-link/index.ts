// classify-link: { url } -> { type, thumbnail_url, caption }
//
// Reel detection is 100% reliable — read straight off the URL path.
// Carousel-vs-single-Post is best-effort: it counts og:image tags on the
// public page (>1 is the standard heuristic for a carousel/sidecar post).
// Any fetch/parse failure falls back to type: 'post' rather than erroring —
// manual correction in the UI is the intended safety net, not an edge case.

import {
  corsHeaders,
  fetchInstagramHtml,
  extractMetaTags,
  decodeHtmlEntities,
  jsonResponse,
} from "../_shared/cors.ts";

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  let url: string | undefined;
  try {
    ({ url } = await req.json());
  } catch {
    return jsonResponse({ error: "invalid JSON body" }, 400);
  }
  if (!url || typeof url !== "string") {
    return jsonResponse({ error: "url is required" }, 400);
  }

  const isReelByPath = /\/reel\/|\/reels\/|\/tv\//i.test(url);

  const html = await fetchInstagramHtml(url);
  if (!html) {
    return jsonResponse({
      type: isReelByPath ? "reel" : "post",
      thumbnail_url: null,
      caption: "",
    });
  }

  const images = extractMetaTags(html, "og:image");
  const hasVideo = extractMetaTags(html, "og:video").length > 0;
  const captionRaw = extractMetaTags(html, "og:description")[0] || "";
  const caption = decodeHtmlEntities(captionRaw);
  const thumbnail_url = images[0] || null;

  let type: "reel" | "carousel" | "post";
  if (isReelByPath || hasVideo) type = "reel";
  else if (images.length > 1) type = "carousel";
  else type = "post";

  return jsonResponse({ type, thumbnail_url, caption });
});
