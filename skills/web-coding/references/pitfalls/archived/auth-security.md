# Archived pitfalls: auth and security

Archived entries kept for ID reservation only. Not loaded by queries; IDs are never reused.

### WC-SEC-013 · Auth code shared by Edge and Node uses Node APIs
- applies: data-app, ai-app, auth · phase: P2 · stack: nextjs · severity: P1
- symptom: the gate works in route handlers and breaks in middleware, or the reverse
- cause: `Buffer`, `node:crypto` or very new typed-array helpers in a module both runtimes import
- rule: Write modules imported by both Edge and Node with Web Crypto and standard typed arrays only.
- check: `rg -n "Buffer\.|node:crypto|fromHex" <shared-auth-module>` prints nothing; a test runs the module in an Edge-like environment
- source: Atlas audit BE-05 · Atlas patch E · user guide a6

Archived: Superseded by `WC-API-009` (`auth` trait, Web Crypto / `fromHex` detail, Edge-runtime unit test, and `Atlas audit BE-05 · Atlas patch E` sources folded into `WC-API-009`).
