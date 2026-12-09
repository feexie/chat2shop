# Chat2Shop

AI sales assistant for Nigerian vendors who sell on WhatsApp, Instagram and Facebook.

Chat2Shop answers buyers from the vendor's real catalogue (in English or Pidgin), runs promotions, and only confirms an order when a payment gateway such as OPay, Moniepoint or Paystack confirms the money has landed, so fake payment alerts don't get through.

This repository holds the **prototype website**: static HTML pages with sample data, no build step.

| Page | What it shows |
| --- | --- |
| `index.html` | Landing page |
| `dashboard.html` | Vendor dashboard: photo-to-catalogue, Friday deal, catalogue, orders, engagement |
| `chat.html` | Buyer chat in Pidgin, ending with a gateway-confirmed payment |
| `vendor.html` | Vendor's alerts: fake alert blocked, paid and verified order |

All names, prices and figures are sample data for the demo.

## Run it locally

Open `index.html` in a browser, or serve the folder:

```bash
python3 -m http.server 8000
```

## Pilot

Vendors can sign up for the free pilot here: https://tally.so/r/Vp0Y9y

---

Ideathon entry, AI for Business track, The AI Academy Nigeria. Implemented by RAIN, sponsored by Meta, in collaboration with 3MTT, NITDA/NCAIR and FMCIDE.
