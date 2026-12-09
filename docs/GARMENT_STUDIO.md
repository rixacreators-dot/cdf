# RIXA Garment Studio — 2D & 3D Design Workspace

This document covers the architecture, configuration and operation of the student garment design workspace (`/student/designs`). It is the reference for enabling AI providers and for the future switch from local development storage to Cloudflare R2.

## 1. Workflow

```
Upload sketch ──► AI 2D conversion ──► 2D editing (manual + AI prompt) ──► Approve
     │                                                                        │
     └─ original kept forever, never overwritten                              ▼
                                         Export ◄── Versions ◄── 3D editing ◄── AI 3D generation
                                                              (materials + AI retexture, 360° viewer)
```

Every change creates a new `DesignVersion`. Versions are never modified in place. Restoring a version creates a new version that points at the old asset, so the history stays linear and auditable.

## 2. Code layout

| Area | Location |
| --- | --- |
| Prisma models | `prisma/schema.prisma` (`Design`, `DesignAsset`, `DesignVersion`, `ProcessingJob`, `FabricMaterial`, `FabricTexture`, `DesignMaterialAssignment`) |
| Migration (additive only, seeds 14 system fabrics) | `prisma/migrations/20261209000000_garment_design_workspace/` |
| Storage abstraction | `features/storage/` (`index.js` selects the adapter; `adapters/local-dev-adapter.js`, `adapters/r2-adapter.js`) |
| Upload tokens / file validation | `features/storage/upload-tokens.js`, `features/storage/file-inspection.js` |
| Design domain logic and ownership checks | `features/designs/design-service.js`, `features/designs/fabric-service.js` |
| AI providers | `features/ai/providers/openai-image-provider.js`, `features/ai/providers/meshy-provider.js`, `features/ai/registry.js` |
| Prompt construction | `features/ai/garment-prompts.js` |
| Async jobs | `features/jobs/job-service.js`, polled through `/api/jobs/[jobId]` |
| API routes | `app/api/designs/**`, `app/api/fabrics/**`, `app/api/assets/[assetId]`, `app/api/jobs/[jobId]`, `app/api/storage/local-upload` |
| UI | `components/designs/` (portfolio, dialogs) and `components/designs/workspace/` (2D editor, 3D viewer, fabrics, versions) |
| Viewer self-test | `/student/designs/viewer-test` with `public/test-fixtures/rixa-viewer-test-fixture.glb` (a torus knot, explicitly *not* a garment; regenerate with `node scripts/generate-viewer-fixture.mjs`) |

## 3. Environment variables

All are server-side only. None use the `NEXT_PUBLIC_` prefix and none are sent to the browser.

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL`, `AUTH_SECRET` | Yes (existing) | `AUTH_SECRET` also signs upload tokens (HMAC-SHA256, 15-minute TTL). |
| `STORAGE_PROVIDER` | No | `local` or `r2`. See section 4 for how it is resolved. |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME` | For R2 | Cloudflare R2 credentials. |
| `R2_REGION` | No | Defaults to `auto`. |
| `R2_ENDPOINT` | No | Defaults to `https://<R2_ACCOUNT_ID>.r2.cloudflarestorage.com`. Set it only for an EU-jurisdiction bucket (`https://<id>.eu.r2.cloudflarestorage.com`). |
| `AI_2D_PROVIDER` | No | Defaults to `openai`. |
| `OPENAI_API_KEY` | For 2D AI | Enables sketch → 2D conversion, AI 2D edits and AI fabric textures. |
| `OPENAI_IMAGE_MODEL` | No | Defaults to `gpt-image-2.6-sunburst`. |
| `OPENAI_IMAGE_QUALITY` | No | `low`, `medium` or `high` (default `high`). |
| `AI_3D_PROVIDER` | No | Defaults to `meshy`. |
| `MESHY_API_KEY` | For 3D AI | Enables image → 3D and 3D retexturing. |
| `MESHY_AI_MODEL` | No | Defaults to `latest`. |
| `MESHY_TEXTURE_MODEL` | No | Defaults to `meshy-7`. |

When a key is missing, the matching buttons are disabled in the UI and the API returns `503` with a clear message. No placeholder or mock output is ever produced.

## 4. Storage

### 4.1 Adapter selection (`features/storage/index.js`)

