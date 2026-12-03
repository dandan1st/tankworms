import {
  BaseTexture,
  Color3,
  Effect,
  Engine,
  RawTexture,
  Scene,
  ShaderMaterial,
  Texture,
  Vector2,
  Vector3,
} from '@babylonjs/core';

let waterShadersRegistered = false;

export const WATER_SHADER_NAME = 'tankwormsOceanWater';

/**
 * Registers the ported WATER.html GLSL shaders in Babylon's Effect.ShadersStore once.
 * Preserves the exact 8-directional Gerstner wave solver, 4-octave analytical noise ripples,
 * fbm crest foam, Schlick Fresnel, skyRefl(), subsurface scattering, dual-exponent sun glints,
 * and exponential atmospheric distance haze, extended with terrain-depth shoreline damping & blending.
 */
export function registerWaterShaders(): void {
  if (waterShadersRegistered) return;
  waterShadersRegistered = true;

  const COMMON = `precision highp float;
uniform vec3 sunDir, sunColor, skyZen, skyHor, fogCol;
uniform float sunI, cloudCover, rain, exposure, toneOn, time;

float hash(vec2 p){
  vec3 q = fract(vec3(p.xyx) * .1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float vn(vec2 p){
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(
    mix(hash(i), hash(i + vec2(1., 0.)), f.x),
    mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), f.x),
    f.y
  );
}
float fbm(vec2 p){
  float a = .5, s = 0.;
  for(int i = 0; i < 4; i++){
    s += a * vn(p);
    p = mat2(1.6, 1.2, -1.2, 1.6) * p + 17.1;
    a *= .5;
  }
  return s;
}
vec3 nd(vec2 p){
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * f * (f * (f * 6. - 15.) + 10.);
  vec2 du = 30. * f * f * (f * (f - 2.) + 1.);
  float a = hash(i), b = hash(i + vec2(1., 0.)), c = hash(i + vec2(0., 1.)), d = hash(i + vec2(1., 1.));
  return vec3(
    a + (b - a) * u.x + (c - a) * u.y + (a - b - c + d) * u.x * u.y,
    du * (vec2(b - a, c - a) + (a - b - c + d) * u.yx)
  );
}
vec3 skyRefl(vec3 d){
  float cc = cloudCover;
  vec3 c = mix(skyHor, skyZen, pow(clamp(d.y, 0., 1.), .5));
  float sd = max(dot(d, sunDir), 0.);
  c += sunColor * sunI * (1. - cc * .85) * (pow(sd, 6.) * .22 + pow(sd, 120.) * .9) * smoothstep(-.1, .12, sunDir.y);
  vec3 grey = vec3(dot(c, vec3(.333))) * (1. - .25 * cc);
  return mix(c, grey, cc * .75);
}
vec3 tone(vec3 c){
  c *= exposure;
  c = (c * (2.51 * c + .03)) / (c * (2.43 * c + .59) + .14);
  return pow(clamp(c, 0., 1.), vec3(.4545));
}
`;

  Effect.ShadersStore[`${WATER_SHADER_NAME}VertexShader`] = `precision highp float;
attribute vec3 position;
attribute vec2 uv;
uniform mat4 world;
uniform mat4 viewProjection;
uniform float time, chop, uShoreDampDepth, uCellSize, uInnerRadius;
uniform vec2 uOriginXZ;
uniform vec4 waves[8];
varying vec3 vP, vN;
varying float vJ, vH, vDepth;
varying vec4 vClipPos;

void main(){
  vec4 wp = world * vec4(position, 1.0);
  vec3 q = wp.xyz;
  float depth = uv.x;
  float shoreDamp = smoothstep(0.0, max(0.2, uShoreDampDepth), max(depth, 0.0));

  vec3 off = vec3(0.);
  vec3 n = vec3(0., 1., 0.);
  float sn = 0.;
  float radialDist = max(length(q.xz - uOriginXZ) - uInnerRadius, 1.0);
  float s0 = max(0.2147, uCellSize * 0.42) * pow(radialDist, .667);

  for(int i = 0; i < 8; i++){
    vec4 w = waves[i];
    float k = w.z;
    float f = smoothstep(2. * s0, 5. * s0, 6.2832 / max(k, 1e-4));
    float a = w.w * f * shoreDamp;
    float Q = chop / max(k * max(w.w, 1e-4) * 8., 1e-4);
    float th = k * dot(w.xy, q.xz) - sqrt(9.81 * k) * time + 1.2 * sin(dot(q.xz, vec2(.021, -.016)) * (1. + float(i) * .4) + float(i));
    float s = sin(th), c = cos(th);
    off.xz += w.xy * Q * a * c;
    off.y += a * s;
    n.xz -= w.xy * k * a * c;
    n.y -= Q * k * a * s;
    sn += s * f;
  }

  // Gently depress dry interior vertices beneath terrain to eliminate z-fighting
  float dryBias = (1.0 - smoothstep(-0.35, 0.05, depth)) * 0.08;
  off.y -= dryBias;

  vP = q + off;
  vN = normalize(mix(vec3(0., 1., 0.), n, 0.25 + 0.75 * shoreDamp));
  vJ = sn * .25 * (.4 + .6 * chop) * shoreDamp;
  vH = off.y;
  vDepth = depth;
  vec4 clip = viewProjection * vec4(vP, 1.);
  vClipPos = clip;
  gl_Position = clip;
}`;

  Effect.ShadersStore[`${WATER_SHADER_NAME}FragmentShader`] =
    COMMON +
    `
varying vec3 vP, vN;
varying float vJ, vH, vDepth;
varying vec4 vClipPos;
uniform vec3 cameraPosition, deepCol, shallowCol;
uniform vec2 windDir;
uniform float ripple, foamAmt, scatter, fogD, hAmp;
uniform float uOpacity, uReflectionScale, uRoughnessBias, uShoreFoam, uMirrorStrength, uUseSceneFogColor;
uniform sampler2D uMirrorTex;

void main(){
  float edgeAlpha = smoothstep(-0.02, 0.24, vDepth);
  if (edgeAlpha < 0.01) discard;

  vec3 V0 = cameraPosition - vP;
  float dist = max(length(V0), 0.001);
  vec3 V = V0 / dist;
  vec3 N = normalize(vN), L = sunDir;

  vec2 p = vP.xz, g = vec2(0.), wd = windDir;
  p += 6. * vec2(nd(p * .07 + wd * time * .04).x, nd(p * .07 + 13.7 - wd * time * .03).x);
  for(int i = 0; i < 4; i++){
    float f = float(i), fr = .35 * pow(2.3, f);
    vec3 n = nd(p * fr + wd * time * (.3 + .22 * f) + f * 7.3);
    g += n.yz * (.2 / (1. + .9 * f)) * exp(-dist * .003 * fr * fr);
    p = mat2(.8, .6, -.6, .8) * p;
  }

  N = normalize(N + vec3(g.x, 0., g.y) * ripple * (1. + rain * .6));
  N = normalize(mix(N, vec3(0., 1., 0.), smoothstep(120., 800., dist) * .5));

  float ndv = max(dot(N, V), 0.);
  float F = clamp((.02 + .98 * pow(1. - ndv, 5.)) * uReflectionScale, 0.0, 1.0);
  vec3 R = reflect(-V, N);
  R.y = abs(R.y);

  float cc = cloudCover;
  float sun = sunI * (1. - cc * .85);
  float day = smoothstep(-.12, .3, L.y) * .9 + .1;
  vec3 refl = skyRefl(R);

  // Optional planar reflection augmentation from Tankworms MirrorTexture on high/ultra WebGL2
  if (uMirrorStrength > 0.001 && vClipPos.w > 0.001) {
    vec2 mirrorUv = (vClipPos.xy / vClipPos.w) * 0.5 + 0.5 + N.xz * 0.035;
    if (mirrorUv.x > 0.002 && mirrorUv.x < 0.998 && mirrorUv.y > 0.002 && mirrorUv.y < 0.998) {
      vec3 mirrorCol = texture2D(uMirrorTex, mirrorUv).rgb;
      refl = mix(refl, mirrorCol, clamp(uMirrorStrength * (1.0 - cc * 0.45), 0.0, 0.65));
    }
  }

  float safeAmp = max(hAmp, 0.02);
  float hh = clamp(vH / safeAmp * .5 + .5, 0., 1.);
  float depthShallow = 1.0 - smoothstep(0.0, 2.8, max(vDepth, 0.0));
  float shallowMix = clamp(hh * hh * .7 + .05 + depthShallow * .68, 0.0, 1.0);

  vec3 body = mix(deepCol, shallowCol, shallowMix) * day *
    (.7 + .5 * max(dot(N, L), 0.) * (1. - cc * .6)) *
    (.88 + .24 * nd(vP.xz * .04 + wd * time * .02).x);

  vec3 H = normalize(L + N * .4);
  float sss = pow(clamp(dot(V, -H), 0., 1.), 3.) * hh * hh * scatter;
  body += shallowCol * vec3(.5, 1., .7) * sss * 1.8 * day * sunColor * sun * smoothstep(-.05, .2, L.y);

  vec3 col = mix(body, refl, F);

  float sr = max(dot(R, L), 0.);
  float tD = smoothstep(15., 300., dist);
  float roughAtten = clamp(1.0 - uRoughnessBias * 0.85, 0.15, 1.35);
  float specSharp = mix(1500., 150., tD) * roughAtten;
  col += sunColor * sun * (pow(sr, max(16., specSharp)) * mix(70., 12., tD) * roughAtten + pow(sr, 90.) * .35) * (.15 + F) * smoothstep(-.03, .1, L.y);

  // Wave crest foam + subtle shoreline surf contact foam
  float edge = .65 - foamAmt * .6;
  float fo = 0.;
  float shoreBand = (1.0 - smoothstep(0.04, 0.48, vDepth)) * step(0.0, vDepth) * uShoreFoam;
  if (vJ > edge - .4 || shoreBand > 0.02) {
    float nz = fbm(vP.xz * .35 + wd * time * .1) * .6 + fbm(vP.xz * 1.4 - wd * time * .15) * .4;
    float crestFoam = vJ > edge - .4 ? smoothstep(edge, edge + .3, vJ + (nz - .5) * .6) * (.55 + .45 * smoothstep(.3, .7, nz)) : 0.0;
    float surfFoam = shoreBand * smoothstep(0.28, 0.72, nz + 0.25 * sin(time * 2.1 + vP.x * 0.25));
    fo = max(crestFoam, surfFoam * 0.72);
  }
  vec3 fc = vec3(.9, .94, 1.) * (vec3(.22 + .3 * cc) + .85 * max(dot(N, L), 0.) * sunColor * sun) * day + .05 * refl;
  col = mix(col, fc, fo * .9);

  float ff = 1. - exp(-pow(dist * fogD, 1.15));
  vec3 skyFog = skyRefl(normalize(vec3(-V.x, 0., -V.z)));
  vec3 targetFog = mix(skyFog, fogCol, uUseSceneFogColor);
  col = mix(col, targetFog, ff);

  float finalAlpha = clamp(edgeAlpha * mix(0.86, 1.0, smoothstep(0.1, 0.9, vDepth)) * uOpacity, 0.0, 1.0);
  gl_FragColor = vec4(toneOn > .5 ? tone(col) : col, finalAlpha);
}`;
}

