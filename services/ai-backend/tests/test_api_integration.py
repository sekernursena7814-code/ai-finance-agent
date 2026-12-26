import io

from fastapi.testclient import TestClient

from app.config import settings
from app.db.database import init_db
from app.main import app
from app.security.rate_limit import rate_limiter


def _setup_temp_db(tmp_path):
    settings.database_path = str(tmp_path / "test_finance.db")
    rate_limiter.reset()
    init_db(settings.database_path)


def test_full_api_flow_and_cross_user_isolation(tmp_path):
    _setup_temp_db(tmp_path)
    client = TestClient(app)

    # Health check
    h = client.get("/api/v1/health")
    assert h.status_code == 200
    assert h.json()["status"] == "ok"
    assert h.headers.get("X-Frame-Options") == "DENY"

    # Unauthenticated blocked
    assert client.get("/api/v1/transactions").status_code == 401

    # Register User A
    reg_a = client.post(
        "/api/v1/auth/register",
        json={"email": "usera@example.com", "password": "StrongPassword123!", "full_name": "Kullanıcı A"},
    )
    assert reg_a.status_code == 201
    token_a = reg_a.json()["access_token"]
    headers_a = {"Authorization": f"Bearer {token_a}"}

    # Register User B
    reg_b = client.post(
        "/api/v1/auth/register",
        json={"email": "userb@example.com", "password": "StrongPassword456!", "full_name": "Kullanıcı B"},
    )
    assert reg_b.status_code == 201
    token_b = reg_b.json()["access_token"]
    headers_b = {"Authorization": f"Bearer {token_b}"}

    # User A creates transaction
    tx_resp = client.post(
        "/api/v1/transactions",
        headers=headers_a,
        json={
            "type": "expense",
            "category_slug": "groceries",
            "description": "Market alışverişi",
            "amount_minor": 250_000,
            "currency": "TRY",
            "occurred_at": "2026-12-20",
        },
    )
    assert tx_resp.status_code == 201
    tx_id = tx_resp.json()["id"]

    # User B CANNOT see, edit, or delete User A's transaction (IDOR protection)
    assert len(client.get("/api/v1/transactions", headers=headers_b).json()) == 0
    assert client.patch(f"/api/v1/transactions/{tx_id}", headers=headers_b, json={"amount_minor": 100}).status_code == 404
    assert client.delete(f"/api/v1/transactions/{tx_id}", headers=headers_b).status_code == 404

    # User A runs AI Analysis
    an_resp = client.post(
        "/api/v1/analysis",
        headers=headers_a,
        json={
            "text": "Maaşım 50.000 TL. Kira 15.000 TL, market 6.000 TL, dışarıda yemek 3.500 TL.",
            "currency": "TRY",
        },
    )
    assert an_resp.status_code == 201
    job_id = an_resp.json()["job_id"]

    # User B CANNOT access User A's analysis job
    assert client.get(f"/api/v1/analysis/{job_id}", headers=headers_b).status_code == 404

    # User A generates PDF report
    rep_resp = client.post(
        "/api/v1/reports",
        headers=headers_a,
        json={"job_id": job_id, "title": "Aralık 2026 Raporu"},
    )
    assert rep_resp.status_code == 201
    report_id = rep_resp.json()["id"]

    # User A can download valid PDF; User B gets 404
    dl_a = client.get(f"/api/v1/reports/{report_id}/download", headers=headers_a)
    assert dl_a.status_code == 200
    assert dl_a.content.startswith(b"%PDF")
    assert client.get(f"/api/v1/reports/{report_id}/download", headers=headers_b).status_code == 404

    # CSV preview blocks formula injection
    csv_bytes = b"description,amount,type,category,date\n=CMD|' /C calc'!A0,500,expense,other,2026-12-20\nMarket,1250,expense,groceries,2026-12-20\n"
    prev = client.post(
        "/api/v1/transactions/csv/preview",
        headers=headers_a,
        files={"file": ("test.csv", io.BytesIO(csv_bytes), "text/csv")},
    )
    assert prev.status_code == 200
    assert len(prev.json()["valid_rows"]) == 1
    assert len(prev.json()["invalid_rows"]) == 1

    # KVKK export & account deletion
    exp = client.get("/api/v1/auth/me/export", headers=headers_a)
    assert exp.status_code == 200
    assert len(exp.json()["transactions"]) == 1

    del_a = client.delete("/api/v1/auth/me", headers=headers_a)
    assert del_a.status_code == 200
    assert client.get(f"/api/v1/reports/{report_id}/download", headers=headers_a).status_code == 401