| Environment | Result |
| --- | --- |
| Local development (default) | `LocalDevStorageAdapter`, writing to `.local-storage/` (git-ignored). |
| `STORAGE_PROVIDER=r2` locally | R2, if credentials are present. |
| Vercel (`VERCEL` is set) | R2 only. If R2 is not configured, storage is reported as **unavailable**: uploads return `503`, and the My Designs page shows "Storage not configured" and disables upload. `STORAGE_PROVIDER=local` is refused on Vercel. |
| Other production hosts | R2, unless `STORAGE_PROVIDER=local` is set explicitly. |

The local adapter can never silently become the permanent store on Vercel, because the serverless filesystem is ephemeral.

### 4.2 Object keys

Every key is `students/{userId}/designs/{designId}/{folder}/{random}-{safe-name}.{ext}`, or `students/{userId}/fabrics/...` for fabric assets. Keys are validated by `assertSafeObjectKey`, which rejects `..`, absolute paths and unexpected characters. Upload completion checks that the token's user ID matches the session user and that the key carries the user's own prefix.

### 4.3 Upload flow

1. `POST /api/designs/uploads` with `{ purpose, fileName, contentType, size }`. This returns a signed upload token and a target URL.
2. `PUT` the bytes to the target: `/api/storage/local-upload?token=…` locally, or a presigned R2 URL (valid for 5 minutes) in production.
3. The token is sent to the consuming endpoint, for example `POST /api/designs`. The server then:
   - verifies the token;
   - reads the stored object;
   - checks the size and the magic bytes (PNG, JPEG or WebP; GLB header and mesh; JSON);
   - deletes the object and rejects the request if any check fails;
   - rejects a token that has already been used, with `409`.

### 4.4 Serving files

`GET /api/assets/{assetId}` checks ownership first; system fabric textures are public to signed-in users.
- Local storage: the file is streamed with `Cache-Control: private, max-age=300` and `X-Content-Type-Options: nosniff`.
- R2: the route returns a `302` to a presigned GET URL that is valid for a few minutes. Permanent public URLs are never issued, and the bucket must stay private.

## 5. Enabling Cloudflare R2 (future step — not active yet)

R2 is not required for development, and the code does not need any changes to switch to it.

1. **Create a bucket.** In Cloudflare dashboard → R2 → *Create bucket*, name it (for example `rixa-student-designs`) and choose location *Automatic*. Leave **Public access disabled**: do not enable `r2.dev` and do not attach a custom domain.
2. **Create an API token.** Go to R2 → *Manage R2 API Tokens* → *Create API token*:
   - Permission: **Object Read & Write**.
   - Scope: *Apply to specific buckets only*, selecting the bucket above.
   - TTL: as your policy requires.
   Copy the **Access Key ID** and **Secret Access Key**. The secret is shown only once.
3. **Find the Account ID.** It is shown in the R2 overview sidebar.
4. **Configure CORS on the bucket** (Settings → CORS policy). The browser uploads directly with `PUT`. It also loads images with `GET` from presigned URLs into the 2D editor canvas, which needs CORS so the canvas can export.

   ```json
   [
     {
       "AllowedOrigins": ["https://cdf-beta.vercel.app", "http://localhost:3000"],
       "AllowedMethods": ["GET", "PUT", "HEAD"],
       "AllowedHeaders": ["Content-Type"],
       "ExposeHeaders": ["ETag"],
       "MaxAgeSeconds": 3600
     }
   ]
   ```

   Add any custom production domain to `AllowedOrigins`.
5. **Set the Vercel environment variables** (Project → Settings → Environment Variables, for Production and Preview):

   ```
   STORAGE_PROVIDER=r2
   R2_ACCOUNT_ID=<account id>
   R2_ACCESS_KEY_ID=<access key id>
   R2_SECRET_ACCESS_KEY=<secret access key>
   R2_BUCKET_NAME=<bucket name>
   R2_REGION=auto
   # R2_ENDPOINT only if the bucket uses a jurisdiction (e.g. EU)
   ```

6. **Redeploy**, then open *My Designs*. The "Storage not configured" banner should be gone. Upload a sketch and confirm that the object appears under `students/<userId>/designs/...` in the bucket.
7. **Optional lifecycle rule:** abort incomplete multipart uploads after 1 day. Do **not** add expiry rules to `students/`, because originals must be kept.

