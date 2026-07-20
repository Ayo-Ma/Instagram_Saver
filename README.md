# Vault Collector

A personal, single-user Instagram content collector: save Reels/Carousels/Posts
into your own categories, and keep a running list of favorite creators with
your own notes. No login screen — opens straight into the app behind a silent
anonymous Supabase session.

Frontend is a single static file, [`collector.html`](collector.html) — plain
HTML/CSS/JS, no build step, no framework. It talks to a Supabase project
(Postgres + two Edge Functions) for storage and for the two things a browser
can't do itself: reading Instagram's public page server-side to guess a
link's type and to pull a creator's public profile info.

`index.html` in this folder is a separate, unrelated app and is untouched.

## How it works

- **Reel detection** is read straight from the URL (`/reel/`, `/reels/`, `/tv/`) — reliable.
- **Carousel vs. single Post**, and all **creator profile data**, are
  best-effort: an Edge Function fetches the public Instagram page and parses
  its Open Graph meta tags (multiple `og:image` tags ⇒ carousel, `og:video` ⇒
  reel, `og:description` ⇒ caption; profile pages' `og:title` yields follower
  count + display name). This is unofficial scraping of public metadata, not
  a supported API — it can be wrong or break if Instagram changes its
  markup, which is why every item has an always-visible "Not quite right?"
  correction control instead of treating misclassification as an error.
- **Viewing** saved content uses Instagram's official public Embed widget
  (`embed.js` + `blockquote.instagram-media`), so swipe/playback work
  natively with no custom media player.

## Setup

1. **Create a Supabase project** at [supabase.com](https://supabase.com) (free tier is enough).

2. **Run the schema.** Open the project's SQL Editor and run the contents of
   [`supabase-schema.sql`](supabase-schema.sql) once. This creates the
   `categories`, `items`, and `creators` tables with row-level security
   scoped to `auth.uid()`.

3. **Enable anonymous sign-ins.** In the Supabase dashboard: *Authentication
   → Sign In / Providers → Anonymous* → toggle on.

4. **Deploy the Edge Functions.** Install the [Supabase CLI](https://supabase.com/docs/guides/cli), then from this folder:

   ```sh
   supabase login
   supabase link --project-ref <your-project-ref>
   supabase functions deploy classify-link
   supabase functions deploy fetch-creator-profile
   ```

   (Project ref is the short ID in your project's dashboard URL, e.g.
   `abcdefghijklmnop`.)

5. **Configure the frontend.** In your project's dashboard under *Project
   Settings → API*, copy the **Project URL** and **anon public key**. Paste
   them into the config block near the top of `collector.html`'s
   `<script type="module">`:

   ```js
   const SUPABASE_URL = 'https://xxxxxxxx.supabase.co';
   const SUPABASE_ANON_KEY = 'eyJ...';
   ```

6. **Open `collector.html`.** Locally (just double-click it, or serve it with
   any static file server) or host it anywhere that serves static files
   (e.g. GitHub Pages). No `.env` file, no build pipeline.

If you open the file before filling in step 5, it shows an inline "not
configured yet" message instead of a blank page or a thrown error.

## Test checklist

- [ ] Create a category (name + emoji icon)
- [ ] Paste a Reel link (`/reel/...`) → files under **Reels**
- [ ] Paste a normal post link (`/p/...`) → files under **Carousels** or **Post** depending on the page's `og:image` count
- [ ] Use a "Not quite right?" chip to manually recategorize an item
- [ ] Add a creator via profile URL → auto-filled fields appear (or blank, editable ones if the fetch fails) → note is required to save
- [ ] Edit a creator, delete a creator, hit "↻ Refresh" on a creator
- [ ] Resize the window below ~860px — sidebar nav should switch to a bottom tab bar
- [ ] Reload the page — categories/items/creators should persist (same browser/session)

## File layout

```
collector.html                                 frontend (this is the app)
supabase-schema.sql                             Postgres schema + RLS policies
supabase/functions/classify-link/index.ts       Reel/Carousel/Post detection
supabase/functions/fetch-creator-profile/index.ts   creator profile lookup
supabase/functions/_shared/cors.ts              shared CORS + fetch/parse helpers
```

## Known limitations (by design, v1)

- One browser/device = one anonymous identity. A different browser starts a
  new, empty archive. Upgradable later to a real account via Supabase's
  anonymous-to-permanent linking without a schema change — not built now.
- Thumbnails/profile pictures are stored as the fetched CDN URL as-is and can
  go stale; "↻ Refresh" on a creator is the mitigation. Items don't have a
  refresh action.
- No PWA/share-sheet integration — paste-in only.
- No drag-to-reorder categories, no multi-device sync.
