# Staging site

<https://staging.structs.isaack.im> shows the fork's latest `dev` with
CRUMBS turned off. Every push to `dev` deploys it through
[`staging.yml`](../.github/workflows/staging.yml). You can also start that
workflow by hand from the Actions tab.

This is the fork's own site. The main repo's staging deploy is separate and
is covered in [Moving to the main repo](move-to-upstream.md#3-staging).

## How it is served

The site runs on Cloudflare Workers, set up in
[`staging/wrangler.jsonc`](../staging/wrangler.jsonc). Cloudflare serves the
built client directly.

Cloudflare rejects files over 25 MiB, and the debugger's C compiler has two:
`llvm.core.wasm` (72 MiB) and `llvm-resources.tar` (28 MiB).
[`prepare-staging.mjs`](../scripts/prepare-staging.mjs) replaces them with
Brotli copies of 16.1 and 2.7 MiB. [`worker.mjs`](../staging/worker.mjs)
serves those copies under the original names, and the browser unpacks them.
If a compiler update no longer fits, the deploy stops and names the file.

## Secrets

The workflow needs two repository secrets:

- `CLOUDFLARE_ACCOUNT_ID`
- `CLOUDFLARE_API_TOKEN`, made from Cloudflare's "Edit Cloudflare Workers"
  template and limited to the `isaack.im` zone

The first deploy creates the DNS record and the certificate.

## Run it locally

Run `pnpm run wasm` first if the wasm files aren't built yet.

```sh
VITE_CRUMBS_ENABLED=false pnpm --dir client run build
node scripts/prepare-staging.mjs
pnpm exec wrangler dev --config staging/wrangler.jsonc --port 8791
E2E_BASE_URL=http://127.0.0.1:8791 pnpm exec playwright test -c e2e/release.config.ts
```

Run the last command in a second terminal.
