from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from unittest.mock import patch
from fastapi.testclient import TestClient

from main import app
from app.auth import get_current_user_id

client = TestClient(app)


class FakeCursor:
    def __init__(self, script: list):
        self._script = list(script)
        self._last = None

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False

    def execute(self, query: str, params=None):
        if self._script:
            self._last = self._script.pop(0)
        else:
            self._last = None

    def fetchone(self):
        return self._last

    def fetchall(self):
        return self._last if isinstance(self._last, list) else ([] if self._last is None else [self._last])


class FakeConn:
    def __init__(self, script: list):
        self._cursor = FakeCursor(script)

    def cursor(self):
        return self._cursor

    @contextmanager
    def transaction(self):
        yield

    def commit(self):
        pass


def test_health_and_auth_guards():
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json() == {"data": {"status": "ok"}, "error": None}

    for path in [
        "/api/agents/deadline",
        "/api/agents/settlement",
        "/api/agents/scrap",
        "/api/proposals/respond",
    ]:
        res = client.post(path, json={})
        assert res.status_code == 401, f"Expected 401 for {path}, got {res.status_code}"

    res_pass = client.get("/api/karigar/passport")
    assert res_pass.status_code == 401


def test_deadline_agent_forbidden_for_karigar():
    app.dependency_overrides[get_current_user_id] = lambda: "user_karigar_1"
    try:
        @contextmanager
        def fake_db():
            yield FakeConn([{"role": "KARIGAR"}])

        with patch("app.routers.agents_proposals.get_db_conn", fake_db):
            res = client.post("/api/agents/deadline", json={})
            assert res.status_code == 403
            assert res.json()["data"] is None
    finally:
        app.dependency_overrides.clear()


def test_deadline_agent_generates_high_risk_proposal():
    app.dependency_overrides[get_current_user_id] = lambda: "user_jeweller_1"
    now = datetime.now(timezone.utc)
    try:
        script_select = [
            {"role": "JEWELLER"},
        ]
        script_orders = [
            [
                {
                    "id": "ord-1",
                    "jeweller_id": "user_jeweller_1",
                    "karigar_id": "user_karigar_1",
                    "karigar_name": "Ramesh",
                    "item_description": "22K Bridal Choker",
                    "due_date": now + timedelta(hours=20),
                    "wedding_date": now + timedelta(hours=36),
                }
            ]
        ]
        script_insert = [
            {
                "id": "prop-1",
                "order_id": "ord-1",
                "agent_type": "DEADLINE",
                "computed_metrics": {"riskTier": "HIGH", "hoursToDue": 20},
                "ai_narrative": {"riskTier": "HIGH", "hoursToDue": 20, "suggestionEn": "Urgent", "whatsappDraftEn": "Draft"},
                "created_at": now,
            }
        ]
        conns = [FakeConn(script_select), FakeConn(script_orders), FakeConn(script_insert)]

        @contextmanager
        def fake_db_router():
            yield conns.pop(0)

        @contextmanager
        def fake_db_svc():
            yield conns.pop(0)

        with (
            patch("app.routers.agents_proposals.get_db_conn", fake_db_router),
            patch("app.services.lyzr_svc.get_db_conn", fake_db_svc),
        ):
            res = client.post("/api/agents/deadline", json={})
            assert res.status_code == 201
            body = res.json()
            assert body["error"] is None
            assert len(body["data"]) == 1
            assert body["data"][0]["agentType"] == "DEADLINE"
            assert body["data"][0]["computedMetrics"]["riskTier"] == "HIGH"
    finally:
        app.dependency_overrides.clear()


def test_proposal_respond_contest_requires_reason_and_dual_approve():
    app.dependency_overrides[get_current_user_id] = lambda: "user_karigar_1"
    now = datetime.now(timezone.utc)
    try:
        # 1. Missing contest reason -> 400
        res_bad = client.post(
            "/api/proposals/respond",
            json={"proposalId": "prop-1", "action": "CONTEST", "contestReason": "   "},
        )
        assert res_bad.status_code == 400

        # 2. Dual approve -> bothApproved: True
        conns = [
            FakeConn([
                {
                    "id": "prop-1",
                    "order_id": "ord-1",
                    "agent_type": "SETTLEMENT",
                    "computed_metrics": {},
                    "jeweller_id": "user_jeweller_1",
                    "karigar_id": "user_karigar_1",
                }
            ]),
            FakeConn([
                {"id": "resp-1", "action": "APPROVE", "responded_at": now},
                [{"role": "JEWELLER"}, {"role": "KARIGAR"}],
                None,
            ]),
        ]

        @contextmanager
        def fake_db():
            yield conns.pop(0)

        with patch("app.routers.agents_proposals.get_db_conn", fake_db):
            res_ok = client.post(
                "/api/proposals/respond",
                json={"proposalId": "prop-1", "action": "APPROVE"},
            )
            assert res_ok.status_code == 201
            data = res_ok.json()["data"]
            assert data["action"] == "APPROVE"
            assert data["bothApproved"] is True
    finally:
        app.dependency_overrides.clear()


if __name__ == "__main__":
    test_health_and_auth_guards()
    test_deadline_agent_forbidden_for_karigar()
    test_deadline_agent_generates_high_risk_proposal()
    test_proposal_respond_contest_requires_reason_and_dual_approve()
    print("All Track C FastAPI integration tests passed!")
