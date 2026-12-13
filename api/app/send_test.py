"""Send one live test message to a buyer conversation (task A-04 acceptance).

Usage (from api/, with api/.env holding Supabase and the channel's token):
  python -m app.send_test VENDOR_ID CONVERSATION_ID --text "Test from Chat2Shop"
  python -m app.send_test VENDOR_ID CONVERSATION_ID --image https://.../photo.jpg --caption "Test"

Message the shop from your own test account first: the 24-hour rule means
we can only reply within 24 hours of the buyer's last message.
Prints the outcome and our message id; never the text or the buyer's ids.
"""

import argparse
import logging
import sys

import httpx

from app.channels.send import Image, Text, send_to_conversation
from app.config import get_settings
from app.db import get_db
from app.log import setup_logging


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("vendor_id")
    parser.add_argument("conversation_id")
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--text")
    group.add_argument("--image", help="public https URL of a JPEG or PNG")
    parser.add_argument("--caption", help="image caption (WhatsApp only)")
    args = parser.parse_args(argv)

    settings = get_settings()
    setup_logging(settings.log_level)
    content = Text(args.text) if args.text is not None else Image(args.image, args.caption)
    with httpx.Client() as http:
        try:
            result = send_to_conversation(
                get_db(), http, settings, args.vendor_id, args.conversation_id, content
            )
        except LookupError:
            print("No such conversation for this vendor.")
            return 2
    print(f"{result.status}: message {result.message_id}" + (f" ({result.error})" if result.error else ""))
    return 0 if result.status == "sent" else 1


if __name__ == "__main__":
    logging.getLogger("httpx").setLevel(logging.WARNING)  # its request log shows the URL only, but keep quiet
    sys.exit(main())
