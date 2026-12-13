# Progress report

## Date and task
13 December 2026. A-02 Meta webhook, continued: the build-skip step now builds redeploys of the same commit, and the API is running with your Meta secrets. **Paused here until you've done Meta's Verify and save.**

## Done
- **Redeploys build again.** The build-skip command in `web/vercel.json` and `api/vercel.json` now builds when:
  - there's no previous deploy, or
  - the previous deployed commit is the one being built (a dashboard **Redeploy**, for example after changing a secret), or
  - the project's folder changed, or
  - git can't compare (commit too old for Vercel's shallow clone).
  It skips only when the commit is new and the folder is unchanged.
- **How the commit is compared:** I check against `git rev-parse HEAD` rather than `VERCEL_GIT_COMMIT_SHA`. The Vercel docs I read only confirm `VERCEL_GIT_PREVIOUS_SHA` inside this step. If the other variable were empty there, redeploys would still be skipped; `git rev-parse HEAD` always works in the clone.
- **All five cases tested** locally in a throwaway repo: redeploy builds, other-folder change skips, own-folder change builds, first deploy builds, unknown commit builds.
- **The API rebuilt with your Meta secrets.** Checked on https://chat2shop-api.vercel.app just now:
  - `/webhooks/meta` with a wrong verify token gives **403 Forbidden**. It no longer says "not configured", so `META_VERIFY_TOKEN` is loaded.
  - `POST /webhooks/meta` with a bad signature gives **401** `invalid_signature`, so `META_APP_SECRET` is loaded.
  - `/health` is ok and the dashboard still loads. Both projects built commit `d2fe3d0`.
- **Checks:** `pytest` passes 43 tests. The config test now also checks the redeploy rule.

## Files changed
- `web/vercel.json`, `api/vercel.json`: new build-skip command.
- `api/tests/test_deploy_config.py`: checks that a redeploy of the same commit builds.
- `docs/ARCHITECTURE.md`, `api/README.md`: build rule wording.
- `PROGRESS.md`: this report.

## How to test
1. **Verify and save (finishes A-02):**
   - In Meta → WhatsApp → Configuration → Webhook, enter the callback URL `https://chat2shop-api.vercel.app/webhooks/meta` and your verify token.
   - Click **Verify and save**. It should succeed.
   - Then subscribe to the `messages` field (`docs/META_SETUP.md` section 3).
2. **Your own check of the token** (MSYS2 or Git Bash; in PowerShell use `curl.exe`):
   - Run `curl "https://chat2shop-api.vercel.app/webhooks/meta?hub.mode=subscribe&hub.verify_token=YOUR_TOKEN&hub.challenge=12345"`.
   - It should print `12345`.
3. **Redeploy rule:** Vercel → chat2shop-api → Deployments → ⋯ → Redeploy on the latest one. It should build, not be cancelled.

## Not done or broken
- **A-02 isn't ticked.** Its first check is Meta's own verification, which is your step 1. I've stopped here as you asked.
- **The redeploy rule wasn't tested on Vercel itself.** That needs a Redeploy click in the dashboard (step 3). The local test covers the same logic, and the push build showed the step runs fine on Vercel.
- D-10a still deferred (no sending domain).

## Decisions needed
- **Dashboard region (open from the last report):** move `web/` to Paris (`cdg1`) as well, next to Supabase?
- **Monthly price:** ₦5,000 is the working figure. It must cover at least Vercel Pro ($20 a month).

## Suggested next task
Tick A-02 after your Verify and save works, then A-03 Normalise and store messages.
