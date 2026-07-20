// fetch-creator-profile: { profileUrl } -> { display_name, profile_pic_url, follower_count }
//
// Unofficial parsing of public Open Graph metadata, not a supported
// Instagram API — it can be wrong, and can break if Instagram changes its
// markup. Always falls back to blank, editable fields rather than blocking
// the save; the UI's manual entry is the first-class path, not an error path.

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

  let profileUrl: string | undefined;
  try {
    ({ profileUrl } = await req.json());
  } catch {
    return jsonResponse({ error: "invalid JSON body" }, 400);
  }
  if (!profileUrl || typeof profileUrl !== "string") {
    return jsonResponse({ error: "profileUrl is required" }, 400);
  }

  const html = await fetchInstagramHtml(profileUrl);
  if (!html) {
    return jsonResponse({
      display_name: null,
      profile_pic_url: null,
      follower_count: null,
    });
  }

  const profile_pic_url = extractMetaTags(html, "og:image")[0] || null;
  const rawTitle =
    extractMetaTags(html, "og:title")[0] ||
    extractMetaTags(html, "og:description")[0] ||
    "";
  const text = decodeHtmlEntities(rawTitle);

  // Typical shape: "12.3K Followers, 200 Following, 340 Posts - See
  // Instagram photos and videos from Name (@username)"
  const followerMatch = text.match(/([\d.,]+\s?[KMB]?)\s+Followers/i);
  const follower_count = followerMatch ? followerMatch[1].trim() : null;

  const nameMatch = text.match(/from\s+(.+?)\s+\(@/i);
  const display_name = nameMatch ? nameMatch[1].trim() : null;

  return jsonResponse({ display_name, profile_pic_url, follower_count });
});