export class WaterMaterial {
  public readonly shaderMaterial: ShaderMaterial;
  private fallbackMirrorTex: RawTexture;
  private boundMirrorTex: BaseTexture | null = null;

  constructor(scene: Scene, name = 'tankworms-water-mat') {
    registerWaterShaders();

    // 1x1 transparent RGBA fallback prevents unbound sampler warnings when planar reflections are off
    this.fallbackMirrorTex = RawTexture.CreateRGBATexture(
      new Uint8Array([0, 0, 0, 0]),
      1,
      1,
      scene,
      false,
      false,
      Texture.NEAREST_SAMPLINGMODE
    );

    this.shaderMaterial = new ShaderMaterial(
      name,
      scene,
      { vertex: WATER_SHADER_NAME, fragment: WATER_SHADER_NAME },
      {
        attributes: ['position', 'uv'],
        uniforms: [
          'world',
          'viewProjection',
          'cameraPosition',
          'sunDir',
          'sunColor',
          'sunI',
          'skyZen',
          'skyHor',
          'fogCol',
          'cloudCover',
          'rain',
          'exposure',
          'toneOn',
          'time',
          'waves',
          'chop',
          'deepCol',
          'shallowCol',
          'ripple',
          'foamAmt',
          'scatter',
          'fogD',
          'hAmp',
          'windDir',
          'uShoreDampDepth',
          'uCellSize',
          'uInnerRadius',
          'uOriginXZ',
          'uOpacity',
          'uReflectionScale',
          'uRoughnessBias',
          'uShoreFoam',
          'uMirrorStrength',
          'uUseSceneFogColor',
        ],
        samplers: ['uMirrorTex'],
        needAlphaBlending: true,
      }
    );

    this.shaderMaterial.backFaceCulling = false;
    this.shaderMaterial.alphaMode = Engine.ALPHA_COMBINE;
    this.shaderMaterial.disableDepthWrite = false;
    this.shaderMaterial.setTexture('uMirrorTex', this.fallbackMirrorTex);
    this.shaderMaterial.setFloat('uMirrorStrength', 0);
    this.shaderMaterial.setFloat('uShoreDampDepth', 1.6);
    this.shaderMaterial.setFloat('uCellSize', 2.0);
    this.shaderMaterial.setFloat('uInnerRadius', 120.0);
    this.shaderMaterial.setVector2('uOriginXZ', new Vector2(0, 0));
    this.shaderMaterial.setFloat('uOpacity', 1.0);
    this.shaderMaterial.setFloat('uReflectionScale', 1.0);
    this.shaderMaterial.setFloat('uRoughnessBias', 0.0);
    this.shaderMaterial.setFloat('uShoreFoam', 0.65);
    this.shaderMaterial.setFloat('uUseSceneFogColor', 0.35);
    this.shaderMaterial.setColor3('fogCol', new Color3(0.55, 0.68, 0.8));
    this.shaderMaterial.setVector3('sunDir', new Vector3(0.24, 0.47, 0.85));
  }

  public setMirrorTexture(tex: BaseTexture | null, strength = 0.38): void {
    this.boundMirrorTex = tex;
    if (tex) {
      this.shaderMaterial.setTexture('uMirrorTex', tex);
      this.shaderMaterial.setFloat('uMirrorStrength', Math.max(0, Math.min(0.65, strength)));
    } else {
      this.shaderMaterial.setTexture('uMirrorTex', this.fallbackMirrorTex);
      this.shaderMaterial.setFloat('uMirrorStrength', 0);
    }
  }

  public getMirrorTexture(): BaseTexture | null {
    return this.boundMirrorTex;
  }

  public dispose(): void {
    this.shaderMaterial.dispose();
    this.fallbackMirrorTex.dispose();
    this.boundMirrorTex = null;
  }
}
