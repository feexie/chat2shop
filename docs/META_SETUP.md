# Meta setup: WhatsApp, Instagram and Messenger

One Meta app receives all three channels through one webhook:

**Callback URL:** `https://chat2shop-api.vercel.app/webhooks/meta`

The code is `api/app/channels/meta_webhook.py`. It answers Meta's verification request and checks the `X-Hub-Signature-256` signature on every event.

Checked against Meta's docs on 13 Dec 2026 (Graph API **v27.0**, the latest then):

- Webhooks: https://developers.facebook.com/docs/graph-api/webhooks/getting-started
- WhatsApp: https://developers.facebook.com/docs/whatsapp/cloud-api/guides/set-up-webhooks
- Messenger: https://developers.facebook.com/docs/messenger-platform/webhooks
- Instagram: https://developers.facebook.com/docs/instagram-platform/webhooks

Meta changes its dashboard often. If a menu name below differs, follow the doc page linked in that step.

## 1. Create the Meta app

1. Go to https://developers.facebook.com, sign in with your Facebook account and register as a developer if asked.
2. **My Apps → Create app.** Choose the use case for business messaging, and link (or create) your **Business portfolio** (Meta Business Manager).
3. Name it `Chat2Shop` and add your contact email.
4. Open **App settings → Basic**. You need two values from there:
   - **App ID**. Not secret; it goes in `.env` as `META_APP_ID`.
   - **App secret** (click Show). It goes in `META_APP_SECRET`. Treat it like a password: never in chat, screenshots or Git.
5. Make your **verify token**. It's any long random string you invent; Meta just sends it back to us. In PowerShell:

   ```powershell
   [guid]::NewGuid().ToString("N") + [guid]::NewGuid().ToString("N")
   ```

   Keep it for `META_VERIFY_TOKEN` and for the Meta webhook form below.

## 2. Put the two secrets on the API (Vercel)

Vercel → project **chat2shop-api** → Settings → Environment Variables. Add both as **Secret**, Production:

| Name | Value |
| --- | --- |
| `META_APP_SECRET` | the App secret from step 1.4 |
| `META_VERIFY_TOKEN` | the token from step 1.5 |

Then **Deployments → ⋯ → Redeploy** the latest production deployment. Until both are set, `/webhooks/meta` answers `503` (not configured). Also put them in `api/.env` for local runs.

Quick check after the redeploy. Use your real token, and run it in MSYS2 or Git Bash, where `curl` is the real curl. In PowerShell use `curl.exe`:

```
curl "https://chat2shop-api.vercel.app/webhooks/meta?hub.mode=subscribe&hub.verify_token=YOUR_TOKEN&hub.challenge=12345"
```

It should print `12345`. With a wrong token you get `Forbidden` (403).

## 3. WhatsApp (Cloud API)

1. In the app, add the **WhatsApp** product. Meta gives you a **test phone number** and a temporary access token on the **API Setup** page.
   - The temporary token is short-lived and is for development only.
   - Put the token in `WHATSAPP_ACCESS_TOKEN` and the test number's **Phone number ID** in `WHATSAPP_PHONE_NUMBER_ID`.
2. On **API Setup**, add your own WhatsApp number as a **recipient**. The test number can only message numbers you add there.
3. **WhatsApp → Configuration → Webhook → Edit:**
   - Callback URL: the URL at the top of this page.
   - Verify token: your `META_VERIFY_TOKEN`.
   - Click **Verify and save**. Meta calls our `GET`, and it must succeed. This is A-02's acceptance check.
4. Still on Configuration, under **Webhook fields**, subscribe to **`messages`**.
5. **Subscribe the WhatsApp Business Account (WABA) to the app.** If the app is published, the callback is verified and `messages` is subscribed but real messages still never arrive, the WABA is probably not subscribed to the app. Check with `GET /<WABA_ID>/subscribed_apps` (the app should be listed). If it is missing, run `POST /<WABA_ID>/subscribed_apps` with a System User token that has `whatsapp_business_management` on that WABA. Also check `GET /<PHONE_NUMBER_ID>?fields=webhook_configuration`: an override callback set there takes the place of the app-level callback URL.
   - Docs: https://developers.facebook.com/docs/graph-api/reference/whats-app-business-account/subscribed_apps/ and https://developers.facebook.com/docs/whatsapp/embedded-signup/webhooks/override
6. Test: send "hi" from your phone to the test number. In Vercel → chat2shop-api → Logs you should see a `meta_event_received` line with `"object": "whatsapp_business_account"`. It shows counts only, never the message.

What we receive: `object` = `whatsapp_business_account`, with messages under `entry[].changes[].value.messages`.
- Meta retries failed deliveries for up to 7 days and may send duplicates. A-03 ignores duplicates by message id.
- Note from the docs: `from`/`wa_id` may be missing for users who set a WhatsApp username. A-03 must handle that.

Vendors' own numbers come later (O-03, WhatsApp coexistence), so a vendor can keep using the WhatsApp Business app on the same number.

## 4. Messenger (Facebook Page)

1. Add the **Messenger** product. In its settings, connect a Facebook Page you manage (use a test Page), and generate a Page access token.
2. **Webhooks:** same Callback URL and verify token, then subscribe the Page to **`messages`** and **`messaging_postbacks`**.
   - Meta's docs also allow it by API: `POST /<PAGE_ID>/subscribed_apps?subscribed_fields=messages` with the Page token.
   - That needs the `pages_messaging` and `pages_manage_metadata` permissions.
3. Test: message the Page from your Facebook account. The log shows `"object": "page"`.

