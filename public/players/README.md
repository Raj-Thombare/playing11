# Player headshots

The auction screen uses the existing optional `Player.photo` field. It is tried
first by `PlayerPhoto`; when it is missing or fails to load, the UI falls back to
the generated team-colour silhouette with the player's initials.

## Where to put files

Put image files in this folder:

```
public/players/<player-id>.jpg
```

Use the player's existing `id` from `src/data/players.ts` (for example
`MI-rohit-sharma` or `fa-riyansh-arya`). The public URL then maps to:

```
/players/MI-rohit-sharma.jpg
```

## How to set the field

Add the override to that player's source record in `src/data/players.ts`:

```ts
// P(...) records
P("Rohit Sharma", "MI", "BAT", "India", 18, "retained", { ... }, {
  photo: "/players/MI-rohit-sharma.jpg",
});

// FA(...) auction-list records pass it as the optional last argument
FA("Riyansh Arya", "BAT", "India", 0.3, false, 1, "BA1", "/players/fa-riyansh-arya.jpg");
```

The seed script already persists `photo` to Postgres, so after editing the data
run:

```bash
npm run seed
```

Accepted values:

- `/players/<player-id>.jpg` — local file in this folder
- any absolute `https://...` URL
- any existing `/api/...` image path

Recommended crop: square, head-and-shoulders, at least 400 × 400 px. `.jpg`,
`.png`, and `.webp` all work; keep the extension in the field.
