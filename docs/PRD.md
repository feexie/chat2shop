# Chat2Shop MVP: product requirements

Status: MVP for a 10-vendor pilot. Last updated: 12 December 2026 (added languages, co-pilot mode, hand-over summary, posts and insights).

## 1. Problem

Nigerian vendors sell in chats on WhatsApp, Instagram and Facebook. Three things go wrong every day:

1. They answer the same questions ("How much?", "E still dey?") for hours.
2. Buyers send fake transfer alerts or doctored receipts, and goods leave before money arrives.
3. Prices, sizes, colours and stock live in the vendor's head or a notebook, so nobody else can sell for them.

## 2. What the MVP must prove

A vendor will let an AI agent sell for them on WhatsApp, Instagram and Facebook, and will pay for it, because it closes real sales and blocks fake payment alerts.

## 3. Users

- **Vendor**: small business owner selling online (clothing, beauty, food, gadgets). Uses a phone more than a laptop. Uses the dashboard and gets alerts on WhatsApp.
- **Buyer**: messages the vendor on WhatsApp, Instagram or Facebook, in English or Pidgin, by text or voice note.

## 4. The core journey (must work end to end)

1. The vendor adds products from photos in the dashboard.
2. A buyer messages the vendor on WhatsApp, Instagram or Facebook.
3. The agent answers from the catalogue, shows the product, applies any active deal, and holds the item.
4. The agent sends a one-time payment account for that order, created from the vendor's own gateway account (OPay first).
5. The gateway confirms the payment; the agent confirms the order to the buyer.
6. The vendor gets one WhatsApp message: paid, verified, ready to ship.

## 5. Functional requirements

### 5.1 Vendor dashboard (Phase 1, built first)

- Sign in with email magic link.
- Onboarding: business name, WhatsApp number, city, categories.
- Categories: create, rename, delete (only if empty).
- Products: create from a photo; fields: name, category, description, price, sizes, colours, stock, status (active, hidden, sold out). Edit price and stock quickly from the list.
- Catalogue view: grid with photo, name, price, stock; search and filter by category.
- Promo: one active discount per category, as a percentage, with start and end date and time. The deal price is computed by one shared function and shown next to the normal price. A promo lowers only fixed prices, never a price per period or on request.
- Orders list: buyer, item, size, amount, channel, status (held, awaiting payment, paid, cancelled, expired), with filters.
- Conversations inbox (read-only in Phase 1, live in Phase 2).
- Settings: reply mode (draft or auto), business hours, delivery note text, channel connections, payment gateway connection.
- Works well on a phone screen.

### 5.2 Agent and channels (Phase 2)

- Receive and send messages on WhatsApp (Cloud API), Instagram (Messaging API) and Facebook Messenger, through one Meta app.
- Voice notes: download, transcribe, then answer the transcript.
- Answer product questions using only catalogue data: availability, price, deal price, sizes, colours, description.
- Show a product card (image plus name and price) where the channel supports it.
- Hold an item for 30 minutes when the buyer commits.
- Draft mode: replies go to the vendor for one-tap approval before sending. Auto mode: replies send directly.
- Hand-off: if the vendor replies manually in a conversation, the agent pauses that conversation for 30 minutes.
- AI-assisted product onboarding: from a product photo, the AI suggests a name, category and description, and asks up to 3 questions (sizes, price, colours). The vendor confirms before saving.

### 5.3 Payments (Phase 3)

- A gateway adapter with one implementation first: OPay merchant API (bank transfer to a dynamic account per order).
- Create a payment account per held order, valid 30 minutes, and send its details to the buyer.
- Mark an order paid only after: verified webhook signature, a status re-query to the gateway, and a matching amount and reference. Handle duplicate webhooks safely.
- On paid: decrement stock, confirm to the buyer, alert the vendor on WhatsApp ("Paid and verified").
- If a buyer sends a receipt image or says they paid while the order is unpaid: reply that payment is not confirmed yet, and alert the vendor ("unconfirmed payment claim").
- Expire unpaid holds after 30 minutes and release stock.

### 5.4 Vendor alerts (Phases 2 and 3)

- Paid and verified order.
- Unconfirmed payment claim (possible fake alert).
- Low stock (at or below a threshold the vendor sets; default 2).
- Draft replies waiting for approval (draft mode).

### 5.5 Languages (Phase 2, extended)

- Launch languages: English and Nigerian Pidgin.
- Hausa next, in the pilot (Yusuf can review quality). Yoruba and Igbo after a native-speaker review of at least 30 test conversations each.
- Detect the buyer's language per message (text and voice note). Reply in the buyer's language.
- Vendor language setting (one or more). Whenever the buyer's language is not one of the vendor's, the inbox shows a translation of every buyer message into the vendor's language, and every agent reply with its translation.
- Prices stay slots through translation: the guard runs on the final translated text (see AGENT_SPEC).
- Candidate model for Hausa, Yoruba and Igbo: N-ATLaS (Llama-based, by Awarri, FMCIDE and NCAIR). Main reasoning and tool calls stay on `openai/gpt-oss-120b` via Groq.

