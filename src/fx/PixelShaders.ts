import Phaser from 'phaser';

export const COZY_ATMOSPHERE_KEY = 'CozyAtmospherePostFX';
export const FISHING_WATER_KEY = 'FishingWaterPostFX';

export type AtmosphereMood = 'day' | 'sunset' | 'night';

interface MoodPreset {
  readonly tint: readonly [number, number, number];
  readonly strength: number;
  readonly vignette: number;
}

const MOOD_PRESETS: Record<AtmosphereMood, MoodPreset> = {
  day: {
    tint: [1.04, 1.02, 0.95],
    strength: 0.14,
    vignette: 0.14,
  },
  sunset: {
    tint: [1.08, 0.93, 0.82],
    strength: 0.24,
    vignette: 0.21,
  },
  night: {
    tint: [0.76, 0.84, 1.08],
    strength: 0.28,
    vignette: 0.27,
  },
};

/**
 * Exact shared period (4 * PI ~= 12.566s) for FishingWaterPostFX time multipliers
 * (1.0, 1.5, 2.0) so loops wrap seamlessly while staying crisp in mediump float.
 */
const WATER_TIME_WRAP = Math.PI * 4;

const COZY_ATMOSPHERE_FRAG = [
  '#define SHADER_NAME COZY_ATMOSPHERE_FS',
  'precision mediump float;',
  '',
  'uniform sampler2D uMainSampler;',
  'uniform vec3 uTint;',
  'uniform float uTintStrength;',
  'uniform float uVignette;',
  'uniform float uMist;',
  '',
  'varying vec2 outTexCoord;',
  '',
  'void main() {',
  '  // Exact 1:1 texel fetch — never blur or shift HUD pixels',
  '  vec4 tex = texture2D(uMainSampler, outTexCoord);',
  '  vec3 col = tex.rgb;',
  '',
  '  // Subtle warm sunset / cool twilight / bright day color grading',
  '  float gradeAmt = clamp(uTintStrength, 0.0, 1.0);',
  '  vec3 graded = col * mix(vec3(1.0), uTint, 0.78) + (uTint * 0.05) * tex.a;',
  '  col = mix(col, graded, gradeAmt);',
  '',
  '  // Pixel-crisp rain mist desaturation (zero spatial blur)',
  '  float mistAmt = clamp(uMist, 0.0, 0.65);',
  '  float luma = dot(col, vec3(0.299, 0.587, 0.114));',
  '  vec3 mistCol = mix(vec3(luma), vec3(0.72, 0.82, 0.88) * tex.a, 0.22);',
  '  col = mix(col, mistCol, mistAmt);',
  '',
  '  // Gentle warm-plum radial vignette (kept subtle 0.14-0.28 so art pops)',
  '  vec2 centered = (outTexCoord - vec2(0.5, 0.5)) * vec2(1.14, 1.0);',
  '  float dist = length(centered);',
  '  float vig = smoothstep(0.40, 0.88, dist) * clamp(uVignette, 0.0, 0.55);',
  '  col = mix(col, vec3(0.09, 0.06, 0.13) * tex.a, vig);',
  '',
  '  gl_FragColor = vec4(clamp(col, 0.0, 1.0), tex.a);',
  '}',
].join('\n');

