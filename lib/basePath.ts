// Single source of truth for the sub-path the app is served from.
// Set in next.config.js (basePath + env), so it is inlined at build time.
export const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH || "";

// Prefix a root-relative public path, e.g. asset("/images/hero/Earth.png").
// Use this for <img>, next/image string src, plain <a href>, and metadata icons —
// Next only adds basePath automatically to <Link>, router.push and /_next files.
export const asset = (path: string) => `${BASE_PATH}${path}`;
