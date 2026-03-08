import { vsSource, fsSource } from './shaders.js';

function compileShader(gl, src, type){
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if(!gl.getShaderParameter(s, gl.COMPILE_STATUS)){
    console.error('Shader compile error:', gl.getShaderInfoLog(s));
  }
  return s;
}

function createProgram(gl, vsSrc, fsSrc){
  const vs = compileShader(gl, vsSrc, gl.VERTEX_SHADER);
  const fs = compileShader(gl, fsSrc, gl.FRAGMENT_SHADER);
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.bindAttribLocation(prog, 0, 'aPos');
  gl.linkProgram(prog);
  if(!gl.getProgramParameter(prog, gl.LINK_STATUS)) console.error('Program link error:', gl.getProgramInfoLog(prog));
  return prog;
}

export function createRenderer(canvas){
  const gl = canvas.getContext('webgl2');
  if(!gl) throw new Error('WebGL2 required');

  const prog = createProgram(gl, vsSource, fsSource);

  // setup VBO
  const quadV = new Float32Array([-1,-1, 1,-1, -1,1, 1,1]);
  const vbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, quadV, gl.STATIC_DRAW);

  function resize() {
    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    // Set CSS size explicitly to avoid layout changes, and drawing buffer scaled by DPR
    canvas.style.width = rect.width + 'px';
    canvas.style.height = rect.height + 'px';
    canvas.width = Math.max(1, Math.floor(rect.width * dpr));
    canvas.height = Math.max(1, Math.floor(rect.height * dpr));
    gl.viewport(0,0,canvas.width,canvas.height);
  }

  function render(params){
    resize();
    gl.useProgram(prog);
    gl.enableVertexAttribArray(0);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    gl.uniform2f(gl.getUniformLocation(prog, 'u_resolution'), canvas.width, canvas.height);
    gl.uniform2f(gl.getUniformLocation(prog, 'u_center'), params.centerX, params.centerY);
    gl.uniform1f(gl.getUniformLocation(prog, 'u_scale'), params.scale);
    gl.uniform1i(gl.getUniformLocation(prog, 'u_maxIter'), params.maxIter);
    gl.uniform1i(gl.getUniformLocation(prog, 'u_palette'), params.palette || 0);
    gl.uniform1f(gl.getUniformLocation(prog, 'u_gamma'), params.gamma || 0.8);

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  async function renderToPNGDataURL(params){
    const off = document.createElement('canvas');
    off.width = params.outWidth;
    off.height = params.outHeight;
    const gl2 = off.getContext('webgl2');
    if(!gl2) throw new Error('WebGL2 required for offscreen render');

    const prog2 = createProgram(gl2, vsSource, fsSource);
    const quadV2 = new Float32Array([-1,-1, 1,-1, -1,1, 1,1]);
    const vbo2 = gl2.createBuffer(); gl2.bindBuffer(gl2.ARRAY_BUFFER, vbo2); gl2.bufferData(gl2.ARRAY_BUFFER, quadV2, gl2.STATIC_DRAW);

    gl2.useProgram(prog2);
    gl2.viewport(0,0,off.width, off.height);
    gl2.enableVertexAttribArray(0);
    gl2.bindBuffer(gl2.ARRAY_BUFFER, vbo2);
    gl2.vertexAttribPointer(0, 2, gl2.FLOAT, false, 0, 0);
    gl2.uniform2f(gl2.getUniformLocation(prog2,'u_resolution'), off.width, off.height);
    gl2.uniform2f(gl2.getUniformLocation(prog2,'u_center'), params.centerX, params.centerY);
    gl2.uniform1f(gl2.getUniformLocation(prog2,'u_scale'), params.scale);
    gl2.uniform1i(gl2.getUniformLocation(prog2,'u_maxIter'), params.maxIter);
    gl2.uniform1i(gl2.getUniformLocation(prog2,'u_palette'), params.palette || 0);
    gl2.uniform1f(gl2.getUniformLocation(prog2,'u_gamma'), params.gamma || 0.8);
    gl2.drawArrays(gl2.TRIANGLE_STRIP, 0, 4);

    const pixels = new Uint8Array(off.width * off.height * 4);
    gl2.readPixels(0,0,off.width,off.height, gl2.RGBA, gl2.UNSIGNED_BYTE, pixels);

    const tmp = document.createElement('canvas'); tmp.width = off.width; tmp.height = off.height; const ctx = tmp.getContext('2d');
    const imageData = ctx.createImageData(off.width, off.height);
    for(let y=0;y<off.height;y++){
      const srcRow = y; const dstRow = off.height - 1 - y;
      const srcStart = srcRow * off.width * 4; const dstStart = dstRow * off.width *4;
      imageData.data.set(pixels.subarray(srcStart, srcStart + off.width*4), dstStart);
    }
    ctx.putImageData(imageData, 0, 0);
    return tmp.toDataURL('image/png');
  }

  return { render, renderToPNGDataURL, resize };
}
