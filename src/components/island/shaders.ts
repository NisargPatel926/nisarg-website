/** GLSL for the island. Everything is shaded along short hand-picked ramps, blended in steps too fine to see. */

const DITHER = /* glsl */ `
float bayer(vec2 p) {
  ivec2 i = ivec2(p) & 3;
  int b[16] = int[16](0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5);
  return (float(b[i.y * 4 + i.x]) + 0.5) / 16.0;
}
float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
// a place along a ramp of six: the two nearest colours blended, in eighths, with just enough dither to hide the seams
float noise(vec2 p) {
  vec2 c = floor(p), f = p - c; f *= f * (3.0 - 2.0 * f);
  return mix(mix(hash(c), hash(c + vec2(1, 0)), f.x), mix(hash(c + vec2(0, 1)), hash(c + vec2(1, 1)), f.x), f.y);
}
float fine(float i) { return clamp(floor(i * 8.0 + bayer(gl_FragCoord.xy)) / 8.0, 0.0, 5.0); }
`;
const RAMP = /* glsl */ `
uniform sampler2D uRamps;
vec3 ramp(float row, float i) {
  i = fine(i);
  int k = int(i), r = int(row + 0.5);
  return mix(texelFetch(uRamps, ivec2(k, r), 0).rgb, texelFetch(uRamps, ivec2(min(k + 1, 5), r), 0).rgb, i - float(k));
}
`;

const LIGHT = /* glsl */ `
uniform sampler2D uShadow;
uniform vec3 uSun;
uniform float uContrast;
float shadowAt(vec4 c, float bias) {
  vec3 p = c.xyz / c.w * 0.5 + 0.5;
  if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0) return 1.0;
  vec2 t = 1.0 / vec2(textureSize(uShadow, 0));
  float s = 0.0;
  for (int i = 0; i < 9; i++) s += step(p.z - bias, texture(uShadow, p.xy + (vec2(i % 3, i / 3) - 1.0) * 1.1 * t).r);
  return s / 9.0;
}
`;

/** Ground, rock, props and every tree. Set SHADOW to draw it into the sun's depth map instead. */
export const solidVert = /* glsl */ `
#ifdef INSTANCED
in vec3 iPos;
in vec4 iVar;   // turn, size, ramp (255 keeps the mesh's own), season
in float iRnd;
#endif
in vec4 dat;    // ramp, shade, season, sway
uniform float uScale, uTime, uGust;
uniform vec3 uPointer;
uniform vec4 uLift;
uniform vec3 uEye;
uniform float uClear;
uniform mat4 uShadowMat;
flat out float vRamp;
flat out float vRegion;
out float vShade;
out vec3 vN;
out vec4 vS;
out float vGlow;
void main() {
  vec3 p = position * uScale;
  vec3 n = normal;
  float region = dat.z, rnd = 0.0, root = 0.0;
  vRamp = dat.x;
  float bend = dat.w / 255.0;
#ifdef INSTANCED
  float c = cos(iVar.x), s = sin(iVar.x);
  // trees between the camera and what it came to see step out of the way
#ifdef SHADOW
  p *= iVar.y;
#else
  p *= iVar.y * smoothstep(uClear - 1.5, uClear + 0.5, distance(iPos.xz, uEye.xz) + 0.01);
#endif
  p = vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c);
  n = vec3(n.x * c + n.z * s, n.y, -n.x * s + n.z * c);
  region = iVar.w; rnd = iRnd;
  if (iVar.z < 254.0 && dat.x != 7.0) vRamp = iVar.z;
  root = p.y;
  float lift = region < 3.5 ? uLift[int(region)] : 0.0;
  p.y *= 1.0 + 0.10 * lift * (0.7 + 0.6 * rnd);
  p += iPos;
  if (region > 4.5) p.y += sin(uTime * 0.5 + rnd * 20.0) * 0.55;   // loose rocks bob on their own
  // a slow breeze, plus whatever the cursor stirs up as it passes
  float near = exp(-dot(iPos.xz - uPointer.xz, iPos.xz - uPointer.xz) / 22.0) * uGust;
  float w = sin(uTime * 1.25 + iPos.x * 0.35 + iPos.z * 0.2 + rnd * 2.0) + 0.5 * sin(uTime * 2.7 + rnd * 9.0);
  p.xz += vec2(1.0, 0.4) * (w * (0.018 + near * 0.12) + near * 0.05) * max(root, 0.0) * 0.55;
  p.y += sin(uTime * 3.0 + position.x * uScale * 5.0 + rnd * 6.0) * 0.03 * bend * (1.0 + near * 5.0);
#else
  if (region > 3.5) region = 4.0;
  if (dat.x == 18.0 && bend > 0.9) p.x += sin(uTime * 11.0 + p.y * 7.0) * 0.07 * max(0.0, normal.y);
#endif
  vGlow = dat.x == 18.0 ? 1.0 : 0.0;
  vRegion = region;
  vShade = (dat.y - 128.0) / 255.0;
  vN = n;
  vec4 w4 = modelMatrix * vec4(p, 1.0);
  vS = uShadowMat * w4;
#ifndef INSTANCED
  // the ground is one thin sheet: from underneath, it's the island's dark rock
  if (normal.y > 0.3 && dot(normalize(normal), normalize(uEye - w4.xyz)) < -0.12) { vRamp = 5.0; vShade = -0.42; vN = vec3(0.0, -1.0, 0.0); }
#endif
#ifdef SHADOW
  gl_Position = vS;
#else
  gl_Position = projectionMatrix * viewMatrix * w4;
#endif
}`;

