# Deployment - MedPlatform

This project deploys as one Railway service:

- `backend/server.js` serves the API under `/api`.
- The Docker build compiles the React app into `frontend/build`.
- The backend serves the compiled React app from the same public Railway URL.
- The multi-stage Docker image uses Node.js 22 and runs as the unprivileged `node` user.
- Only public Firebase web configuration is supplied to the frontend build. Server credentials are runtime variables.

## Existing Railway Target

- GitHub: `mohamedafdailat/my-med-platform-2025`, branch `main`.
- Project: `happy-forgiveness` (`c09e9625-3b44-46fc-8f51-968af4fdeb21`).
- Environment: `production` (`72ae5847-f479-4fef-839c-d817655393b7`).
- Service: `my-med-platform-2025` (`a15226ef-835b-4f2c-a074-5de18f7ddf4d`).
- Public URL: https://my-med-platform.up.railway.app
- Repository root: `/`; Dockerfile: `/Dockerfile`.
- Start command: `node backend/server.js`.
- Health check: `/health`, timeout 120 seconds.

The service is connected to GitHub. Merge a reviewed pull request into `main` to deploy.

## 1. Security Before Push

Keep these files out of Git and Docker images:

- `.env`, `.env.*`
- `backend/.env`, `frontend/.env`, `chatbot-server/.env`
- `*.bak`, `*.bak*`
- `serviceAccountKey.json`
- `frontend/build`, `backend/build`, `dist`
- `repo_tree.txt`, `Docs de tests/`

Important: older Git history contained Firebase and env backup files. Treat every key that was ever committed as exposed. Rotate the Firebase service account key, Groq key, xAI/OpenAI keys, and any other provider token before production use.

## 2. Verify Locally

Run:

```bash
node --check backend/server.js
npm --prefix frontend run build
git status --ignored --short
```

Confirm real environment files show as ignored and are not staged.

## 3. Verify and Merge on GitHub

Keep the repository private. Open a pull request from a feature branch and wait for the `Build and tests` check in [Verify application](../.github/workflows/verify.yml). The check compiles React using a demo configuration and runs frontend unit tests and backend integration tests against isolated Firebase emulators. Require this check in the branch protection settings for `main` so that Railway receives verified changes.

