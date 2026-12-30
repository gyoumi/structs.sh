# Staging site

<https://staging.structs.isaack.im> shows the fork's latest `dev` with
CRUMBS turned off. Every push to `dev` deploys it through
[`staging.yml`](../.github/workflows/staging.yml). You can also start that
workflow by hand from the Actions tab.

This is the fork's own site. The main repo's staging deploy is separate and
is covered in [Moving to the main repo](move-to-upstream.md#3-staging).

## After deployment

The workflow marks the staging page with the commit SHA. After deployment
it waits for that revision at the public URL, then runs the
[release checks](../e2e/README.md#release-client) on desktop and phone
in Chromium. This exercises the deployed compiler and its compressed
assets from a fresh browser context.

If the revision never appears or a check fails, the workflow fails.
The site stays deployed. For a browser failure, download the Playwright
report from the workflow run to inspect the screenshot and trace.

To check the currently deployed site without deploying again, run
the following from the repo root with Playwright's Chromium installed.

```sh
E2E_BASE_URL=https://staging.structs.isaack.im pnpm exec playwright test -c e2e/release.config.ts
```

## How it is served

The site runs on Cloudflare Workers, set up in
[`staging/wrangler.jsonc`](../staging/wrangler.jsonc). Cloudflare serves the
built client directly.

Cloudflare rejects files over 25 MiB, and the debugger's C compiler is
`llvm.core.wasm` (72 MiB) plus `llvm-resources.tar`. The archive holds 28.3
MiB of headers and libraries, but the build keeps only what C programs can use
([`compilerFiles.ts`](../client/src/Services/debugger/wasm/compilerFiles.ts)),
which leaves 2.0 MiB. Cloudflare doesn't compress `.tar` files itself.
[`prepare-staging.mjs`](../scripts/prepare-staging.mjs) replaces both with
Brotli copies of 14.0 and 0.4 MiB. [`worker.mjs`](../staging/worker.mjs)
serves those copies under the original names, and the browser unpacks them.
If a compiler update no longer fits, the deploy stops and names the file.

The first compression takes a few minutes. Its results are kept in
`.cache/brotli`, which the workflow caches between deploys, so later runs
reuse them while the compiler is unchanged.

## Early download

Staging builds with `VITE_PREFETCH_COMPILER=true`. Once a page has loaded and
the browser is idle, it downloads the compiler at low priority into the HTTP
cache, so the debugger opens faster. It skips this when the browser's data
saver is on.

Chrome shares a download that is still running, so opening the debugger
partway through doesn't start again. A private window is the exception: its
cache refuses files this large, so the debugger downloads the compiler again.

## Secrets

The workflow needs two repository secrets:

- `CLOUDFLARE_ACCOUNT_ID`
- `CLOUDFLARE_API_TOKEN`, made from Cloudflare's "Edit Cloudflare Workers"
  template and limited to the `isaack.im` zone

The first deploy creates the DNS record and the certificate.

## Run it locally

Run `pnpm run wasm` first if the wasm files aren't built yet.

```sh
VITE_CRUMBS_ENABLED=false VITE_PREFETCH_COMPILER=true pnpm --dir client run build
node scripts/prepare-staging.mjs
pnpm exec wrangler dev --config staging/wrangler.jsonc --port 8791
E2E_BASE_URL=http://127.0.0.1:8791 pnpm exec playwright test -c e2e/release.config.ts
```

Run the last command in a second terminal.
