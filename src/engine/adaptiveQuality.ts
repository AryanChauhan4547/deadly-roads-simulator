import type { GraphicsPreset } from '../schemas/index.ts';

/** 0 = full preset, 4 = emergency smooth mode (post/shadow ladder). */
export type AdaptiveQualityLevel = 0 | 1 | 2 | 3 | 4;
export const MAX_ADAPTIVE_QUALITY_LEVEL: AdaptiveQualityLevel = 4;

export function clampAdaptiveLevel(level: number): AdaptiveQualityLevel {
  return Math.max(0, Math.min(MAX_ADAPTIVE_QUALITY_LEVEL, Math.round(level))) as AdaptiveQualityLevel;
}

/**
 * First-run preset: integrated-GPU laptops (MacBook Air class, Safari/WebKit)
 * start at Medium — the tier budgeted to hold 60 — instead of High, whose
 * SSAO + 2048px CSM + retina DPR chain is what made the game laggy there.
 * Discrete GPUs keep High. The adaptive governor can still rescue any
 * persisted preset (incl. Cinematic) within seconds.
 */
export function isMobileDevice(env:{userAgent:string;maxTouchPoints?:number;screenWidth?:number}):boolean{
  const ua=(env.userAgent??'').toLowerCase();
  if(/iphone|ipod|android.*mobile|windows phone/.test(ua)) return true;
  // iPadOS reports Macintosh UA; touch points + small screen give it away.
  if(/ipad/.test(ua)) return true;
  if(/macintosh/.test(ua)&&(env.maxTouchPoints??0)>1) return true;
  return (env.maxTouchPoints??0)>0 && (env.screenWidth??9999)<=900 && /android|mobile/.test(ua);
}
export function detectInitialPreset(env: {
  userAgent: string;
  renderer?: string | null;
  hardwareConcurrency?: number;
  deviceMemoryGb?: number;
}): GraphicsPreset {
  const ua = env.userAgent ?? '';
  // Phones (iPhone 17 class): Safari WebGL + thermal limits — start at Low
  // (still shadows+ACES+sharpen) so 60 FPS is reachable; user can raise it.
  if (isMobileDevice({ userAgent: ua })) return 'Low';
  const renderer = (env.renderer ?? '').toLowerCase();
  const discrete = /nvidia|geforce|radeon rx|radeon pro|arc a\d/.test(renderer);
  if (discrete) return 'High';
  const integrated =
    /apple m\d|apple gpu|intel|iris|uhd|hd graphics|adreno|mali|powervr|swiftshader|llvmpipe/.test(renderer);
  const safariMac = /macintosh/.test(ua.toLowerCase()) && /safari/.test(ua.toLowerCase()) && !/chrome|chromium|edg/.test(ua.toLowerCase());
  const lowMem = (env.deviceMemoryGb ?? 8) <= 4;
  if (integrated || safariMac || lowMem) return 'Medium';
  return 'High';
}

/** Read the WebGL renderer string once (masked on some Safari versions). */
export function probeRendererName(): string | null {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
    if (!gl) return null;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const name = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : null;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return name;
  } catch {
    return null;
  }
}