### 5.6 Co-pilot mode (vendor online)

- When the vendor sends a message manually in a conversation, the agent stops replying there (existing hand-off pause) but keeps listening.
- While paused, if the buyer writes in a language the vendor does not speak, the agent shows the translation and offers to send the vendor's reply in the buyer's language (vendor types in English, buyer receives Hausa). Nothing is sent without the vendor's tap.
- Vendor setting for how much the assistant helps when they are in a chat: quiet, translate only, or translate and suggest replies (default: translate and suggest). Survey question in the Tally form decides the default.

### 5.7 Tension hand-over

- Triggers: buyer claims payment that the gateway has not confirmed, anger or complaint, refund or delivery dispute, anything outside the tools.
- The agent pauses, replies politely without promising anything, and sends the vendor one alert with a summary card: order, account issued and when, gateway check result and time, hold status, last 3 buyer messages, and a suggested reply in the buyer's language.

### 5.8 Posts and insights (Phase 5, after the pilot gate unless time allows)

- Connect a Facebook Page and an Instagram professional account (Meta Graph API).
- Best time to post: build an hour-by-day heatmap from the follower activity metrics the API provides; where a metric is unavailable, fall back to the vendor's own post engagement and inbound message times.
- Schedule posts to Facebook and Instagram: image from the catalogue, AI-drafted caption the vendor can edit, price inserted from the catalogue (never generated).
- Post performance: reach, engagement, DMs started, orders and verified revenue per post (attribute chats to a post by a keyword or link in the caption).
- Weekly insight: which products, posting times and buyer languages bring sales.

### 5.9 Vendor onboarding by industry (Phase 1b)

- At onboarding the vendor picks an industry: retail and food, cars, property, or other. The choice loads a template: default price mode and negotiable mark, suggested detail fields, photo guidance, AI rules and an Excel template.
- Price modes: `fixed`, `per_period` (rentals, short-lets, always showing the period) and `on_request` (no price stored; the vendor gives it). A separate negotiable mark can go with `fixed` (cars, property for sale) or `per_period` (rent), never with `on_request`. The AI never types a price; the wording around the stored price comes from the mode and the mark. It never negotiates: offers go to the vendor. Until that wording is built (roadmap X-03), the AI quotes only `fixed` prices and hands other price questions to the vendor.
- A product can have several photos (main photo first, up to 10) and structured details (label and value, such as Bedrooms: 3 or Mileage: 82,000 km), plus a free description. The AI answers only from the description and details.
- The AI shows the main photo first and sends more photos only when asked.
- Vendors can import products from Excel with a preview and a confirm step; nothing is saved until confirmed.
- For cars and property the AI makes no claim about ownership, title or accident history unless the vendor entered it, and hands viewings and inspections to the vendor.

## 6. Non-functional requirements

- Reply time: median under 1 minute from buyer message to agent reply.
- Correctness: zero replies with a price, stock or size not in the database.
- Security: webhook signatures verified on every channel and gateway; secrets only in environment variables; Supabase row-level security so each vendor sees only their own data.
- Privacy: comply with the Nigeria Data Protection Act 2023; consent captured at vendor onboarding; minimal personal data stored.
- Cost: free tiers for the pilot while no vendor is charged. Hosting: Vercel Hobby is personal, non-commercial use only, so web and api move to Vercel Pro (or another host) before any vendor pays (roadmap O-05). Vercel Pro: $20 a month for the team (1 deploying seat, $20 usage credit included; https://vercel.com/pricing, checked 13 Dec 2026). Log WhatsApp message counts per vendor (service messages are free only up to 1,000 per business number per month since 1 October 2026).
- Reliability: idempotent webhook handling; every failure logged with enough context to debug.

## 7. Out of scope for the MVP

- Delivery booking and rider tracking (planned after the pilot, roadmap B-03).
- Buyer search across vendors (planned after the pilot, roadmap B-02).
- More than one payment gateway (Moniepoint and Paystack come after the pilot).
- Campaigns by voice note. (Post scheduling and insights move to Phase 5, see 5.8.)
- Replying to post comments.
- Yoruba and Igbo replies before native-speaker review (see 5.5).
- Team accounts for vendors.
- Anything that holds or moves vendor money.

## 8. Pilot success metrics (after 4 weeks)

| Metric | Target |
| --- | --- |
| Vendors still active in week 4 | 6 of 10 or more |
| Orders closed through the agent | 100 or more in total |
| Buyer questions answered without the vendor | 70% or more |
| Replies with a wrong price, size or stock | 0 |
| Median reply time | Under 1 minute |
| Vendors who would pay ₦5,000 a month or more | 4 of 10 or more |

## 9. Open questions (Yusuf to decide)

- Final monthly price to test in the pilot. It must cover at least hosting: Vercel Pro at $20 a month (see section 6), plus WhatsApp message costs above the free tier.
- Whether to start the pilot on WhatsApp only if Meta's app review for Instagram and Messenger is late.