const FISHING_WATER_FRAG = [
  '#define SHADER_NAME FISHING_WATER_FS',
  'precision mediump float;',
  '',
  'uniform sampler2D uMainSampler;',
  'uniform float uTime;',
  'uniform float uWaterLine;',
  'uniform float uWaveAmp;',
  'uniform float uCausticAlpha;',
  '',
  'varying vec2 outTexCoord;',
  '',
  'void main() {',
  '  vec2 uv = outTexCoord;',
  '',
  '  // Phaser PostFX quad UV: y=1.0 is top of screen, y=0.0 is bottom of screen.',
  '  // Keep everything above the waterline pixel-identical (sky, pier, angler, top HUD).',
  '  if (uv.y >= uWaterLine) {',
  '    gl_FragColor = texture2D(uMainSampler, uv);',
  '    return;',
  '  }',
  '',
  '  float depth = clamp((uWaterLine - uv.y) / max(uWaterLine, 0.001), 0.0, 1.0);',
  '',
  '  // Quantize to native 480x270 virtual pixel grid',
  '  float row = floor(uv.y * 270.0);',
  '  float col = floor(uv.x * 480.0);',
  '',
  '  // Gentle sinusoidal scanline wave shimmer (<= 1.2 / 480.0 horizontal offset)',
  '  float waveRaw = sin(row * 0.42 + uTime * 2.0) * 0.68',
  '                + sin(row * 0.19 - uTime * 1.0) * 0.32;',
  '  float surfaceFade = smoothstep(0.0, 0.06, depth);',
  '  float bottomSafe = smoothstep(0.06, 0.12, uv.y);',
  '  float ampPx = clamp(uWaveAmp, 0.0, 1.2) * surfaceFade * bottomSafe * (1.0 - depth * 0.35);',
  '  float shiftPx = clamp(floor(waveRaw * ampPx + 0.5), -1.0, 1.0);',
  '  float sampleX = clamp(uv.x + shiftPx / 480.0, 0.00105, 0.99895);',
  '',
  '  vec4 colSample = texture2D(uMainSampler, vec2(sampleX, uv.y));',
  '',
  '  // Faint pixel-quantized teal caustic wave ribbons near upper-mid water',
  '  float qx = col / 480.0;',
  '  float qy = row / 270.0;',
  '  float c1 = sin(qx * 38.0 + qy * 22.0 + uTime * 1.5 + sin(qy * 16.0 - uTime * 1.0) * 1.4);',
  '  float c2 = sin(qx * 26.0 - qy * 30.0 - uTime * 1.0 + cos(qx * 14.0 + uTime * 1.5) * 1.1);',
  '  float rawBand = smoothstep(0.72, 0.96, (c1 * c2) * 0.5 + 0.5);',
  '  float steppedBand = floor(rawBand * 3.0) / 3.0;',
  '  float causticFade = (1.0 - smoothstep(0.05, 0.78, depth)) * smoothstep(0.0, 0.03, depth);',
  '  float causticStrength = clamp(uCausticAlpha, 0.0, 0.25);',
  '  float caustic = steppedBand * causticFade * causticStrength;',
  '',
  '  // Subtle bright aqua rim right below wave crest + gentle deep slate-teal coolness',
  '  float surfaceRim = (1.0 - smoothstep(0.0, 0.025, depth)) * 0.065 * clamp(causticStrength * 8.0, 0.0, 1.0);',
  '  vec3 causticTint = vec3(0.46, 0.92, 0.94);',
  '  vec3 finalRgb = colSample.rgb + causticTint * (caustic + surfaceRim) * colSample.a;',
  '  vec3 deepTint = vec3(0.86, 0.95, 1.0);',
  '  finalRgb = mix(finalRgb, finalRgb * deepTint, depth * 0.14);',
  '',
  '  gl_FragColor = vec4(clamp(finalRgb, 0.0, 1.0), colSample.a);',
  '}',
].join('\n');

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

/**
 * Full-screen 1:1 atmospheric color grading, soft radial vignette, and crisp rain-mist
 * desaturation. Leaves HUD and sprite pixel edges completely unblurred and unshifted.
 */
export class CozyAtmospherePostFX extends Phaser.Renderer.WebGL.Pipelines.PostFXPipeline {
  public tintR = MOOD_PRESETS.sunset.tint[0];
  public tintG = MOOD_PRESETS.sunset.tint[1];
  public tintB = MOOD_PRESETS.sunset.tint[2];
  public tintStrength = MOOD_PRESETS.sunset.strength;
  public vignette = MOOD_PRESETS.sunset.vignette;
  public mist = 0;

  constructor(game: Phaser.Game) {
    super({
      game,
      name: COZY_ATMOSPHERE_KEY,
      fragShader: COZY_ATMOSPHERE_FRAG,
    });
  }

  public setMood(mood: AtmosphereMood, mist = this.mist): void {
    const preset = MOOD_PRESETS[mood];
    const safeMist = Math.max(0, Math.min(0.65, Number.isFinite(mist) ? mist : 0));
    this.tintR = preset.tint[0];
    this.tintG = preset.tint[1];
    this.tintB = preset.tint[2];
    this.tintStrength = preset.strength;
    this.vignette = Math.min(0.28, preset.vignette + safeMist * 0.08);
    this.mist = safeMist;
  }

  private applyUniforms(): void {
    if (!this.currentShader) return;
    this.set3f('uTint', this.tintR, this.tintG, this.tintB);
    this.set1f('uTintStrength', this.tintStrength);
    this.set1f('uVignette', this.vignette);
    this.set1f('uMist', this.mist);
  }

  onPreRender(): void {
    this.applyUniforms();
  }

  onDraw(renderTarget: Phaser.Renderer.WebGL.RenderTarget): void {
    this.applyUniforms();
    this.bindAndDraw(renderTarget);
  }
}

/**
 * Pixel-quantized underwater scanline shimmer and faint teal caustic ribbons
 * applied strictly below `waterLineTopNorm` (0 = top of screen, 1 = bottom).
 */
export class FishingWaterPostFX extends Phaser.Renderer.WebGL.Pipelines.PostFXPipeline {
  public waterLineTopNorm = 138 / 270;
  /** Max horizontal wave amplitude in native 480px virtual pixels (clamped <= 1.2). */
  public waveAmp = 0.92;
  /** Subtle additive teal caustic ribbon alpha (clamped 0..0.25). */
  public causticAlpha = 0.11;
  /** Time speed multiplier for waves and caustics. */
  public speed = 1;

  constructor(game: Phaser.Game) {
    super({
      game,
      name: FISHING_WATER_KEY,
      fragShader: FISHING_WATER_FRAG,
    });
  }

  public setWaterLineTopNorm(norm: number): void {
    this.waterLineTopNorm = clamp01(norm);
  }