export const shadowFrag = /* glsl */ `out vec4 o; void main() { o = vec4(1.0); }`;

export const solidFrag = /* glsl */ `
precision highp float;
${DITHER}
${RAMP}
${LIGHT}
uniform vec3 uTint;
uniform vec4 uLift;
uniform float uDim, uLamps, uTime;
flat in float vRamp;
flat in float vRegion;
in float vShade;
in vec3 vN;
in vec4 vS;
in float vGlow;
out vec4 o;
void main() {
  vec3 n = normalize(vN);
  float d = dot(n, uSun) * 0.5 + 0.5;
  float sun = smoothstep(0.38, 0.92, d) * shadowAt(vS, 0.004);
  float lift = vRegion < 3.5 ? uLift[int(vRegion)] : 0.0;
  float l = 0.23 + 0.13 * n.y + (0.52 * sun) * uContrast + vShade * 0.85 + lift * 0.07;
  if (vGlow > 0.5) l = 0.45 + 0.5 * uLamps + vShade * 0.4 + 0.06 * sin(uTime * 7.0);
  vec3 c = ramp(vRamp, l * 6.0 - 1.0);
  if (vGlow < 0.5) c *= uTint;
  // the seasons you aren't pointing at step back a little
  float quiet = uDim * (1.0 - lift);
  c = mix(c, vec3(dot(c, vec3(0.3, 0.55, 0.15))) * vec3(0.80, 0.78, 0.92), quiet * 0.42);
  o = vec4(c, 1.0);
}`;

