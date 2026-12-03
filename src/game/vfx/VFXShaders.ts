import { Effect } from '@babylonjs/core';

let shadersRegistered = false;

/**
 * Registers all procedural GLSL VFX shaders into Babylon Effect.ShadersStore once.
 * Uses clean WebGL2-compatible GLSL 100 ES syntax supported natively by Babylon ShaderMaterial.
 */
export function registerVFXShaders(): void {
  if (shadersRegistered) return;
  shadersRegistered = true;

  // 1. Procedural Turbulent Blackbody Fireball Shader
  Effect.ShadersStore['vfxFireballVertexShader'] = `
    precision highp float;
    attribute vec3 position;
    attribute vec3 normal;
    attribute vec2 uv;
    uniform mat4 worldViewProjection;
    uniform mat4 world;
    uniform float uTime;
    uniform float uProgress;
    uniform float uSeed;
    varying vec2 vUv;
    varying vec3 vNormalW;
    varying vec3 vPosW;

    float hash(vec3 p) {
      p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
      p *= 17.0;
      return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
    }

    float noise3(vec3 x) {
      vec3 i = floor(x);
      vec3 f = fract(x);
      f = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(mix(hash(i + vec3(0,0,0)), hash(i + vec3(1,0,0)), f.x),
            mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
        mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
            mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y),
        f.z
      );
    }

    void main(void) {
      vUv = uv;
      vec3 displaced = position;
      float n = noise3(position * 2.1 + vec3(0.0, -uTime * 3.8, uSeed));
      float n2 = noise3(position * 4.2 + vec3(uSeed, -uTime * 5.5, 0.0));
      float disp = ((n * 0.65 + n2 * 0.35) - 0.45) * (0.24 + uProgress * 0.38);
      displaced += normalize(normal) * disp;
      vec4 wp = world * vec4(displaced, 1.0);
      vPosW = wp.xyz;
      vNormalW = normalize(mat3(world) * normal);
      gl_Position = worldViewProjection * vec4(displaced, 1.0);
    }
  `;

  Effect.ShadersStore['vfxFireballFragmentShader'] = `
    precision highp float;
    uniform vec3 cameraPosition;
    uniform float uTime;
    uniform float uProgress;
    uniform float uSeed;
    uniform vec3 uCoreColor;
    uniform vec3 uMidColor;
    uniform vec3 uSmokeColor;
    varying vec2 vUv;
    varying vec3 vNormalW;
    varying vec3 vPosW;

    float hash2(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
    }

    float noise2(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(hash2(i), hash2(i + vec2(1.0, 0.0)), f.x),
        mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), f.x),
        f.y
      );
    }

    float fbm(vec2 p) {
      float v = 0.0;
      float a = 0.5;
      for (int i = 0; i < 4; i++) {
        v += a * noise2(p);
        p = p * 2.04 + vec2(1.7, 9.2);
        a *= 0.5;
      }
      return v;
    }

    void main(void) {
      vec3 viewDir = normalize(cameraPosition - vPosW);
      float ndotv = clamp(abs(dot(normalize(vNormalW), viewDir)), 0.0, 1.0);

      vec2 flowUv = vUv * 4.5 + vec2(uSeed * 3.1, -uTime * 1.9);
      float turb = fbm(flowUv);
      float detail = fbm(flowUv * 2.3 + vec2(turb * 1.4, -uTime * 1.1));
      float heat = clamp((1.0 - uProgress * 0.85) * 0.65 + (ndotv * 0.45) + (turb * 0.5 + detail * 0.3 - 0.35), 0.0, 1.35);

      vec3 col = mix(uSmokeColor, uMidColor, smoothstep(0.18, 0.62, heat));
      col = mix(col, uCoreColor, smoothstep(0.62, 1.08, heat));
      float emissiveBoost = mix(1.0, 2.15, smoothstep(0.5, 1.1, heat)) * (1.0 - uProgress * 0.65);

      float edgeSoft = pow(ndotv, 0.72);
      float lifeAlpha = smoothstep(0.0, 0.08, uProgress) * (1.0 - smoothstep(0.55, 1.0, uProgress));
      float dissolve = smoothstep(uProgress * 0.92 - 0.12, uProgress * 0.92 + 0.25, turb * 0.85 + 0.15);
      float alpha = clamp(edgeSoft * lifeAlpha * mix(0.95, 1.0, 1.0 - uProgress) * (0.45 + 0.55 * dissolve), 0.0, 0.96);

      if (alpha < 0.015) discard;
      gl_FragColor = vec4(col * emissiveBoost, alpha);
    }
  `;

  // 2. Expanding Shockwave & Pressure Ring Shader
  Effect.ShadersStore['vfxShockwaveVertexShader'] = `
    precision highp float;
    attribute vec3 position;
    attribute vec2 uv;
    uniform mat4 worldViewProjection;
    varying vec2 vUv;
    void main(void) {
      vUv = uv;
      gl_Position = worldViewProjection * vec4(position, 1.0);
    }
  `;

  Effect.ShadersStore['vfxShockwaveFragmentShader'] = `
    precision highp float;
    uniform float uProgress;
    uniform float uTime;
    uniform vec3 uRingColor;
    uniform float uIntensity;
    varying vec2 vUv;

    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453);
    }

    float noise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
        mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
        f.y
      );
    }

    void main(void) {
      vec2 centered = vUv * 2.0 - 1.0;
      float r = length(centered);
      if (r > 1.0) discard;

      float angle = atan(centered.y, centered.x);
      float n = noise(vec2(angle * 4.0 + uTime * 2.0, r * 6.0));
      float waveRadius = mix(0.22, 0.92, uProgress);
      float width = mix(0.2, 0.08, uProgress);
      float band = exp(-pow((r - waveRadius) / max(0.03, width), 2.0));
      float secondary = 0.4 * exp(-pow((r - waveRadius * 0.78) / max(0.04, width * 1.4), 2.0));
      float fade = (1.0 - smoothstep(0.15, 1.0, uProgress));
      float alpha = clamp((band + secondary) * (0.72 + 0.28 * n) * fade * uIntensity, 0.0, 0.92);

      if (alpha < 0.01) discard;
      vec3 col = mix(uRingColor, vec3(1.0, 0.96, 0.86), band * 0.65 * (1.0 - uProgress));
      gl_FragColor = vec4(col, alpha);
    }
  `;

  // 3. Localized Heat Distortion / Shimmer Billboard Shader
  Effect.ShadersStore['vfxHeatDistortionVertexShader'] = `
    precision highp float;
    attribute vec3 position;
    attribute vec2 uv;
    uniform mat4 worldViewProjection;
    varying vec2 vUv;
    void main(void) {
      vUv = uv;
      gl_Position = worldViewProjection * vec4(position, 1.0);
    }
  `;

  Effect.ShadersStore['vfxHeatDistortionFragmentShader'] = `
    precision highp float;
    uniform float uTime;
    uniform float uProgress;
    varying vec2 vUv;

    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
    }

    float noise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
        mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
        f.y
      );
    }

    void main(void) {
      vec2 c = vUv * 2.0 - 1.0;
      float r = length(c);
      if (r > 1.0) discard;

      float wave = noise(vec2(vUv.x * 8.0 + sin(uTime * 5.0 + vUv.y * 6.0) * 0.6, vUv.y * 5.0 - uTime * 4.5));
      float ripple = sin((wave * 8.0 + vUv.y * 14.0 - uTime * 9.0)) * 0.5 + 0.5;
      float mask = pow(max(0.0, 1.0 - r), 1.65);
      float life = 1.0 - smoothstep(0.25, 1.0, uProgress);
      float alpha = mask * ripple * life * 0.16;

      if (alpha < 0.008) discard;
      vec3 mirage = mix(vec3(1.0, 0.65, 0.28), vec3(1.0, 0.92, 0.78), ripple);
      gl_FragColor = vec4(mirage, alpha);
    }
  `;

  // 4. Charred Scorch Mark + Cooling Ember Cracks Decal Shader
  Effect.ShadersStore['vfxScorchDecalVertexShader'] = `
    precision highp float;
    attribute vec3 position;
    attribute vec2 uv;
    uniform mat4 worldViewProjection;
    varying vec2 vUv;
    void main(void) {
      vUv = uv;
      gl_Position = worldViewProjection * vec4(position, 1.0);
    }
  `;

  Effect.ShadersStore['vfxScorchDecalFragmentShader'] = `
    precision highp float;
    uniform float uCooling;
    uniform float uOpacity;
    uniform float uSeed;
    varying vec2 vUv;

    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(91.7, 213.4))) * 43758.5453);
    }

    float noise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
        mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
        f.y
      );
    }

    void main(void) {
      vec2 c = vUv * 2.0 - 1.0;
      float r = length(c);
      if (r > 1.0) discard;

      float angle = atan(c.y, c.x);
      float rays = noise(vec2(angle * 5.0 + uSeed, r * 3.5));
      float sootNoise = noise(c * 4.2 + uSeed * 2.0);
      float radial = 1.0 - smoothstep(0.28, 0.98, r + (rays - 0.5) * 0.24);
      float emberMask = smoothstep(0.68, 0.92, sootNoise) * (1.0 - smoothstep(0.15, 0.68, r)) * uCooling;

      vec3 soot = vec3(0.08, 0.07, 0.065) * (0.75 + 0.5 * sootNoise);
      vec3 ember = vec3(1.15, 0.36, 0.06) * emberMask * 1.4;
      vec3 col = soot + ember;
      float alpha = clamp((radial * 0.82 + emberMask * 0.4) * uOpacity, 0.0, 0.9);
      if (alpha < 0.015) discard;
      gl_FragColor = vec4(col, alpha);
    }
  `;
}
