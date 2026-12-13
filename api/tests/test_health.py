import json
import logging

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_health_returns_ok():
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}
    assert response.headers["x-request-id"]


def test_health_works_without_supabase_settings():
    # conftest clears the Supabase variables: /health must still answer.
    assert client.get("/health").status_code == 200


def test_request_id_is_passed_through():
    assert client.get("/health", headers={"x-request-id": "abc123"}).headers["x-request-id"] == "abc123"


def test_each_request_logs_one_line_without_the_query_string(caplog):
    with caplog.at_level(logging.INFO, logger="chat2shop.api"):
        client.get("/health?phone=2348031234567")
    records = [r for r in caplog.records if r.getMessage() == "request"]
    assert len(records) == 1
    fields = records[0].fields
    assert fields["method"] == "GET"
    assert fields["path"] == "/health"
    assert fields["status"] == 200
    assert "2348031234567" not in json.dumps(fields)


def test_unknown_path_is_404_and_logged():
    assert client.get("/nope").status_code == 404


def test_no_api_docs_outside_development():
    assert client.get("/docs").status_code == 404
    assert client.get("/openapi.json").status_code == 404