Meta's rules for Messenger:
- Answer with 200 within 5 seconds. We do; storing comes in A-03.
- After 15 minutes of failed deliveries Meta sends an alert. After 1 hour of failures it disables the webhook and unsubscribes the app, so watch the logs.
- Events may arrive out of order; use their `timestamp`.

## 5. Instagram (professional account)

1. The Instagram account must be a **professional** account (Business or Creator), linked to the Facebook Page.
2. Add **Instagram** messaging to the app. Use the same Callback URL and verify token, and subscribe to **`messages`** (plus `messaging_postbacks` if offered).
3. Turn on the account's subscription. Meta's docs do this with `POST https://graph.facebook.com/v27.0/<INSTAGRAM_ACCOUNT_ID>/subscribed_apps` and `subscribed_fields=messages`, using the token type that matches the login setup you chose.
4. Permissions: `instagram_business_manage_messages` (Instagram Login) or `instagram_manage_messages` (Facebook Login).
5. In Instagram's app settings, allow access to messages ("Connected tools" / "Allow access to messages"). Then send a DM from another account and check the log.

Signing and verification are the same as the other two channels (`X-Hub-Signature-256`, `hub.challenge`).

To check during A-03: the exact `object` value for Instagram messaging events. The pages read on 13 Dec 2026 don't state it. Our webhook accepts any value and logs a warning for unknown ones, so nothing breaks either way.

## 6. Test users while the app is in development

In development mode, only people with a role on the app (admin, developer, tester) can message it on Messenger and Instagram. Add your test accounts under **App roles → Roles**. For WhatsApp, the recipient list from step 3.2 controls who can receive messages.

## 7. Business verification and app review (before real vendors)

- **Business verification** (Business Manager → Security Centre): needs your business documents. Start early, because it can take days.
- **App review:** to use these permissions on vendors' accounts, which aren't on your app's role list, the app needs **Advanced Access**. That comes through App Review, with a screencast of each permission in use and a privacy policy URL. Permissions to request:
  - `whatsapp_business_messaging` (and `whatsapp_business_management`)
  - `pages_messaging`
  - `pages_manage_metadata`
  - `instagram_business_manage_messages` (or `instagram_manage_messages`)
- Then switch the app to **Live** mode.
- If Instagram and Messenger review runs late, the PRD's open question applies: start the pilot on WhatsApp only.

## 8. Signature rule (for developers)

- Meta signs each event body with the App secret: `X-Hub-Signature-256: sha256=<HMAC-SHA256 hex>`.
- We hash the **raw bytes exactly as received**. Meta signs the escaped-unicode form it sends, so re-encoded JSON would not match.
- A missing or wrong signature gets **401** and is never processed.
- Payloads hold buyers' messages and phone numbers. Never log them (NDPA): log counts and ids only.

## 9. Sending messages (A-04)

The code is `api/app/channels/send.py`. Checked against Meta's docs on 13 Dec 2026 (Graph API v27.0):

- WhatsApp: https://developers.facebook.com/docs/whatsapp/cloud-api/reference/messages and https://developers.facebook.com/docs/whatsapp/access-tokens
- Messenger: https://developers.facebook.com/docs/messenger-platform/send-messages/
- Instagram: https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/messaging-api

### Tokens (Vercel → chat2shop-api → Settings → Environment Variables, Production)

| Variable | Token | Permissions |
| --- | --- | --- |
| `WHATSAPP_ACCESS_TOKEN` | **System User token** (Business settings → Users → System users → Add, Admin; Assign assets → your app with "Manage app", and the WhatsApp account; Generate token, pick the app, choose the longest expiry offered) | `whatsapp_business_messaging`, `whatsapp_business_management`, `business_management` |
| `META_PAGE_ACCESS_TOKEN` | Page access token for your test Page (Messenger settings → Generate token) | `pages_messaging` |
| `INSTAGRAM_ACCESS_TOKEN` | Instagram User access token (Instagram API with Instagram Login; app dashboard → Instagram → API setup → Generate token) | `instagram_business_basic`, `instagram_business_manage_messages` |

- The **temporary token** on WhatsApp → API Setup works for a quick test, but Meta says user tokens expire within hours. A send with an expired token is recorded as failed with `meta_190`. Use the System User token for anything that must keep working.
- After changing a variable, redeploy the API (Deployments → ⋯ → Redeploy) so it is read.
- These are pilot tokens: one per channel. When vendors connect their own accounts (O-03), each vendor's tokens go to Supabase Vault instead.

### The 24-hour rule

A business can send a free-form message (text or image) only within **24 hours of the buyer's last message**. Each new buyer message restarts the 24 hours.
- **WhatsApp:** after 24 hours only pre-approved **template** messages are allowed. Anything else gets error **131047**.
- **Messenger and Instagram:** after 24 hours only **tagged** messages are allowed (for example the Human Agent tag, up to 7 days, for a real person replying).

The API checks the window before calling Meta. A late message is stored as `failed` with `send_error = outside_24h_window` and never sent. We have no templates or tags yet.

So for a live test, **message the shop from your test account first**, then send within 24 hours.

### Live test (A-04 acceptance)

1. Message the shop's test number, Page or Instagram account from your own account.
2. In Supabase → Table Editor → `conversations`, copy that conversation's `id` and `vendor_id`.
3. In `api/` with `api/.env` holding the Supabase keys and the token (MSYS2; in PowerShell use `.venv\Scripts\python`):
   `.venv/Scripts/python -m app.send_test VENDOR_ID CONVERSATION_ID --text "Test from Chat2Shop"`
   Expect `sent: message <id>`. Then try an image: `--image https://feexie.github.io/chat2shop/assets/icon-1024.png --caption "Test"`.
4. Check: the message arrives on your phone; `messages` has a row with direction `out`, status `sent`; `usage_counters` shows `messages_out` 1 more for this month and channel.
