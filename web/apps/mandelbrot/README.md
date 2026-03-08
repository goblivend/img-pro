# Mandelbrot Subapp

## Description

Interactive Mandelbrot renderer using WebGL2 fragment shaders. The app provides a GPU-powered preview and an option to render larger images offscreen and save as PNG.

## Files and roles

- `index.html` — entry page and layout (canvas, controls).
- `app.js` — UI glue: dat.GUI controls, interaction (pan/zoom), and wiring to the renderer.
- `renderer.js` — WebGL2 renderer: compiles shaders, draws fullscreen quad, provides `render()` and `renderToPNGDataURL()`.
- `shaders.js` — GLSL vertex + fragment shader sources (color palettes, iteration logic).
- `styles.css` — app-specific styling.

## Running locally

1. Start the dev server from the repo root:

```sh
python scripts/serve.py
```

2. Open the app at:

```
http://localhost:8000/web/apps/mandelbrot/
```

## Notes

- This app requires a modern browser with WebGL2. If WebGL2 is unavailable, the page will alert the user.
- The renderer supports offscreen (higher-resolution) rendering via `renderToPNGDataURL()` which is used by the "Save Image" button.
- If you add large palettes or assets, keep them inside the app folder and reference them with relative paths.
