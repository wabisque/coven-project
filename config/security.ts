// Security headers on every response of the API (H42): no sniffing, no framing, no referrer to other sites, the powerful browser features off, and — over HTTPS only —
// a year of HSTS. The API answers JSON and nothing else, so it needs no scripts, styles or frames: its Content-Security-Policy allows none. The pages' own policy is nginx's
// (deploy/nginx.conf), as it's what serves them. Each can be changed or set to false.
export default {
  headers: {
    contentSecurityPolicy: { "default-src": ["'none'"], "frame-ancestors": ["'none'"] },
  },
};
