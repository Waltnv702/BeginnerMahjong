# American Mah Jongg (web version)

A static site: no build step and no database tables. Online tables use Supabase Realtime (presence), so anyone with the link can play.

## 1. Supabase
1. Use an existing project or create a new one at supabase.com.
2. Go to Project Settings → API and copy the **Project URL** and the **anon / publishable key**.
3. Paste them into `config.js`.
4. Realtime works out of the box. If you have restricted Realtime to private channels only (Realtime → Settings), allow public channels for this project.

The game stores nothing in your database. Each table is a Realtime channel named `mj-table:<code>`.

## 2. Vercel
Either:
- **GitHub:** put these files in a repo, then in Vercel choose Add New → Project, import the repo, framework preset "Other", no build command, output directory `.` (the root).
- **CLI:** from this folder run `npx vercel` (first time) and `npx vercel --prod`.

## Files
- `index.html`: the page and its styles
- `engine.js`: the rules engine, the 2026 card and the computer players
- `app.js`: the table, the helper, undo and online play
- `supabase-room.js`: connects tables through Supabase Realtime
- `config.js`: the Supabase project URL and public key (Supabase's browser library loads from jsDelivr, pinned to v2.120.0)

## Playing
- 1 real player: plays entirely in the browser, no Supabase needed.
- 2–4 real players: the host opens a table and presses **Copy invite link**; friends open the link and press Join.
- The host's browser runs the game and the computer players, so the host keeps the page open. Each player's tiles are encrypted so only they can read them.