Enable **Wait for CI** in the production Railway service settings to gate automatic deployments on the workflow run for the final commit on `main`. [Railway GitHub autodeploy documentation](https://docs.railway.com/deployments/github-autodeploys)

## 4. Deploy On Railway

1. Open the existing Railway service above.
2. Deploy from the repository root.
3. Let Railway use the root `Dockerfile`.
4. Add the environment variables below.
5. Deploy and open the generated Railway URL.

Railway injects `PORT`; do not hardcode it.

## 5. Railway Variables

Runtime variables:

```bash
NODE_ENV=production
GROQ_API_KEY=
GROQ_CHAT_MODEL=openai/gpt-oss-20b
XAI_API_KEY=
XAI_API_KEY_2=
XAI_CHAT_MODEL=grok-3-mini
FIREBASE_SERVICE_ACCOUNT_BASE64=
FIREBASE_STORAGE_BUCKET=
FIREBASE_DATABASE_URL=
FRONTEND_URL=https://your-app.up.railway.app
CORS_ORIGIN=https://your-app.up.railway.app
```

Prefer `FIREBASE_SERVICE_ACCOUNT_BASE64` for Railway. Encode the full Firebase service-account JSON as base64 and paste the result as one line.

Use the existing `backend/serviceAccountKey.json` only as the local source for this value; never commit or upload that file in the Docker build context. When using the CLI, pass secret values through `railway variable set KEY --stdin --skip-deploys`, not command-line arguments, and do not print variable-list output. Apply all required variables before triggering a deployment.

React build-time variables:

```bash
REACT_APP_FIREBASE_API_KEY=
REACT_APP_FIREBASE_AUTH_DOMAIN=
REACT_APP_FIREBASE_PROJECT_ID=
REACT_APP_FIREBASE_STORAGE_BUCKET=
REACT_APP_FIREBASE_MESSAGING_SENDER_ID=
REACT_APP_FIREBASE_APP_ID=
REACT_APP_FIREBASE_MEASUREMENT_ID=
```

The Dockerfile declares these public variables with `ARG`, as required by [Railway's Dockerfile build documentation](https://docs.railway.com/builds/dockerfiles). It fails the build if required Firebase configuration is missing. Changes to these variables require a new build.

For the one-service Railway deployment, do not set `REACT_APP_BACKEND_URL`, `REACT_APP_API_URL`, or `REACT_APP_CHATBOT_URL`. The frontend calls same-origin `/api`. Local `.env` files retain their localhost values and are excluded from the image.

## 6. Firebase Configuration

After Railway provides the public URL:

1. Add the Railway domain to Firebase Authentication authorized domains.
2. Confirm Firestore and Storage production rules are applied.
3. Confirm the Firebase service account used by Railway has the required permissions.

The domain `my-med-platform.up.railway.app` is authorized in the existing Firebase project. Existing authorized domains are preserved.

## 7. Production Checks

After deployment:

```bash
curl https://my-med-platform.up.railway.app/health
curl https://my-med-platform.up.railway.app/api/health
```

Then test:

- Home page and route refreshes.
- Register, login, logout, and protected pages.
- Dashboard, courses, videos, flashcards, quiz flows.
- Firebase reads and writes.
- DocBuddy chatbot through `/api/ai/chat`.
- Railway logs for Firebase parsing, CORS, CSP, and AI provider errors.

Run the signed-in checks in a Railway staging service connected to a separate Firebase project before publishing significant changes to `main`. With fictional test accounts, verify that an eligible student can open a published course, read its protected PDF, submit a quiz and see the resulting score. Verify that students outside the course's semester or without course access cannot open it. Check that drafts and courses under review appear in the admin editor and stay hidden in the student library. Check both French and Arabic on mobile.

The public health URLs confirm that Express is responding. Use the signed-in checks above to verify end-to-end availability following a release.

## 8. Rollback

Use Railway deployment history to roll back the application to a compatible successful deployment. A code rollback does not restore Firestore data, Auth accounts, Storage metadata, or Firebase rules. After the access migration, do not restore the old broad read rules merely to make an old frontend work; use the encrypted migration backup and a coordinated recovery.

Keep a backup schedule for Firestore, Auth and protected Storage files, and record the deployed Firebase rules and indexes with each release. Test a restoration in an isolated Firebase project before a migration. Check that users can sign in, relationships by user or course ID still resolve, and course files remain private.

## 9. Profile and content access changes

The access implementation introduces private generated content, a single administrator, locked student semesters, individual quiz results and short-lived media links. Its data model and coordinated migration requirements are documented in [CONTENT_ACCESS.md](CONTENT_ACCESS.md). Local verification is documented in [tests/README.md](../tests/README.md).

The Firebase rules and existing data need a coordinated rollout with the application. Prepare the account retention list and encrypted backup before deploying. `firebase.local.json` is only for the isolated demo emulators; `firebase.production.json` references the production rule sources and query index definitions. Always specify the intended Firebase project explicitly. The required list queries must be checked against the live indexes before activation.

The retained admin needs both `role: admin` and `adminAccessVersion: 1` claims. The test student's unlimited entitlement is a server claim, never a browser-editable profile field. On initial authentication the app refreshes claims; users should reconnect after an access migration. Semester changes do not require changing a password.

## 10. Course catalogue and progress

Before deploying, check whether any current paid profile uses a future ISO string in `subscription.endDate`. Convert those dates to Firestore timestamps in `subscription.validUntil` before enforcing the new rules. Keep a copy of the active rules and record the current Railway deployment.

Compile the new Firestore rules, deploy the application, then publish the compiled rules as soon as the new Railway deployment is live. The new browser loads the course catalogue through the API. Older browser tabs should reload once the rules take effect. Begin using the editorial workflow and tracking course progress after the new rules are active.
