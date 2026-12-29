/** GLSL for the island. Everything is lit in steps and dithered on a 4x4 grid, at the size of the big pixels. */

const DITHER = /* glsl */ `
float bayer(vec2 p) {
  ivec2 i = ivec2(p) & 3;
  int b[16] = int[16](0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5);
  return (float(b[i.y * 4 + i.x]) + 0.5) / 16.0;
}
float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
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
  for (int i = 0; i < 4; i++) {
    vec2 o = (vec2(i & 1, i >> 1) - 0.5) * 1.4;
    s += step(p.z - bias, texture(uShadow, p.xy + o * t).r);
  }
  return s * 0.25;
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
${LIGHT}
uniform sampler2D uRamps;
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
  float i = clamp(l, 0.0, 0.999) * 6.0 - 0.5;
  float k = clamp(floor(i + smoothstep(0.15, 0.85, bayer(gl_FragCoord.xy))), 0.0, 5.0);
  vec3 c = texelFetch(uRamps, ivec2(int(k), int(vRamp + 0.5)), 0).rgb;
  if (vGlow < 0.5) c *= uTint;
  // the seasons you aren't pointing at step back a little
  float quiet = uDim * (1.0 - lift);
  c = mix(c, vec3(dot(c, vec3(0.3, 0.55, 0.15))) * vec3(0.80, 0.78, 0.92), quiet * 0.42);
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
${LIGHT}
uniform sampler2D uRamps;
uniform vec3 uTint;
uniform float uTime, uWater;
in vec4 vA; in vec3 vP; in vec4 vS;
out vec4 o;
void main() {
  float b = bayer(gl_FragCoord.xy), i;
  if (vA.w > 0.5) {
    // a fall: columns of water at their own speed, thinning into mist lower down
    float col = floor(vA.y * 4.5), h = hash(vec2(col, 3.0));
    float v = pow(vA.z, 0.8) * 0.62 - uTime * (1.5 + h * 0.8);
    float s = hash(vec2(col, floor(v))) * 0.65 + hash(vec2(floor(vA.y * 2.0), floor(v * 0.6))) * 0.35;
    if (vA.x > 0.90 + 0.1 * hash(vec2(floor(v * 2.0), 1.0))) discard;
    if (smoothstep(13.0, 33.0, vA.z) > b * 0.96 + 0.02) discard;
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
      vec2 c = floor(vP.xz * vec2(1.3, 2.4));
      float h = hash(c), t = fract(h * 7.0 + uTime * 0.22);
      if (h > 0.70 && t < 0.25) i = 3.8 + step(0.86, h);
    }
    // a bright line where it meets the bank, breathing slightly
    if (depth < 0.055 + 0.03 * sin(uTime * 1.4 + vP.x * 1.7 + vP.z * 1.3)) i = 4.6;
  }
  float k = clamp(floor(i + b), 0.0, 5.0);
  o = vec4(texelFetch(uRamps, ivec2(int(k), int(uWater)), 0).rgb * mix(uTint, vec3(1.0), 0.12), vA.w > 0.5 ? 0.5 : 0.75);
}`;

/** Clouds, smoke and mist: round puffs that always face the camera and shade like balls. */
export const puffVert = /* glsl */ `
in vec4 iPuff;  // x, y, z, radius
in vec3 iInfo;  // drift speed, seed, kind (0 cloud, 1 smoke, 2 mist)
in float iUp;   // how high in its cloud
uniform float uTime, uSpan, uTurn;
uniform vec3 uSmoke;
out vec2 vQ; out float vSeed; out float vKind; out float vLife; out float vFar; out float vUp;
void main() {
  vUp = iUp;
  vec3 c = iPuff.xyz; float r = iPuff.w; vLife = 0.0;
  if (iInfo.z < 0.5) {
    c.x = mod(c.x + uTime * iInfo.x + uSpan, uSpan * 2.0) - uSpan;
    // turning the island turns the island, not the sky
    c.xz = vec2(c.x * cos(uTurn) + c.z * sin(uTurn), -c.x * sin(uTurn) + c.z * cos(uTurn));
  }
  else if (iInfo.z < 1.5) { float t = fract(uTime * 0.11 + iInfo.y); vLife = t; c = uSmoke + vec3(0.5 * sin(t * 5.0 + iInfo.y * 6.0) + t * 1.6, t * 5.2, 0.0); r = 0.28 + t * 0.85; }
  else { r *= 0.85 + 0.25 * sin(uTime * 1.3 + iInfo.y * 30.0); }
  vQ = position.xy; vSeed = iInfo.y; vKind = iInfo.z;
  vec4 v = viewMatrix * vec4(c, 1.0);
  v.xy += position.xy * r;
  vFar = -v.z;
  gl_Position = projectionMatrix * v;
}`;

