// UI-only code for mandelbrot subapp: import renderer module and wire up controls
import { createRenderer } from './renderer.js';

const canvas = document.getElementById('preview');
let renderer;
try{
  renderer = createRenderer(canvas);
}catch(e){
  alert('WebGL2 is required — open this page in a modern browser.');
  throw e;
}

// create GUI
const gui = new dat.GUI({ autoPlace: false });
document.getElementById('gui').appendChild(gui.domElement);

const params = {
  centerX: -0.6,
  centerY: 0.0,
  scale: 2.5,
  maxIter: 400,
  outWidth: 1920,
  outHeight: 1080,
  continuous: false
};

// palette and gamma controls
params.palette = 0;
params.gamma = 0.8;

// add read/write parameters
const ctrlCenterX = gui.add(params, 'centerX', -2.5, 2.5, 0.0001).name('Center X');
const ctrlCenterY = gui.add(params, 'centerY', -2.5, 2.5, 0.0001).name('Center Y');
const ctrlScale = gui.add(params, 'scale', 0.000001, 4.0, 0.000001).name('Scale');
ctrlCenterX.listen();
ctrlCenterY.listen();
ctrlScale.listen();
gui.add(params, 'maxIter', 10, 2000, 1).name('Max Iter');
gui.add(params, 'outWidth', 256, 8192, 1).name('Output W');
gui.add(params, 'outHeight', 256, 8192, 1).name('Output H');
gui.add(params, 'continuous').name('Continuous Preview');
gui.add(params, 'palette', { Orange:0, Rainbow:1, Cool:2, Sunset:3 }).name('Palette').onChange(()=> renderer.render(params));
gui.add(params, 'gamma', 0.2, 2.5, 0.01).name('Gamma').onChange(()=> renderer.render(params));

// live cursor info (read-only)
params.cursorX = 0.0;
params.cursorY = 0.0;
params.hoverIter = 0.0;
gui.add(params, 'cursorX').name('Cursor X').listen();
gui.add(params, 'cursorY').name('Cursor Y').listen();
gui.add(params, 'hoverIter').name('Hover Iter').listen();

document.getElementById('renderBtn').addEventListener('click', ()=> renderer.render(params));

document.getElementById('saveBtn').addEventListener('click', async ()=>{
  try{
    const url = await renderer.renderToPNGDataURL(params);
    const a = document.createElement('a'); a.href = url; a.download = 'mandelbrot.png'; a.click();
  }catch(e){
    alert('Save failed: ' + (e && e.message ? e.message : e));
  }
});

// --- Interaction: drag to pan, wheel to zoom (pointer under cursor remains fixed while zooming)
function getCanvasSize() {
  const rect = canvas.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  // use drawing-buffer size (device pixels)
  const width = Math.max(1, Math.floor(rect.width * dpr));
  const height = Math.max(1, Math.floor(rect.height * dpr));
  return { width, height, dpr };
}

function screenToComplex(px, py) {
  // px/py are CSS pixels relative to canvas top-left; convert to device pixels
  const { width, height, dpr } = getCanvasSize();
  const dx = px * dpr;
  const dy = py * dpr;
  // note: canvas Y is top->down, shader UV Y is bottom->up, so invert Y
  const uvx = dx / width;
  const uvy = 1.0 - (dy / height);
  const aspect = width / height;
  const cx = params.centerX + (uvx - 0.5) * aspect * params.scale;
  const cy = params.centerY + (uvy - 0.5) * params.scale;
  return { x: cx, y: cy };
}

// compute smooth iteration count at a given complex point (returns float)
function computeSmoothIter(cx, cy, maxIter){
  let x = 0.0, y = 0.0;
  let xx = 0.0, yy = 0.0;
  let i = 0;
  for(i=0;i<maxIter;i++){
    // z = z^2 + c
    const xt = x*x - y*y + cx;
    y = 2.0*x*y + cy;
    x = xt;
    xx = x*x; yy = y*y;
    if(xx + yy > 4.0) break;
  }
  if(i >= maxIter) return maxIter;
  const mag2 = xx + yy;
  // smooth iteration
  const mu = i - Math.log2(Math.log2(Math.max(mag2, 1e-8)));
  return mu;
}

let dragging = false;
let lastX = 0, lastY = 0;

canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture(e.pointerId);
  dragging = true;
  const rect = canvas.getBoundingClientRect();
  lastX = e.clientX - rect.left;
  lastY = e.clientY - rect.top;
});

canvas.addEventListener('pointermove', (e) => {
  const rect = canvas.getBoundingClientRect();
  const x = e.clientX - rect.left;
  const y = e.clientY - rect.top;
  // update cursor info even when not dragging
  const cpx = screenToComplex(x, y);
  params.cursorX = cpx.x;
  params.cursorY = cpx.y;
  params.hoverIter = computeSmoothIter(cpx.x, cpx.y, params.maxIter);

  if (!dragging) return;
  // keep complex coordinate under cursor fixed by adjusting center
  const cBefore = screenToComplex(lastX, lastY);
  const cAfter = screenToComplex(x, y);
  params.centerX += (cBefore.x - cAfter.x);
  params.centerY += (cBefore.y - cAfter.y);
  lastX = x; lastY = y;
  renderer.render(params);
});

canvas.addEventListener('pointerup', (e) => {
  try { canvas.releasePointerCapture(e.pointerId); } catch(_) {}
  dragging = false;
});

canvas.addEventListener('pointercancel', (e) => {
  try { canvas.releasePointerCapture(e.pointerId); } catch(_) {}
  dragging = false;
});

canvas.addEventListener('wheel', (e) => {
  // zoom centered on pointer: compute complex coordinate under cursor before changing scale
  e.preventDefault();
  const rect = canvas.getBoundingClientRect();
  const px = e.clientX - rect.left;
  const py = e.clientY - rect.top;

  // complex coordinate at pointer before zoom
  const cBefore = screenToComplex(px, py);

  const { width, height, dpr } = getCanvasSize();
  const aspect = width / height;

  const oldScale = params.scale;
  // choose zoom factor: negative deltaY -> zoom in, positive -> zoom out
  const zoomFactor = Math.exp(e.deltaY * 0.001);
  const newScale = Math.max(1e-24, oldScale * zoomFactor);

  // UV of pointer in device pixels
  const dx = px * dpr;
  const dy = py * dpr;
  const uvx = dx / width;
  const uvy = 1.0 - (dy / height);

  // set new scale and recenter so cBefore maps to same uv
  params.scale = newScale;
  params.centerX = cBefore.x - (uvx - 0.5) * aspect * newScale;
  params.centerY = cBefore.y - (uvy - 0.5) * newScale;

  renderer.render(params);
}, { passive: false });

// handle window resizes
window.addEventListener('resize', () => {
  if (renderer && renderer.resize) renderer.resize();
  renderer.render(params);
});

let running = true;
let rafId = null;
function animate(){
  if(!running){ if(rafId){ cancelAnimationFrame(rafId); rafId = null; } return; }
  if(params.continuous) renderer.render(params);
  rafId = requestAnimationFrame(animate);
}
renderer.render(params);
rafId = requestAnimationFrame(animate);

// Back button: stop animation and navigate back to apps list
const backBtn = document.getElementById('backBtn');
if (backBtn) {
    backBtn.addEventListener('click', (e) => {
    e.preventDefault();
    running = false;
    if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
    try { if (renderer && renderer.dispose) renderer.dispose(); } catch(_) {}
    window.location.href = '../../index.html';
  });
}
