import json
import logging

from app.log import JsonFormatter


def make_record(**extra):
    record = logging.LogRecord("chat2shop.test", logging.INFO, __file__, 1, "order_paid", None, None)
    for key, value in extra.items():
        setattr(record, key, value)
    return record


def test_one_json_object_per_line_with_fields():
    line = JsonFormatter().format(make_record(fields={"order_id": "o1", "amount_kobo": 2400000}))
    assert "\n" not in line
    entry = json.loads(line)
    assert entry["event"] == "order_paid"
    assert entry["level"] == "info"
    assert entry["logger"] == "chat2shop.test"
    assert entry["order_id"] == "o1"
    assert entry["amount_kobo"] == 2400000
    assert entry["time"].endswith("+00:00")


def test_fields_cannot_overwrite_the_standard_keys():
    entry = json.loads(JsonFormatter().format(make_record(fields={"event": "fake", "level": "error"})))
    assert entry["event"] == "order_paid"
    assert entry["level"] == "info"


def test_exceptions_are_included():
    try:
        raise ValueError("boom")
    except ValueError:
        import sys

        record = make_record()
        record.exc_info = sys.exc_info()
    assert "ValueError: boom" in json.loads(JsonFormatter().format(record))["error"]
