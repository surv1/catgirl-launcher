# Voidscar cosmetics service

A tiny Cloudflare Worker that remembers which free cosmetics (Void Horns, Rift Cloak, Floating Crown,
Abyssal Wings, Void Aura) each player wears, so everyone using Voidscar Client sees them. It never sees anyone's login: players prove they
own their account the same way Minecraft servers check it (Mojang's `join` / `hasJoined`).

## Put it online (free, ~5 minutes, all in the Cloudflare dashboard)

1. **Workers & Pages → Create → Create Worker.** Name it `catgirl-cosmetics` (the service's original name, kept so the existing route keeps working), click **Deploy**,
   then **Edit code**, replace everything with the contents of `worker.js`, and click **Deploy**.
2. **Storage & Databases → KV → Create** a namespace called `catgirl-cosmetics`.
3. Back in the Worker: **Settings → Bindings → Add → KV namespace**.
   Variable name `COSMETICS`, pick the namespace you just made.
4. **Settings → Variables and Secrets → Add**, type **Secret**, name `NONCE_SECRET`,
   value: any long random text (mash the keyboard, 40+ characters).
5. **Settings → Domains & Routes → Add → Custom domain:** `api.catgirlclient.lol`.
6. Optional but recommended: add another **Secret** called `ADMIN_TOKEN` (more random text). It lets you take
   down a cape picture someone shouldn't have uploaded (see below).
7. Visit https://api.catgirlclient.lol/v1, it should say `"ok": true`.

## Live emotes (WebSocket + Durable Object)

Walk styles, emotes and outfit changes reach other players instantly through one small Durable Object
per Minecraft server (`LiveRoom`). The worker now imports `schema.js` and declares the Durable Object in
`wrangler.toml`, so deploy it with Wrangler from this folder instead of pasting into the dashboard:

```
npx wrangler deploy
```

Keep your real KV namespace `id` in `wrangler.toml` (the `[[durable_objects.bindings]]` and `[[migrations]]`
blocks at the bottom are new; the free plan supports them). Then `https://api.catgirlclient.lol/v1/live`
should answer `Expected a WebSocket` (426) — that means it's live.

## Taking down a cape picture

Players can upload their own picture or GIF as a cape, and everyone sees it. If someone uploads something
that isn't OK, find their UUID (namemc.com shows it) and run this in PowerShell:

```powershell
Invoke-RestMethod -Method Post -Uri https://api.catgirlclient.lol/v1/admin/remove-cape `
  -Headers @{ Authorization = "Bearer YOUR_ADMIN_TOKEN" } -ContentType 'application/json' `
  -Body '{"uuid":"THEIR_UUID"}'
```

The picture is deleted and blocked, so it can't be uploaded again.

The launcher already points at `https://api.catgirlclient.lol` (see `cosmeticsApi` in `config.json`).

## API

| Call | What it does |
| --- | --- |
| `GET /v1/cosmetics?uuids=a,b,c` | Cosmetics for up to 60 players (cached 30 s) |
| `POST /v1/live/token` | A 24-hour pass for the live connection (same ownership proof as saving) |
| `GET /v1/live?token=…&room=…` | WebSocket: emotes, stops and looks between players on one server |
| `POST /v1/challenge` | A one-time code, valid 2 minutes |
| `PUT /v1/me` `{ username, nonce, cosmetics, capeImage? }` | Save your cosmetics (and optional cape picture), after the launcher has "joined" `sha1(nonce)` with Mojang |
| `GET /v1/cape/<sha256>.png` | A cape picture: frames of 60×96 stacked top to bottom |
| `POST /v1/admin/remove-cape` `{ uuid }` | Take down a cape picture (needs `ADMIN_TOKEN`) |