  private applyUniforms(): void {
    if (!this.currentShader) return;
    const rawSec = (this.game.loop.time * 0.001) * this.speed;
    const wrappedTime = ((rawSec % WATER_TIME_WRAP) + WATER_TIME_WRAP) % WATER_TIME_WRAP;
    const waterLineWebGL = 1 - clamp01(this.waterLineTopNorm);
    const safeAmp = Math.max(0, Math.min(1.2, Number.isFinite(this.waveAmp) ? this.waveAmp : 0));
    const safeCaustic = Math.max(0, Math.min(0.25, Number.isFinite(this.causticAlpha) ? this.causticAlpha : 0));

    this.set1f('uTime', wrappedTime);
    this.set1f('uWaterLine', waterLineWebGL);
    this.set1f('uWaveAmp', safeAmp);
    this.set1f('uCausticAlpha', safeCaustic);
  }

  onPreRender(): void {
    this.applyUniforms();
  }

  onDraw(renderTarget: Phaser.Renderer.WebGL.RenderTarget): void {
    this.applyUniforms();
    this.bindAndDraw(renderTarget);
  }
}

function getWebGLPipelines(scene: Phaser.Scene): Phaser.Renderer.WebGL.PipelineManager | null {
  const renderer = scene.game?.renderer;
  if (!renderer || renderer.type !== Phaser.WEBGL) return null;
  const webgl = renderer as Phaser.Renderer.WebGL.WebGLRenderer;
  if (!webgl.gl || webgl.gl.isContextLost()) return null;
  return webgl.pipelines ?? null;
}

function extractPipelineInstance<T extends Phaser.Renderer.WebGL.Pipelines.PostFXPipeline>(
  result: Phaser.Renderer.WebGL.Pipelines.PostFXPipeline | Phaser.Renderer.WebGL.Pipelines.PostFXPipeline[] | undefined,
  ctor: new (game: Phaser.Game) => T,
): T | null {
  if (!result) return null;
  if (Array.isArray(result)) {
    const match = result.find((item): item is T => item instanceof ctor);
    return match ?? null;
  }
  return result instanceof ctor ? result : null;
}

function attachCameraPostFX<T extends Phaser.Renderer.WebGL.Pipelines.PostFXPipeline>(
  scene: Phaser.Scene,
  key: string,
  ctor: new (game: Phaser.Game) => T,
): T | null {
  try {
    const pipelines = getWebGLPipelines(scene);
    const cam = scene.cameras?.main;
    if (!pipelines || !cam) return null;

    if (!pipelines.postPipelineClasses.has(key)) {
      pipelines.addPostPipeline(key, ctor);
    }

    const existing = extractPipelineInstance(cam.getPostPipeline(key), ctor);
    if (existing) return existing;

    cam.setPostPipeline(key);
    const attached = extractPipelineInstance(cam.getPostPipeline(key), ctor);
    if (!attached) return null;

    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      detachPostFX(scene, key);
    });

    return attached;
  } catch {
    return null;
  }
}

/**
 * Safely registers and attaches `CozyAtmospherePostFX` to `scene.cameras.main`.
 * Returns `null` without throwing in Canvas mode or when WebGL is unavailable.
 */
export function attachAtmospherePostFX(scene: Phaser.Scene): CozyAtmospherePostFX | null {
  return attachCameraPostFX(scene, COZY_ATMOSPHERE_KEY, CozyAtmospherePostFX);
}

/**
 * Safely registers and attaches `FishingWaterPostFX` to `scene.cameras.main`.
 * `waterLineTopNorm` is normalized from the top of the screen (`waterY / 270`).
 * Returns `null` without throwing in Canvas mode or when WebGL is unavailable.
 */
export function attachFishingWaterPostFX(
  scene: Phaser.Scene,
  waterLineTopNorm: number,
): FishingWaterPostFX | null {
  const fx = attachCameraPostFX(scene, FISHING_WATER_KEY, FishingWaterPostFX);
  if (fx) {
    fx.setWaterLineTopNorm(waterLineTopNorm);
  }
  return fx;
}

/**
 * Updates grading, vignette, and rain-mist uniforms on an attached `CozyAtmospherePostFX`.
 * Safely no-ops when `fx` is `null` (e.g. Canvas fallback).
 */
export function updateAtmosphereUniforms(
  fx: CozyAtmospherePostFX | null,
  mood: AtmosphereMood,
  mist: number,
): void {
  if (!fx) return;
  fx.setMood(mood, mist);
}

/**
 * Safely removes Kitty Garden PostFX pipelines (or a specific pipeline key) from `scene.cameras.main`.
 */
export function detachPostFX(scene: Phaser.Scene, key?: string): void {
  try {
    if (scene.game?.renderer?.type !== Phaser.WEBGL) return;
    const cam = scene.cameras?.main;
    if (!cam || !cam.hasPostPipeline) return;
    if (key) {
      cam.removePostPipeline(key);
      return;
    }
    cam.removePostPipeline(COZY_ATMOSPHERE_KEY);
    cam.removePostPipeline(FISHING_WATER_KEY);
  } catch {
    // Graceful no-op during teardown or WebGL context loss
  }
}
