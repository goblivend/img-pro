// GLSL shader sources separated from UI and renderer logic
export const vsSource = `#version 300 es
precision highp float;
in vec2 aPos;
out vec2 uv;
void main(){
  uv = (aPos + 1.0) * 0.5;
  gl_Position = vec4(aPos,0.0,1.0);
}
`;

export const fsSource = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 fragColor;
uniform vec2 u_resolution;
uniform vec2 u_center;
uniform float u_scale;
uniform int u_maxIter;
uniform int u_palette;
uniform float u_gamma;
// HSV -> RGB helper (must be at global scope in GLSL)
vec3 hsv2rgb(in vec3 c){
  vec3 p = abs(fract(c.xxx + vec3(0.0, 2.0/3.0, 1.0/3.0)) * 6.0 - vec3(3.0));
  return c.z * mix(vec3(1.0), clamp(p - vec3(1.0), 0.0, 1.0), c.y);
}

void main(){
  vec2 p = (uv - 0.5) * vec2(u_resolution.x/u_resolution.y, 1.0);
  vec2 c = u_center + p * u_scale;
  vec2 z = vec2(0.0);
  int i;
  for(i=0;i<u_maxIter;i++){
    float x = (z.x*z.x - z.y*z.y) + c.x;
    float y = (2.0*z.x*z.y) + c.y;
    z = vec2(x,y);
    if(dot(z,z) > 4.0) break;
  }
  // smooth iteration value
  float t = float(i) - log2(log2(max(4.0, dot(z,z))));
  t = clamp(t / float(u_maxIter), 0.0, 1.0);

  // color mapping: multiple selectable palettes
  float tt = pow(t, 0.35);
  vec3 col = vec3(0.0);
  if(u_palette == 0){
    // warm orange
    float hue = 0.08 + 0.12 * (1.0 - tt);
    float sat = 0.85;
    float val = 0.12 + 0.88 * tt;
    col = hsv2rgb(vec3(hue, sat, val));
  } else if(u_palette == 1){
    // psychedelic rainbow
    float hue = mod(0.6 + tt*1.8, 1.0);
    col = hsv2rgb(vec3(hue, 0.9, 0.85));
    col = pow(col, vec3(0.9));
  } else if(u_palette == 2){
    // cool blue-green
    float hue = 0.55 + 0.25 * (1.0 - tt);
    float sat = 0.9;
    float val = 0.15 + 0.85 * tt;
    col = hsv2rgb(vec3(hue, sat, val));
  } else {
    // sunset gradient
    vec3 a = vec3(0.02,0.01,0.0);
    vec3 b = vec3(0.9,0.4,0.05);
    vec3 c = vec3(0.95,0.8,0.5);
    col = mix(mix(a,b, smoothstep(0.0,0.6,tt)), c, smoothstep(0.6,1.0,tt));
  }

  // interior set -> pure black
  if(i >= u_maxIter) col = vec3(0.0);

  // gamma correction (controlled by uniform)
  col = pow(col, vec3(u_gamma));

  fragColor = vec4(col,1.0);
}
`;
