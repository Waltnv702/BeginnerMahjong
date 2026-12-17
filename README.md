# American Mah Jongg (web version)

The game uses its own **Beginner Mahjong Practice Card** (version 1, in `engine.js`): 20 original hands written for this game. It is not the National Mah Jongg League card or any other organization's card, and the game is not affiliated with or endorsed by them.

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

## Player accounts
Players sign up (first and last name, screen name, email, password, date of birth, optional city and state), confirm their email, then log in. Players must be 18 or older. Forgotten passwords are reset by email.

Supabase pieces (project `online-dice-baseball`, migration `mahjong_player_profiles`):
- `public.mj_profiles`: one row per player, readable and editable only by that player (row level security). Date of birth can't be changed.
- `public.mj_handle_new_user()`: trigger on `auth.users` that creates the profile for sign-ups tagged `app = 'mahjong'` and refuses anyone under 18.
- `public.mj_screen_name_available(text)`: lets the sign-up form check a screen name.

Stats (migration `mahjong_hand_results_and_stats`):
- `public.mj_hand_results`: one row per player per finished hand, saved by that player's own device; players can add and read only their own rows, and can't change or delete them.
- `public.mj_my_stats()`: the numbers on the Stats page (hands, wins, win rate, net and average points, self-drawn wins, winning tiles thrown, wall games, jokerless wins, best hand, card hands won, recent tables), split into games with people and games against computers.
- Results come from the players' browsers, so they suit personal stats; check results on the server before using them for prizes or public rankings.

Supabase dashboard settings this needs (Authentication):
- URL Configuration: Site URL `https://beginner-mahjong.vercel.app`, and add it to Redirect URLs, so confirmation and reset links come back to the game.
- Emails: Supabase's built-in email sender only delivers to your own team's addresses, at a low hourly limit. Before opening sign-ups to the public, connect your own email provider (SMTP) under Authentication → Emails.

## Files
- `index.html`: the page, its styles and the account screens
- `sb.js`: the shared Supabase client (keeps players signed in)
- `auth.js`: sign up, log in, password reset and profile
- `stats.js`: saves finished hands, the table summary and the Stats page
- `engine.js`: the rules engine, the practice card and the computer players
- `app.js`: the table, the helper, undo and online play
- `supabase-room.js`: connects tables through Supabase Realtime
- `config.js`: the Supabase project URL and public key (Supabase's browser library loads from jsDelivr, pinned to v2.120.0)

## Playing
- 1 real player: plays entirely in the browser, no Supabase needed.
- 2–4 real players: the host opens a table and presses **Copy invite link**; friends open the link and press Join.
- The host's browser runs the game and the computer players, so the host keeps the page open. Each player's tiles are encrypted so only they can read them.
