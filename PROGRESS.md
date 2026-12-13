## Date and task
2026-12-14: A-04 Send adapters: live WhatsApp send

## Done
- WhatsApp works both ways. Buyer messages arrive (confirmed by Yusuf), and a live reply was sent from Chat2Shop.
- Inbound fix: Chat2Shop was not subscribed to the WhatsApp Business Account. `POST /{WABA_ID}/subscribed_apps` fixed it.
- Live send checked in the database:
  - the script printed `sent`
  - the message is stored as `sent` with Meta's message id (`wamid...`) and no error
  - `usage_counters` for WhatsApp, December 2026, went from no row to 1
- A-04 is ticked, as Yusuf asked, with a follow-up note for the channels not tested yet.

## Files changed
- `docs/META_SETUP.md`: new WhatsApp step 5 on `subscribed_apps` and `webhook_configuration`; the test step is now step 6.
- `docs/ROADMAP.md`: A-04 ticked, with its status and open follow-up.
- `PROGRESS.md`: this report.

## How to test
- Check that "Test from Chat2Shop" arrived on your WhatsApp.
- To send another, from `api/` with the virtual environment active: `python -m app.send_test VENDOR_ID CONVERSATION_ID --text "Test from Chat2Shop"`. Your last message to the shop must be less than 24 hours old.

## Not done or broken
- A-04's acceptance criterion also names Instagram and Messenger. Neither has had a live send: their tokens are not in `api/.env`.
- No live image (product card) send yet on any channel.
- `sent` means Meta accepted the message. Arrival on the phone is for Yusuf to confirm.

## Decisions needed
- When to do the Instagram and Messenger live sends. They should be done before any pilot vendor uses those channels.

## Suggested next task
A-05 Voice notes
