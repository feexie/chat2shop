# Progress report

## Date and task
12 December 2026. D-11 Deploy: waiting on the live URL. A-06a Delivery fee: your decision on a null fee recorded.

## Done
- **A-06a decision recorded.** If a vendor has no delivery fee set (null), the agent doesn't guess a fee. It hands off to the vendor (`handoff_to_vendor`).
  - Written into the A-06a task and its acceptance check in `docs/ROADMAP.md`.
  - Also in the money rule in `docs/AGENT_SPEC.md` section 3.
- **D-11 checked, not ticked.** Your message had the placeholder `<your link>` instead of the real URL, so I looked in Vercel (yusuf's projects team, in your Chrome):
  - The `chat2shop` project exists, but its Overview says "No Production Deployment" and "Connect Git".
  - The projects list shows deployments only for gridintel and my-portfolio-tracker.
  - So either the deploy is under another Vercel account or team, or the import was created without its first deploy.
  - I haven't added a URL to `README.md` or ticked D-11.

## Files changed
- `docs/ROADMAP.md`: A-06a now says a null fee means hand-off to the vendor; acceptance check covers it.
- `docs/AGENT_SPEC.md`: null delivery fee means `handoff_to_vendor`, never a guess.
- `PROGRESS.md`: this report.

## How to test
1. Read A-06a in `docs/ROADMAP.md` and section 3 of `docs/AGENT_SPEC.md`. Both say a null fee means hand-off.
2. For D-11, send me the live URL, the address you signed in at on your phone. If it's under another Vercel team or account, say which.
   - If the `chat2shop` project on yusuf's projects team really has no deployment, open it, click **Connect Git**, choose `feexie/chat2shop`, and deploy `main`.
   - Its Root Directory must be `web` and both `NEXT_PUBLIC_SUPABASE_*` variables must be set.

## Not done or broken
- **D-11 is not ticked,** and `README.md` has no production URL yet: I couldn't find a deployment to check.
- D-10a is still deferred (no sending domain).

## Decisions needed
- The D-11 live URL (and which Vercel team or account it's under).
- Monthly price to test in the pilot (₦5,000 is the working figure). Still open.

## Suggested next task
Finish D-11 Deploy: add the URL to `README.md`, check it, tick it. Then Gate 1: you add 10 real products and set a Friday deal on the live dashboard.
