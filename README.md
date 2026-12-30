# @supportmailapp/shared

Shared TypeScript for the SupportMail Discord bot ecosystem. Published as a tarball on each GitHub release, ESM-only, built with [tsdown](https://tsdown.dev). Supersedes the old `sm-types` git submodule over time.

## Exports

Subpath exports, one per tier:

| Import                            | Holds                                                                                                                                             |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@supportmailapp/shared/types`    | Pure types + enums. Zero deps — safe anywhere (browser, CF Workers, Bun, Node).                                                                   |
| `@supportmailapp/shared/protocol` | `sm-manager` status WebSocket types + guards (`isSnapshot`, `isDelta`, `isRemoval`). Mirrors the Go wire types. The op-code contract itself lives in [`PROTOCOL.md`](PROTOCOL.md) (canonical copy, shipped in the package). |
| `@supportmailapp/shared/utils`    | Pure portable helpers. Zero env/crypto/IO.                                                                                                        |
| `@supportmailapp/shared/models`   | Mongoose schema **factories** (not ready-made models). **Server-only** (Node/Bun): uses `node:crypto` and `node:fs`. See below.                   |
| `@supportmailapp/shared/signing`  | Signed requests with replay protection over Web Crypto. Portable (browser, CF Workers, Bun, Node). See below.                                     |

## Models: factory boundary

The `/models` tier exports schema _builders_, never registered models — because env-specific crypto (`v2`: Bun `process.env.DB_ENCRYPTION_KEY`; `dashboard`: SvelteKit `$env/static/private`) and the per-process model singleton guard must live in the consuming app. `mongoose` is a `peerDependency` so the app's single instance is used.

Currently holds only `makeUserTokenSchema` (needs injected crypto). Pure schemas (guild, report, tag, …) stay duplicated per app for now.

```ts
import mongoose from "mongoose";
import { makeUserTokenSchema } from "@supportmailapp/shared/models";

// encrypt/decrypt resolved from the app's own env — see each app's userTokens.ts
const schema = makeUserTokenSchema({ encrypt, decrypt });

const { models } = mongoose;
export const UserToken = models.UserToken
  ? mongoose.model("UserToken")
  : mongoose.model("UserToken", schema, "userTokens");
```

## Signing

`signRequest` returns the headers `X-Appeals-Timestamp`, `X-Appeals-Nonce` and `X-Appeals-Signature`. `verifyRequest` accepts a timestamp within 30 seconds and calls `claimNonce` only for a valid signature. The store behind `claimNonce` must insert atomically and keep the nonce until `expiresAt` (Unix ms). `path` is signed as passed: both sides must use the same string. The signature does not cover a query string when callers sign only the pathname (as the example does), so signed endpoints must not take query parameters unless both sides include the query in `path`. Keys are base64 DER (PKCS#8 private, SPKI public).

```ts
import { importVerifyKey, verifyRequest } from "@supportmailapp/shared/signing";

const key = await importVerifyKey(env.APPEALS_PUBLIC_KEY);
const body = await request.text();
const path = new URL(request.url).pathname;
const signed = { method: request.method, path, body, headers: request.headers };
const result = await verifyRequest(key, signed, claimNonce);
```

## Installation

No registry and no token: depend on the tarball of a [release](https://github.com/supportmailapp/shared/releases) by URL (pnpm, npm and Bun).

```json
"@supportmailapp/shared": "https://github.com/supportmailapp/shared/releases/download/v0.9.0/supportmailapp-shared-0.9.0.tgz"
```

To update, change the version in **both** places of the URL and install again. Version ranges and `outdated` checks do not work with URLs.

Versions up to 0.8.0 are also on GitHub Packages, which needs a `read:packages` token. Newer versions are not published there.

## Development

```bash
pnpm build       # tsdown → dist/ (ESM + .d.ts; also regenerates the exports map)
pnpm dev         # watch
pnpm typecheck
pnpm format
```

## Publishing

GitHub Actions (`.github/workflows/release.yml`) builds the package and attaches `supportmailapp-shared-<version>.tgz` to the release.

Bump `version` in the commit you tag, then create the GitHub release `v<version>`. The run fails if tag and version differ. Never replace a published tarball: consumers' lockfiles hold its hash. Release a new version instead.