Any files that were stored in `.local-storage/` during development are not migrated automatically. Those records remain tied to `storageProvider = LOCAL` and return `503` on Vercel.

## 6. AI providers

### 6.1 OpenAI (2D)

- Endpoint: `POST https://api.openai.com/v1/images/edits` (JSON body with `images[].image_url` as a data URI).
- Used for:
  - sketch → clean 2D technical design (front view, or an inferred back view that is labelled as an assumption);
  - prompt-based 2D edits;
  - fabric texture generation from a swatch.
- Some image models require **organisation verification** in the OpenAI dashboard (Settings → Organization → General). If calls fail with a verification error, complete that step first.
- Each request sends a `safety_identifier` derived from a hash of the student ID. No personal data is sent.

### 6.2 Meshy (3D)

- `POST https://api.meshy.ai/openapi/v2/image-to-3d` and `POST /openapi/v2/retexture`, polled through `GET /openapi/v2/tasks/{id}`.
- Meshy API **v2** is used because v1 is scheduled to shut down on 2027-03-15.
- Output URLs expire after about 3 days, so the GLB is downloaded, validated and copied into storage as soon as the task succeeds.
- Meshy charges credits per task. Make sure the account has an API plan with credits.
- **Retexture changes appearance only.** The UI warns that geometry is not changed, and the version metadata records `geometryChanged: false`.

### 6.3 Jobs and limits

- 2D jobs run in the background through `after()` (route `maxDuration` 300 s, which Vercel Hobby allows with Fluid compute). A 2D job still running after 8 minutes is marked failed.
- 3D jobs are advanced each time the client polls. Finalisation is claimed atomically (`RUNNING → FINALIZING`), so it runs only once.
- Per student:
  - image jobs: 30 per hour, 2 concurrent;
  - 3D jobs: 6 per hour, 2 concurrent;
  - one active job per design.
- Provider error messages are passed through `redactSecrets()` before they are stored or shown.

### 6.4 Adding another provider

Implement the same function surface in `features/ai/providers/`:
- image providers: `editImage`;
- 3D providers: `createImageTo3dTask`, `createRetextureTask`, `getTask`, `downloadModel`.

Then register it in `features/ai/registry.js` and select it with `AI_2D_PROVIDER` or `AI_3D_PROVIDER`.

## 7. Fabric library

- 14 system fabrics are seeded (cotton, silk, denim, linen, wool, polyester, satin, chiffon, velvet, leather, jersey knit, rayon, nylon, blend).
- Physical properties (GSM, thickness, stretch, drape, shrinkage and so on) are **null** and displayed as **"Not measured"**. No measurements were invented.
- `renderPreset` stores only visual settings (roughness, sheen, weave pattern) used by the 3D viewer.
- Students can add their own fabrics, marked *Not measured* or *Supplier-stated*, with swatches and texture maps. Their fabrics are private to them.

## 8. Data governance

- Originals are stored once and never overwritten. Edits and AI output are always new assets.
- `Design.trainingConsent` defaults to **false**. Nothing in the codebase trains on student uploads. The flag only records consent for possible future use.
- Deleting a design removes its database rows and every stored object under that design.
- External datasets:
  - **Deep Fashion3D:** access requires a request form, and commercial use has not been confirmed. Do not use it in production without written permission.
  - **FabricDiffusion:** the README states an X11-style licence for the code. The repository LICENSE file and the model checkpoint licences must be checked before any use.
  - Neither dataset is used by this implementation.

## 9. Known limitations

- Automatic garment analysis (classifying garment type and parts from a sketch) is **not implemented**. Students choose the category themselves.
- The 2D editor and 3D viewer were verified by build and API tests. Their interactive behaviour must still be checked manually in a browser with real assets.
- AI output quality depends on the provider. Results are always shown for review (Keep / Revert) before they are used.
- Back views and 3D shapes are inferred by AI and are labelled as such. They are not measured patterns.

## 10. Operations checklist

- [ ] Run `npx prisma migrate deploy`. The Vercel build does this automatically through `scripts/build-app.mjs`. The migration is additive only.
- [ ] Set `OPENAI_API_KEY` and complete organisation verification if it is required.
- [ ] Set `MESHY_API_KEY` and make sure the account has credits.
- [ ] Configure R2 (section 5) before students rely on the workspace in production.
- [ ] Open `/student/designs/viewer-test` once in production to confirm WebGL rendering.
