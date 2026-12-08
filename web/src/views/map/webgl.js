// WebGL 2 feature check, kept apart from map-renderer.js: sigma touches WebGL2RenderingContext
// when its module is evaluated, so the renderer is imported only after this check passes
// (older browsers then get the fallback message instead of a failed chunk).

/** True when the browser can create a WebGL 2 context (sigma v4 needs it). */
export function webglAvailable() {
  try {
    if (typeof document === 'undefined' || typeof WebGL2RenderingContext === 'undefined') return false;
    const c = document.createElement('canvas');
    const gl = c.getContext && c.getContext('webgl2');
    if (!gl) return false;
    gl.getExtension('WEBGL_lose_context')?.loseContext?.();
    return true;
  } catch {
    return false;
  }
}
