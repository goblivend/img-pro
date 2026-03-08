# README

## Setup

```
"C:\ProgramData\Microsoft\Windows\Start Menu\Programs\Visual Studio 2022\Visual Studio Tools\VC\x64 Native Tools Command Prompt for VS 2022.lnk"
```

```bat
"C:\Program Files (x86)\Intel\oneAPI\setvars.bat"
```

(possibility to open vscode from here: => `code <path>`, then powershell can work)

## Running

```powershell
del cpp\mandelbrot.exe && icpx.exe -fsycl cpp\mandelbrot.cpp -o cpp\mandelbrot.exe
```

## Web Mandelbrot GPU app

I added a small WebGL-based app in `web/` that renders the Mandelbrot set on the GPU (fragment shader) and provides UI controls for parameters. It uses `dat.GUI` (via CDN) and can save larger rendered images to PNG.

How to run

1. Open `web/index.html` in a modern browser (WebGL2 required).
2. Use the controls on the right to change center, scale, iterations, and output resolution.
3. Click "Render (preview)" to update the canvas, or enable "Continuous Preview" for live updates. Click "Save Image" to generate a PNG at the chosen resolution.

Files added:

- web/index.html
- web/styles.css
- web/app.js

## Running the web app (use HTTP server)

Modern browsers require ES modules to be served with proper MIME types and do not allow module fetches from `file://` origin. Start a local HTTP server from the project root and open the page at `http://localhost:PORT/web/index.html`.

Recommended (Python built-in server that fixes MIME for `.js`):

```powershell
python scripts\serve.py 8000
# then open http://localhost:8000/web/index.html
```

Alternative quick options:

- Python built-in (may work as-is on many systems):

```powershell
python -m http.server 8000
# open http://localhost:8000/web/index.html
```

- Node `http-server` via `npx`:

```powershell
npx http-server . -p 8000
# open http://localhost:8000/web/index.html
```

Do NOT use `--disable-web-security` in your browser for normal development — it weakens security.
