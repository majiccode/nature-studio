(() => {
  function srgbToLinear(c) {
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  }

  function parseColor(color) {
    if (!color) return [0, 0, 0, 1];
    if (color[0] === '#') {
      let hex = color.slice(1);
      if (hex.length === 3) hex = hex.split('').map((c) => c + c).join('');
      return [
        parseInt(hex.slice(0, 2), 16),
        parseInt(hex.slice(2, 4), 16),
        parseInt(hex.slice(4, 6), 16),
        1
      ];
    }
    const match = color.match(/rgba?\(([^)]+)\)/i);
    if (match) {
      const parts = match[1].split(',').map((p) => parseFloat(p.trim()));
      return [parts[0] || 0, parts[1] || 0, parts[2] || 0, parts[3] == null ? 1 : parts[3]];
    }
    return [0, 0, 0, 1];
  }

  function toLinear(color) {
    const c = parseColor(color);
    return {
      rgb: [srgbToLinear(c[0] / 255), srgbToLinear(c[1] / 255), srgbToLinear(c[2] / 255)],
      a: c[3]
    };
  }

  const SCENE_VS = `#version 300 es
layout(location = 0) in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

  const SCENE_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;

uniform vec2 uRes;
uniform vec2 uOutRes;
uniform vec3 uView;
uniform float uGroundFrac;
uniform vec2 uTerrain;
uniform vec3 uSky[4];
uniform vec3 uGround[3];
uniform vec3 uHaze;
uniform float uHazeStrength;
uniform float uHazeAmt;
uniform vec3 uSunColor;
uniform vec3 uGlowColor;
uniform float uGlowAlpha;
uniform vec4 uSun; // x, y, radius, intensity
uniform float uGlowAmt;
uniform float uStars;
uniform sampler2D uWood;
uniform sampler2D uCloud;
uniform sampler2D uHill;
uniform sampler2D uDirt;
uniform sampler2D uWater;
uniform sampler2D uScenery;
uniform sampler2D uRock;
uniform sampler2D uLeaf;
uniform sampler2D uFolliage;
uniform sampler2D uSnow;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float terrainNoise(float x) {
  float cell = floor(x);
  float t = fract(x);
  t = t * t * (3.0 - 2.0 * t);
  return mix(hash21(vec2(cell, 31.7)), hash21(vec2(cell + 1.0, 31.7)), t) * 2.0 - 1.0;
}

vec3 toLinear(vec3 c) {
  return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), c));
}

vec3 starField(vec2 px, float amt) {
  vec2 p = px / 22.0;
  vec2 cell = floor(p);
  vec2 local = fract(p) - 0.5;
  float h = hash21(cell);
  vec2 off = vec2(hash21(cell + 3.17), hash21(cell + 9.41)) - 0.5;
  float d = length(local - off * 0.55);
  float star = step(0.86, h) * smoothstep(0.085, 0.0, d);
  float bright = 0.45 + 0.55 * hash21(cell + 17.3);
  return vec3(0.78, 0.86, 1.0) * star * bright * amt;
}

void main() {
  vec2 screenUv = vec2(vUv.x, 1.0 - vUv.y);
  // Render only the visible part of the world at display resolution.
  vec2 screenPx = screenUv * uOutRes;
  vec2 worldPx = (screenPx - uView.xy) / max(uView.z, 0.00001);
  vec2 worldUv = worldPx / uRes;
  vec2 px = worldPx;
  float horizon = uGroundFrac * uRes.y;
  float terrainHeight = (terrainNoise(px.x / (uRes.x * 0.2)) * 0.7
    + terrainNoise(px.x / (uRes.x * 0.075)) * 0.3) * uRes.y * 0.03 * uTerrain.x;
  float terrainHorizon = horizon + terrainHeight;

  vec2 sunPos = vec2(uSun.x * uRes.x, uSun.y * horizon);
  float d = distance(px, sunPos);
  float rPix = max(1.5, uSun.z * uRes.x);

  // Sun / moon disc with soft edge and mild limb darkening, in HDR energy
  float disc = smoothstep(rPix + 1.2, rPix - 1.2, d);
  float limb = 1.0 - 0.35 * smoothstep(0.0, rPix, d);
  float energy = pow(uSun.w, 2.0) * 6.5 + 0.25;
  vec3 sunHDR = uSunColor * energy * disc * limb;

  // Atmospheric halo (inverse-square core + exponential scattering)
  float halo = 1.0 / (1.0 + pow(d / (uRes.x * 0.034), 2.0));
  halo += 0.38 * exp(-d / (uRes.x * 0.13));
  vec3 glowHDR = uGlowColor * uGlowAlpha * uGlowAmt * halo * (0.5 + uSun.w * 1.5);

  vec3 color;

  if (px.y <= terrainHorizon) {
    float t = clamp(px.y / max(horizon, 1.0), 0.0, 1.0);
    vec3 sky;
    if (t < 0.45) sky = mix(uSky[0], uSky[1], t / 0.45);
    else if (t < 0.78) sky = mix(uSky[1], uSky[2], (t - 0.45) / 0.33);
    else sky = mix(uSky[2], uSky[3], (t - 0.78) / 0.22);
    color = sky;

    float hazeBand = smoothstep(0.42, 1.0, t) * (0.14 + uHazeAmt * 0.6 * uHazeStrength);
    color = mix(color, uHaze, hazeBand);

    color += starField(px, uStars) * smoothstep(1.0, 0.35, t);
    color += sunHDR + glowHDR;
  } else {
    float g = clamp((px.y - terrainHorizon) / max(uRes.y - terrainHorizon, 1.0), 0.0, 1.0);
    vec3 ground;
    if (g < 0.2) ground = mix(uGround[0], uGround[1], g / 0.2);
    else ground = mix(uGround[1], uGround[2], (g - 0.2) / 0.8);
    color = ground;
    float terrainShade = terrainNoise(px.x / (uRes.x * 0.12) + g * 2.0) * 0.035 * (1.0 - g);
    color *= 1.0 + terrainShade;

    float gh = (1.0 - smoothstep(0.0, 0.55, g)) * (0.14 + uHazeAmt * 0.42 * uHazeStrength);
    color = mix(color, uHaze, gh);
    color += glowHDR * 0.22 * (1.0 - smoothstep(0.0, 0.6, g));
  }

  // Composite the 8-bit brush layers in linear light
  vec4 cloud = texture(uCloud, worldUv);
  color = mix(color, toLinear(cloud.rgb), cloud.a);
  vec4 hill = texture(uHill, worldUv);
  color = mix(color, toLinear(hill.rgb), hill.a);
  vec4 water = texture(uWater, worldUv);
  vec4 dirt = texture(uDirt, worldUv);
  color = mix(color, toLinear(dirt.rgb), dirt.a);
  color = mix(color, toLinear(water.rgb), water.a);
  vec4 scenery = texture(uScenery, worldUv);
  color = mix(color, toLinear(scenery.rgb), scenery.a);
  vec4 wood = texture(uWood, worldUv);
  color = mix(color, toLinear(wood.rgb), wood.a);
  vec4 leaf = texture(uLeaf, worldUv);
  color = mix(color, toLinear(leaf.rgb), leaf.a);
  vec4 folliage = texture(uFolliage, worldUv);
  color = mix(color, toLinear(folliage.rgb), folliage.a);
  vec4 rock = texture(uRock, worldUv);
  color = mix(color, toLinear(rock.rgb), rock.a);
  vec4 snow = texture(uSnow, worldUv);
  color = mix(color, toLinear(snow.rgb), snow.a);

  float mistWidth = max(1.0, uRes.y * (0.02 + uTerrain.y * 0.18));
  float horizonMist = exp(-pow((px.y - terrainHorizon) / mistWidth, 2.0));
  float mistAmount = horizonMist * (0.07 + uHazeAmt * 0.16) * clamp(uHazeStrength, 0.5, 1.5)
    * (0.5 + uTerrain.y) * step(0.001, uTerrain.y);
  color = mix(color, uHaze, clamp(mistAmount, 0.0, 0.2));

  outColor = vec4(max(color, 0.0), 1.0);
}`;

  const BRIGHT_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uScene;
uniform vec2 uTexel;
uniform float uThreshold;

void main() {
  vec3 c = texture(uScene, vUv + uTexel * vec2(-1.0, -1.0)).rgb;
  c += texture(uScene, vUv + uTexel * vec2(1.0, -1.0)).rgb;
  c += texture(uScene, vUv + uTexel * vec2(-1.0, 1.0)).rgb;
  c += texture(uScene, vUv + uTexel * vec2(1.0, 1.0)).rgb;
  c *= 0.25;

  float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float knee = max(lum - uThreshold, 0.0);
  float contrib = knee / max(lum, 1e-4);
  outColor = vec4(c * contrib, 1.0);
}`;

  const BLUR_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uTex;
uniform vec2 uDir;

void main() {
  vec3 sum = texture(uTex, vUv).rgb * 0.227027;
  sum += texture(uTex, vUv + uDir * 1.384615).rgb * 0.316216;
  sum += texture(uTex, vUv - uDir * 1.384615).rgb * 0.316216;
  sum += texture(uTex, vUv + uDir * 3.230769).rgb * 0.070270;
  sum += texture(uTex, vUv - uDir * 3.230769).rgb * 0.070270;
  outColor = vec4(sum, 1.0);
}`;

  const FINAL_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uScene;
uniform sampler2D uBloom;
uniform float uExposure;
uniform float uBloomStrength;

vec3 aces(vec3 x) {
  const float a = 2.51;
  const float b = 0.03;
  const float c = 2.43;
  const float d = 0.59;
  const float e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

vec3 linearToSrgb(vec3 c) {
  return mix(
    c * 12.92,
    1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055,
    step(vec3(0.0031308), c)
  );
}

void main() {
  vec3 scene = texture(uScene, vUv).rgb;
  vec3 bloom = texture(uBloom, vUv).rgb;
  vec3 color = scene + bloom * uBloomStrength;
  color *= uExposure;
  color = aces(color);
  color = linearToSrgb(color);

  float dither = (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
  color += dither;

  outColor = vec4(color, 1.0);
}`;

  const EFFECT_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;

uniform sampler2D uTex;
uniform vec2 uRes;
uniform int uType;
uniform float uParam;
uniform float uSeed;

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float luminance(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }

vec3 sampleClamped(vec2 uv) { return texture(uTex, clamp(uv, vec2(0.0), vec2(1.0))).rgb; }

vec3 softPaint(vec2 uv, float radius) {
  vec2 texel = vec2(radius) / uRes;
  vec3 center = sampleClamped(uv);
  vec3 sum = center * 2.0;
  float weights = 2.0;
  for (int i = 0; i < 8; i++) {
    float angle = float(i) * 0.785398163;
    vec3 color = sampleClamped(uv + vec2(cos(angle), sin(angle)) * texel);
    float weight = exp(-dot(color - center, color - center) * 18.0);
    sum += color * weight;
    weights += weight;
  }
  return sum / weights;
}

void main() {
  vec3 c = texture(uTex, vUv).rgb;
  float p = clamp(uParam, 0.0, 1.0);

  if (uType == 0) {
    // Vignette
    vec2 q = (vUv - 0.5) * vec2(uRes.x / uRes.y, 1.0);
    float maxD = length(vec2(0.5 * uRes.x / uRes.y, 0.5));
    float d = length(q) / maxD;
    c *= 1.0 - smoothstep(0.35, 1.0, d) * p * 0.95;
  } else if (uType == 1) {
    // Film grain: luma-weighted, a little stronger in the shadows
    float n = hash12(gl_FragCoord.xy + uSeed * 37.0) - 0.5;
    float lum = dot(c, vec3(0.299, 0.587, 0.114));
    c += n * p * (0.24 - 0.12 * lum);
  } else if (uType == 2) {
    // Chromatic aberration: push red out, blue in
    vec2 dir = vUv - 0.5;
    float amt = p * 0.012;
    float r = texture(uTex, vUv + dir * amt).r;
    float b = texture(uTex, vUv - dir * amt).b;
    c = vec3(r, c.g, b);
  } else if (uType == 3) {
    // Saturation
    float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
    float s = 0.35 + p * 1.9;
    c = mix(vec3(lum), c, s);
  } else if (uType == 4) {
    // Contrast
    float k = 0.4 + p * 1.8;
    c = (c - 0.5) * k + 0.5;
  } else if (uType == 5) {
    // Warm grade with a cool shadow split
    float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c.r = c.r * (1.0 + 0.2 * p) + 0.025 * p;
    c.g = c.g * (1.0 + 0.05 * p);
    c.b = c.b * (1.0 - 0.18 * p);
    c.b += (1.0 - lum) * 0.04 * p;
  } else if (uType == 6) {
    vec2 px = vUv * uRes;
    vec2 pigment = vec2(hash12(floor(px / 6.0)), hash12(floor(px / 6.0) + 17.0)) - 0.5;
    vec3 wash = softPaint(vUv + pigment * p * 2.0 / uRes, 1.0 + p * 4.0);
    float paper = hash12(floor(px)) * 0.045 + hash12(floor(px / 3.0)) * 0.025;
    float edge = length(c - wash);
    wash = mix(wash, vec3(0.98, 0.965, 0.93), 0.08 + paper);
    wash *= 1.0 - edge * 0.45;
    c = mix(c, wash, p);
  } else if (uType == 7) {
    float radius = 1.5 + p * 5.0;
    vec3 bestMean = c;
    float bestVariance = 100.0;
    for (int quadrant = 0; quadrant < 4; quadrant++) {
      vec2 direction = vec2(quadrant % 2 == 0 ? -1.0 : 1.0, quadrant < 2 ? -1.0 : 1.0);
      vec3 mean = vec3(0.0), squared = vec3(0.0);
      for (int y = 0; y < 3; y++) for (int x = 0; x < 3; x++) {
        vec3 color = sampleClamped(vUv + vec2(float(x), float(y)) * direction * radius / (2.0 * uRes));
        mean += color; squared += color * color;
      }
      mean /= 9.0;
      float variance = dot(abs(squared / 9.0 - mean * mean), vec3(1.0));
      if (variance < bestVariance) { bestVariance = variance; bestMean = mean; }
    }
    float canvas = (hash12(floor(vUv * uRes)) - 0.5) * 0.018;
    c = mix(c, bestMean + canvas, p);
  } else if (uType == 8) {
    float spacing = 3.0 + p * 7.0;
    vec2 px = vUv * uRes;
    vec2 cell = floor(px / spacing);
    vec2 offset = vec2(hash12(cell), hash12(cell + 13.0)) - 0.5;
    vec2 center = (cell + 0.5 + offset * 0.4) * spacing;
    vec3 pigment = sampleClamped(center / uRes);
    float radius = spacing * (0.24 + (1.0 - luminance(pigment)) * 0.22);
    float dotMask = 1.0 - smoothstep(radius - 0.6, radius + 0.6, distance(px, center));
    vec3 paper = vec3(0.97, 0.955, 0.92);
    c = mix(c, mix(paper, pigment * 0.88, dotMask), p);
  } else if (uType == 9) {
    float spacing = 3.5 + p * 6.5;
    vec2 px = vUv * uRes;
    float angle = 0.785398163;
    mat2 rotate = mat2(cos(angle), -sin(angle), sin(angle), cos(angle));
    vec2 grid = rotate * px / spacing;
    vec2 center = floor(grid) + 0.5;
    vec2 samplePx = transpose(rotate) * (center * spacing);
    vec3 ink = sampleClamped(samplePx / uRes);
    float darkness = 1.0 - luminance(ink);
    float radius = sqrt(max(0.0, darkness)) * 0.62;
    float dots = 1.0 - smoothstep(radius - 0.06, radius + 0.06, length(fract(grid) - 0.5));
    vec3 print = mix(vec3(0.98, 0.965, 0.935), ink * 0.4, dots);
    c = mix(c, print, p);
  } else if (uType == 10) {
    vec2 texel = 1.0 / uRes;
    float center = luminance(c);
    float blur = luminance(softPaint(vUv, 2.0 + p * 3.0));
    float edgeX = luminance(sampleClamped(vUv + vec2(texel.x, 0.0))) - luminance(sampleClamped(vUv - vec2(texel.x, 0.0)));
    float edgeY = luminance(sampleClamped(vUv + vec2(0.0, texel.y))) - luminance(sampleClamped(vUv - vec2(0.0, texel.y)));
    float sketch = clamp(center / max(0.03, blur), 0.0, 1.0);
    sketch -= length(vec2(edgeX, edgeY)) * 1.7;
    vec2 px = vUv * uRes;
    float hatch = smoothstep(0.68, 0.94, sin((px.x + px.y) * 1.5) * 0.5 + 0.5);
    sketch -= hatch * (1.0 - center) * 0.16;
    sketch -= hash12(floor(px)) * 0.035;
    c = mix(c, vec3(clamp(sketch, 0.0, 1.0)) * vec3(0.97, 0.96, 0.93), p);
  } else if (uType == 11) {
    vec3 sum = c * 2.0;
    float weightSum = 2.0;
    float radius = 2.0 + p * 12.0;
    for (int i = 0; i < 16; i++) {
      float angle = float(i) * 2.39996323;
      float distance = sqrt((float(i) + 0.5) / 16.0) * radius;
      vec3 color = sampleClamped(vUv + vec2(cos(angle), sin(angle)) * distance / uRes);
      float weight = 0.6 + pow(luminance(color), 4.0) * 3.0;
      sum += color * weight; weightSum += weight;
    }
    c = mix(c, sum / weightSum, p * 0.85);
  }

  outColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}`;

  const EFFECT_TYPES = {
    vignette: 0,
    grain: 1,
    chromatic: 2,
    saturation: 3,
    contrast: 4,
    warm: 5,
    watercolour: 6,
    oil: 7,
    pointillism: 8,
    halftone: 9,
    pencil: 10,
    bokeh: 11
  };

  function compile(gl, type, src) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      throw new Error('HDR shader compile failed: ' + log);
    }
    return shader;
  }

  function link(gl, vsSrc, fsSrc) {
    const vs = compile(gl, gl.VERTEX_SHADER, vsSrc);
    const fs = compile(gl, gl.FRAGMENT_SHADER, fsSrc);
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(prog);
      gl.deleteProgram(prog);
      throw new Error('HDR program link failed: ' + log);
    }
    return prog;
  }

  function create(canvas) {
    let gl;
    try {
      gl = canvas.getContext('webgl2', {
        alpha: false,
        antialias: false,
        depth: false,
        stencil: false,
        preserveDrawingBuffer: true,
        powerPreference: 'high-performance'
      });
    } catch (_) {
      gl = null;
    }
    if (!gl) return null;

    const floatExt =
      gl.getExtension('EXT_color_buffer_float') ||
      gl.getExtension('EXT_color_buffer_half_float');
    if (!floatExt) return null;

    let sceneProg, brightProg, blurProg, finalProg, effectProg;
    try {
      sceneProg = link(gl, SCENE_VS, SCENE_FS);
      brightProg = link(gl, SCENE_VS, BRIGHT_FS);
      blurProg = link(gl, SCENE_VS, BLUR_FS);
      finalProg = link(gl, SCENE_VS, FINAL_FS);
      effectProg = link(gl, SCENE_VS, EFFECT_FS);
    } catch (err) {
      console.warn(err);
      return null;
    }

    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW
    );
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);

    function uniforms(prog, names) {
      const u = {};
      for (const name of names) u[name] = gl.getUniformLocation(prog, name);
      return u;
    }

    const sceneU = uniforms(sceneProg, [
      'uRes',
      'uOutRes',
      'uView',
      'uGroundFrac',
      'uTerrain',
      'uSky[0]',
      'uGround[0]',
      'uHaze',
      'uHazeStrength',
      'uHazeAmt',
      'uSunColor',
      'uGlowColor',
      'uGlowAlpha',
      'uSun',
      'uGlowAmt',
      'uStars',
      'uWood',
      'uCloud',
      'uHill',
      'uDirt',
      'uWater',
      'uScenery',
      'uRock',
      'uLeaf',
      'uFolliage',
      'uSnow'
    ]);
    const brightU = uniforms(brightProg, ['uScene', 'uTexel', 'uThreshold']);
    const blurU = uniforms(blurProg, ['uTex', 'uDir']);
    const finalU = uniforms(finalProg, [
      'uScene',
      'uBloom',
      'uExposure',
      'uBloomStrength'
    ]);
    const effectU = uniforms(effectProg, ['uTex', 'uRes', 'uType', 'uParam', 'uSeed']);

    // Source layer textures (updated from the 2D canvases). A dirty entry is
    // true for a full upload, false when clean, or a rect for a partial upload.
    const layerTex = { cloud: null, hill: null, dirt: null, water: null, scenery: null, wood: null, leaf: null, folliage: null, rock: null, snow: null };
    const layerDirty = Object.fromEntries(Object.keys(layerTex).map((key) => [key, true]));

    // Ordered post-effect stack (controlled by the Camera tool)
    const camera = {
      bypass: false,
      effects: [
        { id: 'vignette', param: 0.22, enabled: true },
        { id: 'grain', param: 0.1, enabled: true }
      ]
    };

    let width = 0;
    let height = 0;
    let outWidth = 0;
    let outHeight = 0;
    let texWidth = 0;
    let texHeight = 0;
    let groundFrac = 0.86;
    let terrain = { horizonRoughness: 0.3, mistDepth: 0.3 };
    const viewXform = { x: 0, y: 0, zoom: 1 };

    // Render targets
    let targets = null;

    let skyData = null;

    function makeTexture(w, h, internalFormat, format, type) {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        internalFormat,
        w,
        h,
        0,
        format,
        type,
        null
      );
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return tex;
    }

    function makeTarget(w, h) {
      const tex = makeTexture(w, h, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT);
      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(
        gl.FRAMEBUFFER,
        gl.COLOR_ATTACHMENT0,
        gl.TEXTURE_2D,
        tex,
        0
      );
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return { tex, fbo };
    }

    function destroyTargets() {
      if (!targets) return;
      for (const t of [
        targets.scene,
        targets.bloomA,
        targets.bloomB,
        targets.postA,
        targets.postB
      ]) {
        gl.deleteTexture(t.tex);
        gl.deleteFramebuffer(t.fbo);
      }
      targets = null;
    }

    function destroyLayerTextures() {
      for (const key of Object.keys(layerTex)) {
        if (layerTex[key]) {
          gl.deleteTexture(layerTex[key]);
          layerTex[key] = null;
        }
        layerDirty[key] = true;
      }
    }

    function resize(outW, outH, worldW, worldH, groundYValue) {
      outWidth = Math.max(1, outW | 0);
      outHeight = Math.max(1, outH | 0);
      width = Math.max(1, worldW | 0);
      height = Math.max(1, worldH | 0);
      if (groundYValue != null) groundFrac = groundYValue / height;

      const outChanged = canvas.width !== outWidth || canvas.height !== outHeight;
      canvas.width = outWidth;
      canvas.height = outHeight;

      // Render targets match the visible viewport, not the full world bitmap.
      if (outChanged || !targets) {
        destroyTargets();
        const bw = Math.max(1, Math.floor(outWidth / 4));
        const bh = Math.max(1, Math.floor(outHeight / 4));
        targets = {
          bw,
          bh,
          scene: makeTarget(outWidth, outHeight),
          bloomA: makeTarget(bw, bh),
          bloomB: makeTarget(bw, bh),
          postA: makeTarget(outWidth, outHeight),
          postB: makeTarget(outWidth, outHeight)
        };
      }

      // Allocate the brush textures once per world size; uploads use texSubImage2D
      if (texWidth !== width || texHeight !== height) {
        destroyLayerTextures();
        texWidth = width;
        texHeight = height;
        for (const key of Object.keys(layerTex)) {
          layerTex[key] = makeTexture(width, height, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE);
          layerDirty[key] = true;
        }
      }
    }

    function setView(x, y, zoom) {
      viewXform.x = x;
      viewXform.y = y;
      viewXform.zoom = zoom;
    }

    function setSky(s, state) {
      if (!s) return;
      const st = state || { haze: 0.35, glow: 0.6, exposure: 1 };
      const glowParsed = parseColor(s.sun.glow);
      const haze = toLinear(s.hazeColor);
      skyData = {
        sky: s.sky.map((c) => toLinear(c).rgb),
        ground: s.ground.map((c) => toLinear(c).rgb),
        haze: haze.rgb,
        hazeStrength: s.hazeStrength,
        hazeAmt: st.haze != null ? st.haze : 0.35,
        sunColor: toLinear(s.sun.color).rgb,
        glowColor: toLinear(s.sun.glow).rgb,
        glowAlpha: glowParsed[3],
        sun: [s.sun.x, s.sun.y, s.sun.radius, s.sun.intensity],
        glowAmt: st.glow != null ? st.glow : 0.6,
        stars: s.stars,
        exposure: st.exposure != null ? st.exposure : 1.0
      };
    }

    function uploadLayer(name, source, dirty) {
      if (!source || !layerTex[name]) return;
      gl.bindTexture(gl.TEXTURE_2D, layerTex[name]);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      if (dirty === true) {
        gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0);
        gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
        gl.texSubImage2D(
          gl.TEXTURE_2D,
          0,
          0,
          0,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          source
        );
      } else {
        const maxW = Math.min(width, source.width || width);
        const maxH = Math.min(height, source.height || height);
        const x0 = Math.max(0, Math.floor(dirty.x0));
        const y0 = Math.max(0, Math.floor(dirty.y0));
        const x1 = Math.min(maxW, Math.ceil(dirty.x1));
        const y1 = Math.min(maxH, Math.ceil(dirty.y1));
        const w = x1 - x0;
        const h = y1 - y0;
        if (w > 0 && h > 0) {
          gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, x0);
          gl.pixelStorei(gl.UNPACK_SKIP_ROWS, y0);
          gl.texSubImage2D(
            gl.TEXTURE_2D,
            0,
            x0,
            y0,
            w,
            h,
            gl.RGBA,
            gl.UNSIGNED_BYTE,
            source
          );
          gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0);
          gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
        }
      }
      layerDirty[name] = false;
    }

    function drawQuad() {
      gl.bindVertexArray(vao);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.bindVertexArray(null);
    }

    function render(sources) {
      if (!targets) return;

      for (const key of Object.keys(layerTex)) {
        if (layerDirty[key] && sources[key]) uploadLayer(key, sources[key], layerDirty[key]);
      }

      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      gl.disable(gl.CULL_FACE);

      // --- 1. Scene pass into HDR float buffer ---
      gl.bindFramebuffer(gl.FRAMEBUFFER, targets.scene.fbo);
      gl.viewport(0, 0, outWidth, outHeight);
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);

      const sd = skyData || {
        sky: [[0.2, 0.35, 0.55], [0.4, 0.55, 0.7], [0.7, 0.8, 0.85], [0.9, 0.92, 0.9]],
        ground: [[0.05, 0.04, 0.03], [0.03, 0.025, 0.02], [0.01, 0.01, 0.01]],
        haze: [0.6, 0.7, 0.8],
        hazeStrength: 0.4,
        hazeAmt: 0.35,
        sunColor: [1, 0.95, 0.85],
        glowColor: [1, 0.9, 0.75],
        glowAlpha: 0.5,
        sun: [0.5, 0.2, 0.03, 0.85],
        glowAmt: 0.6,
        stars: 0,
        exposure: 1
      };

      gl.useProgram(sceneProg);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, layerTex.wood);
      gl.uniform1i(sceneU.uWood, 0);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, layerTex.leaf);
      gl.uniform1i(sceneU.uLeaf, 1);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, layerTex.folliage);
      gl.uniform1i(sceneU.uFolliage, 2);
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, layerTex.cloud);
      gl.uniform1i(sceneU.uCloud, 3);
      gl.activeTexture(gl.TEXTURE4);
      gl.bindTexture(gl.TEXTURE_2D, layerTex.hill);
      gl.uniform1i(sceneU.uHill, 4);
      gl.activeTexture(gl.TEXTURE5);
      gl.bindTexture(gl.TEXTURE_2D, layerTex.water);
      gl.uniform1i(sceneU.uWater, 5);
      gl.activeTexture(gl.TEXTURE6);
      gl.bindTexture(gl.TEXTURE_2D, layerTex.rock);
      gl.uniform1i(sceneU.uRock, 6);
      gl.activeTexture(gl.TEXTURE7);
      gl.bindTexture(gl.TEXTURE_2D, layerTex.snow);
      gl.uniform1i(sceneU.uSnow, 7);
      gl.activeTexture(gl.TEXTURE8);
      gl.bindTexture(gl.TEXTURE_2D, layerTex.dirt);
      gl.uniform1i(sceneU.uDirt, 8);
      gl.activeTexture(gl.TEXTURE9);
      gl.bindTexture(gl.TEXTURE_2D, layerTex.scenery);
      gl.uniform1i(sceneU.uScenery, 9);

      gl.uniform2f(sceneU.uRes, width, height);
      gl.uniform2f(sceneU.uOutRes, outWidth, outHeight);
      gl.uniform3f(sceneU.uView, viewXform.x, viewXform.y, viewXform.zoom);
      gl.uniform1f(sceneU.uGroundFrac, groundFrac);
      gl.uniform2f(sceneU.uTerrain, terrain.horizonRoughness, terrain.mistDepth);
      gl.uniform3fv(sceneU['uSky[0]'], new Float32Array(sd.sky.flat()));
      gl.uniform3fv(sceneU['uGround[0]'], new Float32Array(sd.ground.flat()));
      gl.uniform3fv(sceneU.uHaze, sd.haze);
      gl.uniform1f(sceneU.uHazeStrength, sd.hazeStrength);
      gl.uniform1f(sceneU.uHazeAmt, sd.hazeAmt);
      gl.uniform3fv(sceneU.uSunColor, sd.sunColor);
      gl.uniform3fv(sceneU.uGlowColor, sd.glowColor);
      gl.uniform1f(sceneU.uGlowAlpha, sd.glowAlpha);
      gl.uniform4fv(sceneU.uSun, sd.sun);
      gl.uniform1f(sceneU.uGlowAmt, sd.glowAmt);
      gl.uniform1f(sceneU.uStars, sd.stars);
      drawQuad();

      // --- 2. Bright pass + separable Gaussian bloom at 1/4 res ---
      const bw = targets.bw;
      const bh = targets.bh;

      gl.bindFramebuffer(gl.FRAMEBUFFER, targets.bloomA.fbo);
      gl.viewport(0, 0, bw, bh);
      gl.useProgram(brightProg);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, targets.scene.tex);
      gl.uniform1i(brightU.uScene, 0);
      gl.uniform2f(brightU.uTexel, 1 / outWidth, 1 / outHeight);
      gl.uniform1f(brightU.uThreshold, 1.05);
      drawQuad();

      gl.useProgram(blurProg);
      gl.uniform1i(blurU.uTex, 0);
      const blurPass = (src, dst, dx, dy, spread) => {
        gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fbo);
        gl.viewport(0, 0, bw, bh);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, src.tex);
        gl.uniform2f(blurU.uDir, (dx * spread) / bw, (dy * spread) / bh);
        drawQuad();
      };

      // Two blur iterations for a wide, smooth bloom
      blurPass(targets.bloomA, targets.bloomB, 1, 0, 1.0);
      blurPass(targets.bloomB, targets.bloomA, 0, 1, 1.0);
      blurPass(targets.bloomA, targets.bloomB, 1, 0, 2.2);
      blurPass(targets.bloomB, targets.bloomA, 0, 1, 2.2);

      // --- 3. Base display pass: bloom + exposure + ACES + sRGB gamma ---
      const renderBase = (targetFbo) => {
        gl.bindFramebuffer(gl.FRAMEBUFFER, targetFbo);
        gl.viewport(0, 0, outWidth, outHeight);
        gl.useProgram(finalProg);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, targets.scene.tex);
        gl.uniform1i(finalU.uScene, 0);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, targets.bloomA.tex);
        gl.uniform1i(finalU.uBloom, 1);
        gl.uniform1f(finalU.uExposure, sd.exposure);
        gl.uniform1f(finalU.uBloomStrength, 0.4);
        drawQuad();
      };

      // --- 4. Ordered post-effect chain ---
      const renderEffect = (srcTex, targetFbo, effect) => {
        gl.bindFramebuffer(gl.FRAMEBUFFER, targetFbo);
        gl.viewport(0, 0, outWidth, outHeight);
        gl.useProgram(effectProg);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, srcTex);
        gl.uniform1i(effectU.uTex, 0);
        gl.uniform2f(effectU.uRes, outWidth, outHeight);
        gl.uniform1i(effectU.uType, EFFECT_TYPES[effect.id]);
        gl.uniform1f(effectU.uParam, effect.param);
        gl.uniform1f(effectU.uSeed, (performance.now() * 0.001) % 1000);
        drawQuad();
      };

      const activeEffects = camera.bypass
        ? []
        : camera.effects.filter(
            (e) => e.enabled && EFFECT_TYPES[e.id] != null
          );

      if (activeEffects.length === 0) {
        renderBase(null);
      } else {
        renderBase(targets.postA.fbo);
        let src = targets.postA;
        for (let i = 0; i < activeEffects.length; i++) {
          const last = i === activeEffects.length - 1;
          if (last) {
            renderEffect(src.tex, null, activeEffects[i]);
          } else {
            const dst = src === targets.postA ? targets.postB : targets.postA;
            renderEffect(src.tex, dst.fbo, activeEffects[i]);
            src = dst;
          }
        }
      }

      gl.flush();
    }

    function markDirty(name, rect) {
      if (!(name in layerDirty)) return;
      if (!rect || rect.full) {
        layerDirty[name] = true;
        return;
      }
      const x0 = Math.max(0, Math.floor(rect.x));
      const y0 = Math.max(0, Math.floor(rect.y));
      const x1 = Math.min(width, Math.ceil(rect.x + rect.w));
      const y1 = Math.min(height, Math.ceil(rect.y + rect.h));
      if (x1 <= x0 || y1 <= y0) return;
      const cur = layerDirty[name];
      if (cur === true) return;
      if (!cur) {
        layerDirty[name] = { x0, y0, x1, y1 };
      } else {
        cur.x0 = Math.min(cur.x0, x0);
        cur.y0 = Math.min(cur.y0, y0);
        cur.x1 = Math.max(cur.x1, x1);
        cur.y1 = Math.max(cur.y1, y1);
      }
    }

    function setCamera(config) {
      if (!config) return;
      if (config.bypass != null) camera.bypass = Boolean(config.bypass);
      if (Array.isArray(config.effects)) {
        camera.effects = config.effects.map((e) => ({
          id: e.id,
          param: e.param == null ? 0.5 : e.param,
          enabled: e.enabled !== false
        }));
      }
    }

    return {
      resize,
      setView,
      setGroundY(value) { groundFrac = value / height; },
      setTerrain(value) { terrain = { ...terrain, ...value }; },
      setSky,
      setCamera,
      render,
      markDirty,
      get width() {
        return width;
      },
      get height() {
        return height;
      },
      get outWidth() {
        return outWidth;
      },
      get outHeight() {
        return outHeight;
      }
    };
  }

  window.NatureHDR = { create };
})();
