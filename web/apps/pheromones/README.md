# Pheromones Subapp

## Description

Agent-based pheromone simulation. The app simulates many agents depositing and following pheromone trails on a grid. It prefers WebGL2 for GPU acceleration and falls back to a CPU renderer when WebGL2 is unavailable.

## Files and roles

- `index.html` — app layout including controls and canvas.
- `app.js` — main simulation logic, UI bindings, and WebGL2 setup with CPU fallback.
- `styles.css` — styling for the app layout and controls.

## Running locally

1. Start the dev server from the repo root:

```sh
python scripts/serve.py
```

2. Open the app at:

```
http://localhost:8000/web/apps/pheromones/
```

## Notes

- This app is interactive and GPU-accelerated; performance depends on your GPU and the chosen resolution/agent count.
- The UI contains many controls (resolution, agent count, deposit/evaporation, blur/diffuse, presets) and supports popping out settings into a separate window.
- If you add large assets or shaders, keep them in the app folder and reference via relative paths.
