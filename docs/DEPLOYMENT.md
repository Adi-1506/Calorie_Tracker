# Deployment (manual steps)

Manus can't be connected to this project, so build and deploy are done by hand. Everything below works on free tiers.

## One-time setup
1. Create a free account at https://vercel.com and sign in with GitHub.
2. **Add New → Project**, import `Adi-1506/Calorie_Tracker`. Vercel detects Next.js automatically.
3. Under **Settings → Environment Variables**, configure Supabase, Turnstile, IP hashing and health data encryption using `.env.example`. Set separate values for **Preview** and **Production**. Keep Gemini variables out of both environments and never commit `.env` files.
4. Under **Settings → Git**, keep `main` as the production branch. Every pull request gets its own preview URL.
5. On GitHub, **Settings → Branches → Add rule** for `main`: require a pull request, require status checks (CI, CodeQL) to pass, and require signed commits (item 44).

## Every change
1. Code lands as a pull request.
2. Review the diff and the Vercel preview link; CI and security scans must be green.
3. Merge. Vercel deploys `main` to production automatically.

## Rolling back
Vercel → **Deployments** → pick the last good deployment → **Promote to Production**.

## Public beta smoke test

Run this on a deployed build before sharing the beta link. Use two disposable accounts with inboxes you control and synthetic food, weight and photo data.

1. Verify Coach and meal photo recognition are absent after signing in. Confirm same-origin requests to both AI endpoints return 503 even for an account that previously granted consent. Confirm ordinary progress photo uploads still work.
2. Sign up and confirm both accounts by email. Use password reset for one account, check that the email returns to the correct site, then sign in with the new password.
3. From the first account, log a meal, weight and measurement and upload a test progress photo. Sign in as the second account in a separate browser profile. Confirm the first account's records are absent from its dashboard and exports, and the first account's photo URL returns 404.
4. Export CSV and PDF from the first account. Verify the CSV contains the expected logs and the PDF shows the expected 30-day summary.
5. Delete the first account through Settings. Verify its credentials no longer work and its folder is empty in the private `progress-photos` bucket. Confirm the second account can still sign in and access its own records, then delete that test account too.
6. Verify the public contact address is monitored. Record the tested deployment and results in the release pull request before sharing the beta link.

## Not covered by Vercel
- **Native mobile app (item 40):** packaging with Capacitor and store submission are done manually with Xcode / Android Studio.
- **WAF, DNS records, email auth (item 46):** configure in Cloudflare (or your DNS provider) once a custom domain exists.
