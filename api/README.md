# api/: backend service

Python 3.12 FastAPI service. It receives WhatsApp, Instagram and Messenger webhooks, runs the sales agent (Llama on Groq), transcribes voice notes (Whisper on Groq), creates payment accounts and handles payment webhooks (OPay first), and sends vendor alerts. It uses the Supabase service role key, so every query must filter by `vendor_id` itself.

**Status:** not built yet. Roadmap task **A-01** creates the service here.

## Run it (after A-01)

PowerShell:

```powershell
cd api
py -3.12 -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
pytest
```

MSYS2 UCRT64 terminal: same steps, but activate with `source .venv/Scripts/activate` (or `source .venv/bin/activate` if your Python is the MSYS2 build).

Copy the root `.env.example` to `api/.env` and fill in the values.

Deploy steps for Render will be added in A-01.
