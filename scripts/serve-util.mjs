// Path containment for serving static files: never resolve outside rootDir.
import { join, resolve, sep } from "node:path";

// Decoded URL segments may contain ".." or absolute-drive tricks; anything that
// would escape rootDir falls back to the SPA entry point inside rootDir.
export function safeResolve(rootDir, urlPath) {
  const resolved = resolve(join(rootDir, urlPath === "/" ? "index.html" : urlPath));
  return resolved.startsWith(rootDir + sep) ? resolved : join(rootDir, "index.html");
}
