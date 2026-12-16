// Set VITE_GITHUB_REPO in your .env.local (dev) or Vercel environment variables (prod)
// Format: "username/repo-name"  e.g. "davidoligney/meridian"
// `||` (not `??`): an unset GitHub Actions secret is substituted as an empty string, not omitted,
// so `??` would never fall back to the default on a real deploy where the secret isn't configured.
export const GITHUB_REPO = import.meta.env.VITE_GITHUB_REPO || 'Dahvd/Meridian';