export const puffFrag = /* glsl */ `
precision highp float;
${DITHER}
uniform vec3 uCloud[6];
uniform vec3 uSunView;
uniform vec3 uHaze;
uniform float uFarA, uFarB;
in vec2 vQ; in float vSeed; in float vKind; in float vLife; in float vFar; in float vUp;
out vec4 o;
void main() {
  float r2 = dot(vQ, vQ), b = bayer(gl_FragCoord.xy);
  // a lumpy edge rather than a perfect circle
  float a = atan(vQ.y, vQ.x);
  float rim = 0.93 + 0.045 * sin(a * 3.0 + vSeed * 40.0) + 0.025 * sin(a * 8.0 + vSeed * 90.0);
  if (r2 > rim * rim) discard;
  if (vKind > 0.5 && vKind < 1.5 && vLife * 1.05 > b) discard;
  if (vKind > 1.5 && r2 + 0.25 > b * 1.3) discard;
  vec3 n = vec3(vQ, sqrt(1.0 - r2));
  // lit as one cloud first and as separate puffs second
  float l = dot(n, uSunView) * 0.17 + n.y * 0.13 + 0.40 + vUp * 0.36 + (vSeed - 0.5) * 0.06;
  if (vKind > 0.5) l = dot(n, uSunView) * 0.3 + n.y * 0.2 + 0.5;
  float k = clamp(floor(clamp(l, 0.0, 0.999) * 6.0 - 0.5 + b), 0.0, 5.0);
  if (vKind > 0.5 && vKind < 1.5) k = clamp(k - 1.0, 0.0, 3.0);
  vec3 c = uCloud[int(k)];
  c = mix(c, uHaze, floor(smoothstep(uFarA, uFarB, vFar) * 5.0 + b) / 5.0 * 0.75);
  o = vec4(c, 0.25);
}`;

export const skyVert = /* glsl */ `void main() { gl_Position = vec4(position.xy, 0.9999, 1.0); }`;

export const skyFrag = /* glsl */ `
precision highp float;
${DITHER}
uniform vec3 uSky[7];
uniform vec2 uRes;
uniform float uTime, uStars, uSink;
out vec4 o;
void main() {
  vec2 p = gl_FragCoord.xy / uRes;
  float b = bayer(gl_FragCoord.xy);
  // warmer and brighter low on the left, where the sun is coming up through the haze
  float glow = exp(-dot((p - vec2(0.02, 0.60)) * vec2(1.1, 2.3), (p - vec2(0.02, 0.60)) * vec2(1.1, 2.3)) * 3.0);
  float y = (1.0 - p.y) * 1.25 + uSink + glow * 0.42;
  vec2 q = vec2(p.x * 5.0 + uTime * 0.012, p.y * 26.0);
  y += 0.055 * sin(q.x * 1.7 + 3.0 * sin(q.y * 0.35)) * sin(q.y + 2.0 * sin(q.x * 0.9));
  float i = clamp(y, 0.0, 0.999) * 6.0;
  vec3 c = uSky[int(clamp(floor(i + b), 0.0, 6.0))];
  if (uStars > 0.5) { float h = hash(gl_FragCoord.xy); if (h > 0.9965 && p.y > 0.35) c = mix(c, vec3(0.93, 0.95, 1.0), 0.45 + 0.55 * step(0.3, fract(h * 900.0 + uTime * 0.2))); }
  o = vec4(c, 0.0);
}`;

/** Petals, leaves, snow and fireflies: each is one or two big pixels. */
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
in vec3 iPos; in float iRnd; uniform float uTime, uSpan, uTurn;
void main() {
  float flap = floor(sin(uTime * 7.0 + iRnd * 30.0) * 1.49) * 0.45;
  vec3 p = position; p.y += abs(p.x) * flap;
  vec3 c = iPos; c.x = mod(c.x + uTime * 1.7 + uSpan, uSpan * 2.0) - uSpan; c.y += sin(uTime * 0.6 + iRnd * 9.0) * 0.7;
  c += p * (0.8 + iRnd * 0.35);
  c.xz = vec2(c.x * cos(uTurn) + c.z * sin(uTurn), -c.x * sin(uTurn) + c.z * cos(uTurn));
  gl_Position = projectionMatrix * viewMatrix * vec4(c, 1.0);
}`;
export const birdFrag = /* glsl */ `precision highp float; uniform vec3 uInk; out vec4 o; void main() { o = vec4(uInk, 0.25); }`;

/** Last step: a dark outline along every silhouette on the island. */
export const postFrag = /* glsl */ `
precision highp float;
uniform sampler2D uColor, uDepth;
uniform float uNear, uFar, uEdge;
out vec4 o;
float z(ivec2 p) { float d = texelFetch(uDepth, clamp(p, ivec2(0), textureSize(uDepth, 0) - 1), 0).r * 2.0 - 1.0; return 2.0 * uNear * uFar / (uFar + uNear - d * (uFar - uNear)); }
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec4 c = texelFetch(uColor, p, 0);
  if (c.a > 0.9) {
    float d = z(p);
    float far = max(max(z(p + ivec2(1, 0)), z(p - ivec2(1, 0))), max(z(p + ivec2(0, 1)), z(p - ivec2(0, 1))));
    if (far - d > uEdge) c.rgb = c.rgb * vec3(0.46, 0.42, 0.52);
  }
  o = vec4(c.rgb, 1.0);
}`;
