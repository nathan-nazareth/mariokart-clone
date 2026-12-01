import { defineConfig } from "vite";

// relative base so the build works from the GitHub Pages subpath;
// empty plugins array keeps Cloudflare's wrangler auto-setup happy
export default defineConfig({
  base: "./",
  plugins: [],
});
