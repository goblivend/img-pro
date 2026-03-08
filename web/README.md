# Web app

## Overview

This folder contains small self-contained web apps (interactive demos) that are served by the repository's simple dev server.

## Running the dev server

From the repo root run:

```sh
python scripts/serve.py
```

Open `http://localhost:8000/web/` in your browser and navigate to an app under `web/apps/`.

## Directory structure

- `web/index.html` — top-level landing page for the demos.
- `web/README.md` — this document.
- `web/apps/` — each subfolder here is a separate app/demo.

## Per-app conventions

Each app should live in `web/apps/<app-name>/` and use relative paths so the dev server can serve the files directly. Common filenames:

- `index.html` — required entry page for the app.
- `app.js` — main application logic (required for JS apps).
- `styles.css` — optional but recommended for app styling.
- `renderer.js`, `shaders.js` — optional helpers for graphics or WebGL apps.
- `assets/` — optional folder for images, data, etc.

## Documenting apps

We keep a short `README.md` inside each app directory describing the app and the role of its files. See the `web/apps/mandelbrot/README.md` and `web/apps/pheromones/README.md` files for examples.

## Adding a new app (checklist)

1. Create a new folder: `web/apps/<your-app>/`.
2. Add a minimal `index.html` that references `app.js` and `styles.css` (relative paths).
3. Add `app.js` with your main logic. Keep the app self-contained (no build step required).
4. Add `styles.css` if your app needs styling.
5. If you need assets, add an `assets/` folder and reference assets with relative paths.
6. Add `web/apps/<your-app>/README.md` with a short description and per-file notes.
7. Verify locally by running the dev server and opening `http://localhost:8000/web/apps/<your-app>/`.

## Minimal copy-paste template

index.html (minimal)

```html
<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <link rel="stylesheet" href="styles.css" />
    <title>Your App</title>
  </head>
  <body>
    <div id="app"></div>
    <script src="app.js"></script>
  </body>
</html>
```

app.js (minimal)

```js
// Minimal app.js
document.getElementById("app").textContent = "Hello from your app!";
```

styles.css (optional)

```css
body {
  font-family: system-ui, sans-serif;
  margin: 0;
}
#app {
  padding: 12px;
}
```

## Tips and conventions

- Use lowercase, hyphen-separated folder names for apps (e.g., `my-app`).
- Prefer relative paths so the dev server can serve assets without bundling.
- Add a brief `README.md` for any app that requires extra setup or large assets.

## Support

If you want, I can create `README.md` files for existing apps and provide a diff for review (I won't commit changes).