/** The pictures on the gallery wall: their own colours, a little under the weather of the hour. */
export const pictureVert = /* glsl */ `
in vec2 spot;
in float slot;
uniform float uTime;
out vec2 vUv; out float vHot;
uniform float uSlot;
void main() {
  vUv = spot; vHot = abs(slot - uSlot) < 0.5 ? 1.0 : 0.0;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
export const pictureFrag = /* glsl */ `
precision highp float;
uniform sampler2D uPictures;
uniform vec3 uTint;
uniform vec4 uLift;
uniform float uDim, uLamps;
in vec2 vUv; in float vHot;
out vec4 o;
void main() {
  vec3 c = texture(uPictures, vUv).rgb * mix(uTint, vec3(1.0), 0.3 + 0.5 * uLamps) * (1.0 + 0.14 * vHot);
  c = mix(c, vec3(dot(c, vec3(0.3, 0.55, 0.15))) * vec3(0.80, 0.78, 0.92), uDim * (1.0 - uLift.z) * 0.42);
  o = vec4(c, 1.0);
}`;

export const waterVert = /* glsl */ `
in vec4 att;    // on the flat: depth, flow x, flow z, 0.  On a fall: edge, across, drop, 1
uniform float uScale;
uniform mat4 uShadowMat;
out vec4 vA; out vec3 vP; out vec4 vS;
void main() {
  vec3 p = position * uScale;
  vA = att; vP = p;
  vec4 w = modelMatrix * vec4(p, 1.0);
  vS = uShadowMat * w;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

export const waterFrag = /* glsl */ `
precision highp float;
${DITHER}
${RAMP}
${LIGHT}
uniform vec3 uTint;
uniform float uTime, uWater;
uniform vec3 uEye;
in vec4 vA; in vec3 vP; in vec4 vS;
out vec4 o;
void main() {
  float i, solid = 1.0;
  if (vA.w > 0.5) {
    // a fall: columns of water at their own speed, thinning into mist lower down
    float col = floor(vA.y * 4.5), h = hash(vec2(col, 3.0));
    float v = pow(vA.z, 0.8) * 0.62 - uTime * (1.5 + h * 0.8);
    float s = mix(hash(vec2(col, floor(v))), hash(vec2(col, floor(v) + 1.0)), smoothstep(0.0, 1.0, fract(v))) * 0.55 + noise(vec2(vA.y * 6.0, v * 0.7)) * 0.45;
    if (vA.x > 0.90 + 0.1 * hash(vec2(floor(v * 2.0), 1.0))) discard;
    solid = 1.0 - smoothstep(11.0, 32.0, vA.z);
    i = 2.7 + s * 2.6 + (vA.z < 0.7 ? 1.0 : 0.0);
  } else {
    float depth = vA.x, sh = shadowAt(vS, 0.004);
    i = 3.0 - depth * 2.1 - (1.0 - sh) * 0.9;
    vec2 f = vA.yz; float flow = length(f);
    if (flow > 0.35) {
      f /= flow;
      vec2 q = vec2(dot(vP.xz, f) * 0.75 - uTime * 1.7, dot(vP.xz, vec2(-f.y, f.x)) * 3.2);
      float h = hash(floor(vec2(q.x * 0.5, q.y)));
      if (h > 0.80 && fract(q.x * 0.5) < 0.22 + (h - 0.80) * 2.2) i = 4.0 + step(0.93, h);
    } else {
      // glints that swell and fade on the still water
      vec2 q = vP.xz * vec2(1.3, 2.4), c = floor(q);
      float h = hash(c), t = fract(h * 7.0 + uTime * 0.16);
      float glint = smoothstep(1.0, 0.7, length((q - c - 0.5) * vec2(2.2, 3.4 + 3.0 * fract(h * 31.0)))) * sin(3.14159 * min(1.0, t * 2.5));
      if (h > 0.70) i = mix(i, 4.0 + step(0.86, h), glint);
    }
    // a bright line where it meets the bank, breathing slightly
    if (depth < 0.055 + 0.03 * sin(uTime * 1.4 + vP.x * 1.7 + vP.z * 1.3)) i = 4.6;
  }
  if (vA.w < 0.5 && uEye.y < vP.y) { o = vec4(vec3(0.23, 0.18, 0.25) * uTint, 1.0); return; } // the river bed, from below
  o = vec4(ramp(uWater, i) * mix(uTint, vec3(1.0), 0.12), solid);
}`;

/** Clouds, smoke and mist: round puffs that always face the camera and shade like balls. */
/** Chimney smoke, and the mist where the falls let go. */
export const puffVert = /* glsl */ `
in vec4 iPuff;  // x, y, z, radius
in vec2 iInfo;  // seed, kind (1 smoke, 2 mist)
uniform float uTime;
uniform vec3 uSmoke;
out vec2 vQ; out float vSeed; out float vKind; out float vLife;
void main() {
  vec3 c = iPuff.xyz; float r = iPuff.w; vLife = 0.0;
  if (iInfo.y < 1.5) { float t = fract(uTime * 0.11 + iInfo.x); vLife = t; c = uSmoke + vec3(0.5 * sin(t * 5.0 + iInfo.x * 6.0) + t * 1.6, t * 5.2, 0.0); r = 0.4 + t * 1.2; }
  else { r *= 1.25 + 0.25 * sin(uTime * 1.3 + iInfo.x * 30.0); }
  vQ = position.xy; vSeed = iInfo.x; vKind = iInfo.y;
  vec4 v = viewMatrix * vec4(c, 1.0);
  v.xy += position.xy * r;
  gl_Position = projectionMatrix * v;
}`;

export const puffFrag = /* glsl */ `
precision highp float;
${DITHER}
uniform vec3 uCloud[6];
uniform float uTime;
in vec2 vQ; in float vSeed; in float vKind; in float vLife;
out vec4 o;
void main() {
  float r = length(vQ);
  // ragged and see-through, thinnest at the edge
  float n = noise(vQ * 2.2 + vSeed * 57.0 + vec2(0.0, -uTime * 0.3)) * 0.65 + noise(vQ * 5.0 + vSeed * 91.0) * 0.35;
  float a = smoothstep(0.0, 0.75, 1.0 - r - 0.45 * n) * (vKind < 1.5 ? 0.8 * (1.0 - vLife) : 0.55);
  float i = clamp((vKind < 1.5 ? 1.8 : 3.4) + vQ.y * 0.9 + n * 0.8, 0.0, 5.0);
  int k = int(i);
  o = vec4(mix(uCloud[k], uCloud[min(k + 1, 5)], i - float(k)), a);
}`;

export const cloudVert = /* glsl */ `
uniform mat4 uUnproject;
uniform vec3 uEye;
out vec3 vDir;
void main() {
  gl_Position = vec4(position.xy, 0.0, 1.0);
  vec4 p = uUnproject * vec4(position.xy, 1.0, 1.0);
  vDir = p.xyz / p.w - uEye;
}`;

/** The clouds: real volumes from blender/clouds.py, looked through a little at a time from front to back. */
export const cloudFrag = /* glsl */ `
precision highp float;
precision highp sampler3D;
${DITHER}
uniform sampler3D uShape, uLight, uBillow;
uniform vec3 uBox;  // half width, bottom, top
uniform vec3 uCloud[6];
uniform vec3 uEye, uAt, uSun, uHaze;
uniform float uTime, uDist;
in vec3 vDir;
out vec4 o;

/** Where a ray is inside a flat slab of the sky, no further out than the clouds go. */
vec2 slab(vec3 d, float lo, float hi, float reach) {
  float y = abs(d.y) < 1e-4 ? 1e-4 : d.y;
  float a = (lo - uEye.y) / y, b = (hi - uEye.y) / y;
  vec2 s = vec2(min(a, b), max(a, b));
  float q = dot(d.xz, d.xz) + 1e-6, h = dot(uEye.xz, d.xz), c = dot(uEye.xz, uEye.xz) - reach * reach, k = h * h - q * c;
  if (k < 0.0) return vec2(1.0, 0.0);
  k = sqrt(k);
  return vec2(max(max(s.x, (-h - k) / q), 0.0), min(s.y, (-h + k) / q));
}

void march(vec3 d, vec2 s, int steps, bool high, float jitter, inout vec3 sum, inout float left) {
  if (s.y <= s.x) return;
  vec3 axis = (uAt - uEye) / uDist;
  // the whole sky drifts, there and back over many minutes
  float turn = 0.5 * sin(uTime * 0.005) + (high ? 2.1 : 0.0), ct = cos(turn), st = sin(turn);
  vec3 sun = vec3(uSun.x * ct - uSun.z * st, uSun.y, uSun.x * st + uSun.z * ct);
  float tall = uBox.z - uBox.y, t = s.x, ds = 1.5;
  t += jitter * 1.1;
  for (int n = 0; n < steps; n++) {
    if (t > s.y || left < 0.02) break;
    vec3 p = uEye + d * t;
    vec3 q = vec3(p.x * ct - p.z * st, p.y, p.x * st + p.z * ct);
    if (high) q = vec3(q.x, uBox.y + 4.0 + (q.y + 12.0) * 0.85, q.z);
    vec3 w = vec3(q.x / uBox.x * 0.5 + 0.5, (q.y - uBox.y) / tall, q.z / uBox.x * 0.5 + 0.5);
    float in3 = (texture(uShape, w.xzy).r * 255.0 - 128.0) / 20.0;
    float r = length(p.xz);
    // high up there are only a few, well away from the island
    if (high) in3 -= 1.5 + 5.0 * (1.0 - smoothstep(105.0, 135.0, r)) + 4.0 * noise(q.xz * 0.018 + 7.0);
    float near = 1.0 + t * 0.004;
    if (in3 > -3.4) {
      // billows on billows, carved into the edges
      vec3 e = q * 0.052 + vec3(0.0, -uTime * 0.004, 0.0);
      float b = texture(uBillow, e).r * 0.62 + texture(uBillow, e * 2.7 + 0.37).r * 0.38;
      float x = in3 + (b - 0.55) * 6.4;
      // clouds between you and the island thin out, so there is always a clear view of it
      vec3 g = p - uEye;
      float along = dot(g, axis), off = length(g - axis * along);
      float clear = (1.0 - smoothstep(uDist - 44.0, uDist - 26.0, along)) * (1.0 - smoothstep(2.0, 26.0, off - 34.0 * clamp(along / uDist, 0.0, 1.0)));
      x -= 9.0 * clear + 9.0 * (1.0 - smoothstep(8.0, 40.0, t));
      if (x > 0.0) {
        // crisp billows on top, ragged vapour underneath
        float up = clamp(w.y * 1.6, 0.0, 1.0);
        float thick = smoothstep(0.0, mix(4.0, 1.1, up), x) * mix(0.5, 1.1, up);
        float a = 1.0 - exp(-thick * ds);
        float l = texture(uLight, w.xzy).r;
        // creases sit in their own shade, thin edges glow where the sun comes through
        // and each billow is brighter on the side that faces the sun
        float relief = b - texture(uBillow, e + sun * 0.075).r * 0.62 - texture(uBillow, (e + sun * 0.03) * 2.7 + 0.37).r * 0.38;
        l = l * mix(0.66, 1.1, smoothstep(0.3, 0.8, b)) + relief * 0.62 + 0.10 * (1.0 - smoothstep(0.0, 1.6, x)) * max(0.0, dot(d, uSun));
        float i = clamp(l * 6.3 - 0.75, 0.0, 5.0);
        int k = int(i);
        vec3 c = mix(uCloud[k], uCloud[min(k + 1, 5)], i - float(k));
        c = mix(c, uHaze, smoothstep(uDist * 0.95, uDist * 0.95 + 210.0, t) * 0.6);
        sum += c * a * left;
        left *= 1.0 - a;
      }
      ds = 0.8 * near;
    } else ds = clamp(-in3 * 0.75, 1.5, 5.0) * near;
    t += ds;
  }
}

void main() {
  vec3 d = normalize(vDir), sum = vec3(0.0);
  float left = 1.0, jitter = (float((int(gl_FragCoord.x) & 1) * 2 ^ (int(gl_FragCoord.y) & 1) * 3) + 0.5) / 4.0;
  vec2 low = slab(d, uBox.y, uBox.z, 192.0), high = slab(d, -8.0, 30.0, 190.0);
  if (uEye.y > -16.0) { march(d, high, 30, true, jitter, sum, left); march(d, low, 84, false, jitter, sum, left); }
  else { march(d, low, 84, false, jitter, sum, left); march(d, high, 30, true, jitter, sum, left); }
  o = vec4(sum, 1.0 - left);
}`;

export const skyVert = /* glsl */ `
uniform mat4 uUnproject;
uniform vec3 uEye;
out vec3 vDir;
void main() {
  gl_Position = vec4(position.xy, 0.9999, 1.0);
  vec4 p = uUnproject * vec4(position.xy, 1.0, 1.0);
  vDir = p.xyz / p.w - uEye;
}`;
export const screenVert = /* glsl */ `void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }`;

/** The sky is a place, not a backdrop: every pixel is coloured by the direction it looks in. */
export const skyFrag = /* glsl */ `
precision highp float;
${DITHER}
uniform vec3 uSky[7];
uniform float uTime, uStars, uSink, uPitch;
uniform sampler2D uClouds;
uniform vec2 uSize;
in vec3 vDir;
out vec4 o;
void main() {
  vec3 d = normalize(vDir);
  float e = asin(clamp(d.y, -1.0, 1.0)), a = atan(d.x, -d.z), flatness = cos(e);
  // warmer and brighter to one side, where the sun is coming up through the haze
  vec2 g = vec2(mod(a + 0.54 + 3.14159, 6.28318) - 3.14159, e + 0.45);
  g *= vec2(1.36 * flatness, 4.4);
  float glow = exp(-dot(g, g) * 3.0);
  // blue overhead, falling to a warm haze: the band follows your gaze, and looking down brings up more of the warm end
  float y = ((uPitch - e) / 0.5236 + 0.5) * 1.25 + (uPitch < -0.5 ? 0.45 : 0.24) * (-0.5 - uPitch) + uSink + glow * 0.42;
  vec2 q = vec2(a * 6.0 + uTime * 0.012, e * 49.6);
  y += 0.055 * flatness * sin(q.x * 2.0 + 3.0 * sin(q.y * 0.35)) * sin(q.y + 2.0 * sin(q.x));
  float i = clamp(floor(clamp(y, 0.0, 0.999) * 96.0 + bayer(gl_FragCoord.xy)) / 16.0, 0.0, 6.0);
  int k = int(i);
  vec3 c = mix(uSky[k], uSky[min(k + 1, 6)], i - float(k));
  if (uStars > 0.5 && y < 0.8) {
    // stars sit on the faces of a big cube, so they hold still while you look around
    vec3 m = abs(d);
    vec3 s = m.x > m.y && m.x > m.z ? vec3(d.yz / m.x, sign(d.x)) : m.y > m.z ? vec3(d.xz / m.y, 2.0 * sign(d.y)) : vec3(d.xy / m.z, 3.0 * sign(d.z));
    vec2 cell = floor(s.xy * 46.0);
    float h = hash(cell + s.z * 91.0);
    vec2 off = fract(s.xy * 46.0) - 0.25 - 0.5 * vec2(fract(h * 77.0), fract(h * 531.0));
    float size = 0.028 + 0.05 * fract(h * 1931.0);
    if (h > 0.86) c = mix(c, vec3(0.93, 0.95, 1.0), smoothstep(size, size * 0.45, length(off)) * (1.0 - y) * (0.5 + 0.5 * step(0.3, fract(h * 900.0 + uTime * 0.2))));
  }
  // the clouds are drawn small: four soft samples smooth them back up
  vec2 at = gl_FragCoord.xy / uSize, px = 0.5 / vec2(textureSize(uClouds, 0));
  vec4 k4 = (texture(uClouds, at + px * vec2(-1, -1)) + texture(uClouds, at + px * vec2(1, -1)) + texture(uClouds, at + px * vec2(-1, 1)) + texture(uClouds, at + px * vec2(1, 1))) * 0.25;
  c = c * (1.0 - k4.a) + k4.rgb;
  o = vec4(c, 0.0);
}`;

/** Petals, leaves, snow and fireflies. */
export const moteVert = /* glsl */ `
in vec3 iPos; in vec4 iInfo; // season, seed, radius, height
uniform float uTime, uPix, uGust;
uniform vec3 uPointer;
flat out float vSeason; flat out float vSeed; out float vFade;
void main() {
  float t = fract(iInfo.y + uTime * (iInfo.x > 2.5 ? 0.075 : 0.05) * (0.7 + iInfo.y * 0.6));
  float h = iInfo.w * (1.0 - t);
  vec3 p = iPos;
  p.y += h;
  p.x += sin(t * 14.0 + iInfo.y * 40.0) * 0.7 + t * 2.2;
  p.z += cos(t * 11.0 + iInfo.y * 23.0) * 0.6;
  if (iInfo.x > 0.5 && iInfo.x < 1.5) { p = iPos + vec3(sin(uTime * 0.5 + iInfo.y * 50.0), 1.4 + sin(uTime * 0.7 + iInfo.y * 90.0), cos(uTime * 0.4 + iInfo.y * 70.0)); }
  vec2 d = p.xz - uPointer.xz; p.xz += normalize(d + 0.001) * exp(-dot(d, d) / 14.0) * uGust * 1.6;
  vSeason = iInfo.x; vSeed = iInfo.y; vFade = t;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  gl_PointSize = uPix;
}`;

export const moteFrag = /* glsl */ `
precision highp float;
uniform float uLamps, uTime; uniform vec3 uTint;
flat in float vSeason; flat in float vSeed; in float vFade;
out vec4 o;
void main() {
  vec3 c = vSeason < 0.5 ? mix(vec3(0.98, 0.72, 0.80), vec3(1.0, 0.92, 0.94), vSeed)
    : vSeason < 1.5 ? vec3(1.0, 0.93, 0.45)
    : vSeason < 2.5 ? mix(vec3(0.94, 0.45, 0.18), vec3(0.99, 0.78, 0.30), vSeed) : vec3(1.0);
  if (vSeason > 0.5 && vSeason < 1.5) { if (uLamps < 0.6 || sin(uTime * 2.0 + vSeed * 60.0) < 0.1) discard; }
  else c *= uTint;
  o = vec4(c, 0.5);
}`;

/** Birds: a wing pair that flaps between three poses. */
export const birdVert = /* glsl */ `
in vec3 iPos; in float iRnd; uniform float uTime;
void main() {
  float flap = floor(sin(uTime * 7.0 + iRnd * 30.0) * 1.49) * 0.45;
  vec3 p = position; p.y += abs(p.x) * flap;
  // flocks circle the island, nose along the circle
  float a = uTime * 0.045;
  vec3 c = vec3(iPos.x * cos(a) - iPos.z * sin(a), iPos.y + sin(uTime * 0.6 + iRnd * 9.0) * 0.7, iPos.x * sin(a) + iPos.z * cos(a));
  vec2 out2 = normalize(c.xz);
  p *= 0.8 + iRnd * 0.35;
  c += vec3(out2.x * p.x - out2.y * p.z, p.y, out2.y * p.x + out2.x * p.z);
  gl_Position = projectionMatrix * viewMatrix * vec4(c, 1.0);
}`;
export const birdFrag = /* glsl */ `precision highp float; uniform vec3 uInk; out vec4 o; void main() { o = vec4(uInk, 0.25); }`;

/** Last step: a dark outline along every silhouette on the island. */
export const postFrag = /* glsl */ `
precision highp float;
uniform sampler2D uColor, uDepth;
uniform float uNear, uFar, uEdge, uInkDepth;
out vec4 o;
float z(ivec2 p) { float d = texelFetch(uDepth, clamp(p, ivec2(0), textureSize(uDepth, 0) - 1), 0).r * 2.0 - 1.0; return 2.0 * uNear * uFar / (uFar + uNear - d * (uFar - uNear)); }
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec4 c = texelFetch(uColor, p, 0);
  if (c.a > 0.9) {
    float d = z(p);
    float far = max(max(z(p + ivec2(1, 0)), z(p - ivec2(1, 0))), max(z(p + ivec2(0, 1)), z(p - ivec2(0, 1))));
    if (far - d > uEdge) c.rgb *= mix(vec3(1.0), vec3(0.46, 0.42, 0.52), uInkDepth);
  }
  o = vec4(c.rgb, 1.0);
}`;
