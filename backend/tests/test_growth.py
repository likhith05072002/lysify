"""Guests, their limits, shared videos, counts and the pages search engines read."""
from urllib.robotparser import RobotFileParser

import pytest
from fastapi.testclient import TestClient

from app import config, db, growth, recap, usage
from app.main import app
from test_api import fresh, ready_doc, signed_in  # noqa: F401  (fresh is a fixture)


@pytest.fixture(autouse=True)
def clean_counts():
    growth._hits.clear()


def guest(c, **more):
    return c.post("/api/auth/guest", json={"agreed": True, **more})


def ready_video(user_id, doc_id, title="Cells", key=None):
    key = key or doc_id
    db.put("recap", key, user_id, {"doc_id": key, "version": recap.VERSION, "status": "ready", "title": title, "total": 1,
                                   "scenes": [{"index": 0, "block": "title", "data": {"title": title}, "seconds": 3,
                                               "narration": "Cells <b>use</b> ATP.", "extra": False}]}, parent=doc_id)
    recap.audio_path(key, 0).parent.mkdir(parents=True, exist_ok=True)
    recap.audio_path(key, 0).write_bytes(b"RIFFxxxx")


def test_a_guest_starts_without_an_account_and_gets_a_smaller_allowance():
    with TestClient(app) as c:
        assert c.get("/api/auth/options").json()["guest"] is True
        user = guest(c, source="Reddit.com").json()
        assert user["guest"] and user["onboarded"] and user["source"] == "reddit.com"
        assert c.get("/api/auth/me").json()["id"] == user["id"]
        assert c.get("/api/usage").json()["limit_seconds"] == config.GUEST_SECONDS
        assert ready_doc(c)["status"]["stage"] == "ready"


def test_a_guest_must_agree_first():
    with TestClient(app) as c:
        assert c.post("/api/auth/guest", json={}).status_code == 422
        assert c.get("/api/auth/me").status_code == 401


def test_guest_limits(monkeypatch):
    monkeypatch.setattr(config, "GUEST_COURSES", 1)
    monkeypatch.setattr(config, "GUESTS_PER_VISITOR", 2)
    with TestClient(app) as c:
        guest(c)
        ready_doc(c)
        r = c.post("/api/documents", data={"text": "hello", "rights_confirmed": "true"})
        assert r.status_code == 429 and r.json()["error"]["code"] == "guest_limit"
        c.cookies.clear()
        assert guest(c).status_code == 200
        c.cookies.clear()
        assert guest(c).status_code == 429                     # the same address, a third time today
    monkeypatch.setattr(config, "GUESTS_PER_DAY", 2)
    growth._hits.clear()
    with TestClient(app) as c:
        assert c.get("/api/auth/options").json()["guest"] is False
        assert guest(c).status_code == 429                     # everyone together


def test_a_guests_work_moves_to_their_account():
    with TestClient(app) as c:
        old = guest(c, source="reddit").json()["id"]
        doc = ready_doc(c)
        signed_in(c)
        me = c.get("/api/auth/me").json()
        assert not me["guest"] and me["onboarded"] and me["source"] == "reddit" and me["id"] != old
        assert c.get(f"/api/lessons/{doc['current_lesson_id']}").status_code == 200
        assert db.get("document", doc["id"])["user_id"] == me["id"]
        assert db.get("user", old) is None and not db.find("session", old)
        assert usage.remaining(me["id"]) == config.FREE_SECONDS


def test_old_guests_are_forgotten_and_accounts_are_not():
    with TestClient(app) as c:
        user = guest(c).json()
        doc = ready_doc(c)
        db.put("user", user["id"], user["id"], {**db.get("user", user["id"]), "last_day": "2020-01-01"})
        db.put("user", "usr_old", "usr_old", {"id": "usr_old", "guest": False, "last_day": "2020-01-01"})
    with TestClient(app) as c:                                 # a restart runs the daily clean-up
        assert c.get("/api/auth/me").status_code == 401
        assert db.get("document", doc["id"]) is None and db.get("user", "usr_old")


def test_videos_have_a_daily_allowance(monkeypatch):
    monkeypatch.setattr(config, "VIDEO_MINUTES", 5)
    user = {"id": "usr_a"}
    assert growth.spend_video(user, 4) and not growth.spend_video(user, 2) and growth.spend_video(user, 1)


def test_only_the_shared_video_is_public_and_sharing_can_stop():
    with TestClient(app) as c:
        signed_in(c)
        me, doc = c.get("/api/auth/me").json(), ready_doc(c)
        assert c.post(f"/api/documents/{doc['id']}/share").status_code == 409      # no video yet
        ready_video(me["id"], doc["id"])
        path = c.post(f"/api/documents/{doc['id']}/share").json()["path"]
        assert c.post(f"/api/documents/{doc['id']}/share").json()["path"] == path
        name = path.removeprefix("/watch/")
        with TestClient(app) as stranger:
            video = stranger.get(f"/api/shared/{name}").json()
            assert video["title"] == "Cells" and not video["listed"]
            assert me["id"] not in str(video) and doc["id"] not in str(video)
            assert stranger.get(f"/api/shared/{name}/audio/0").content[:4] == b"RIFF"
            assert stranger.get(f"/api/shared/{name}/audio/9").status_code == 404
            assert stranger.get(f"/api/documents/{doc['id']}").status_code == 401
            assert stranger.get("/api/shared").json()["items"] == []               # never listed by itself
            assert name not in growth.sitemap()
            c.delete(f"/api/documents/{doc['id']}/share")
            assert stranger.get(f"/api/shared/{name}").status_code == 404


def test_another_user_cannot_share_my_video():
    with TestClient(app) as c, TestClient(app) as other:
        signed_in(c)
        doc = ready_doc(c)
        ready_video(c.get("/api/auth/me").json()["id"], doc["id"])
        guest(other)
        assert other.post(f"/api/documents/{doc['id']}/share").status_code == 404


def test_deleting_the_course_ends_the_link():
    with TestClient(app) as c:
        signed_in(c)
        doc = ready_doc(c)
        ready_video(c.get("/api/auth/me").json()["id"], doc["id"])
        name = c.post(f"/api/documents/{doc['id']}/share").json()["path"].removeprefix("/watch/")
        c.delete(f"/api/documents/{doc['id']}")
        assert c.get(f"/api/shared/{name}").status_code == 404


PAGE = '<html><head><title>x</title><meta name="description" content="y" /></head><body><div id="root"></div></body></html>'


def test_pages_for_search_engines_and_previews():
    ready_video(growth.HOUSE, "doc_example", 'Why "cells" <use> ATP')
    growth._feature(growth.share(growth.HOUSE, "doc_example", None), "cells-atp", "How cells pay for work.")
    ready_video("usr_b", "doc_private")
    private = growth.share("usr_b", "doc_private", None)["id"]

    page, status = growth.render(PAGE, "watch/cells-atp")
    assert status == 200 and "noindex" not in page and 'content="How cells pay for work."' in page
    assert "<use>" not in page and "<b>" not in page and "og:image" in page          # titles and speech are escaped
    page, status = growth.render(PAGE, f"watch/{private}")
    assert status == 200 and "noindex" in page
    assert growth.render(PAGE, "watch/nothing")[1] == 404
    assert "noindex" in growth.render(PAGE, "app/library")[0]
    assert "/watch/cells-atp" in growth.render(PAGE, "")[0] and "/watch/cells-atp" in growth.sitemap()
    with TestClient(app) as c:
        assert c.get("/robots.txt").text.startswith("User-agent") and "<urlset" in c.get("/sitemap.xml").text
        assert c.get("/api/shared").json()["items"][0]["slug"] == "cells-atp"


def test_a_made_example_stays_a_draft_until_it_is_published(monkeypatch, tmp_path, capsys):
    asked = {}

    async def process(user_id, doc_id, data, kind):
        doc = db.get("document", doc_id)
        asked["from_plan"] = doc["from_plan"]
        db.put("pages", doc_id, user_id, {"pages": ["Cells use ATP."]})
        db.put("document", doc_id, user_id, {**doc, "status": {"stage": "ready"}})

    async def make(user_id, doc_id, *_, **more):
        asked.update(more)
        ready_video(user_id, doc_id)

    monkeypatch.setattr("app.ingest.process", process)
    monkeypatch.setattr(recap, "make", make)
    plan = tmp_path / "plan.txt"
    plan.write_text("Cells\nATP", encoding="utf-8")
    growth.main(["make", "4", str(plan)])
    said = capsys.readouterr().out
    assert "use</b> ATP" in said and asked["extra"] is False        # no "beyond your notes" scene for people without notes
    assert growth.listing() == [] and "/watch/" not in growth.sitemap()
    draft = db.find("share", growth.HOUSE)[0]["id"]
    assert "noindex" in growth.render(PAGE, f"watch/{draft}")[0]
    growth.main(["feature", draft, "cells-atp", "How cells pay for work."])
    assert growth.listing()[0]["slug"] == "cells-atp" and "/watch/cells-atp" in growth.sitemap()
    assert asked["from_plan"] is True
    plan.write_text("Cells use ATP to pay for work. " * 60, encoding="utf-8")
    growth.main(["make", "4", str(plan)])
    assert asked["from_plan"] is False                               # real notes are taught as they are, not rewritten


def test_a_long_quiz_answer_is_not_cut_short():
    answer = "The first search compares vectors made separately, so it only matches topics. " * 4
    assert recap.clean("recall", {"question": "Why?", "answer": answer})["answer"] == answer.strip()


def test_removing_a_citation_leaves_a_whole_sentence():
    for before, after in (
        ("Text that answers your question as detailed on [pinecone.io](https://x.io/a).", "Text that answers your question."),
        ("It is common, according to [NIST](https://nist.gov).", "It is common."),
        ("Plants make sugar ([bbc.co.uk](https://bbc.co.uk)).", "Plants make sugar."),
        ("As seen in cells, energy moves.", "As seen in cells, energy moves."),
    ):
        assert recap.plain_words(before) == after


def test_search_engines_may_load_what_a_lesson_page_loads():
    """A lesson page is drawn from /api/shared. If robots.txt shuts that, they index an error message instead."""
    rules = RobotFileParser()
    rules.parse(growth.robots().splitlines())
    for path in ("/", "/api/plans", "/watch/cells-atp", "/api/shared", "/api/shared/cells-atp", "/api/shared/cells-atp/image/1"):
        assert rules.can_fetch("Googlebot", growth.SITE + path), path
    for path in ("/api/documents", "/api/auth/me", "/app/library"):
        assert not rules.can_fetch("Googlebot", growth.SITE + path), path
    for n in (1, 2):
        ready_video(growth.HOUSE, f"doc_{n}", f"Lesson {n}")
        growth._feature(growth.share(growth.HOUSE, f"doc_{n}", None), f"lesson-{n}", "About it.")
    page = growth.render(PAGE, "watch/lesson-1")[0]
    assert 'href="/watch/lesson-2"' in page and 'href="/watch/lesson-1"' not in page
    with TestClient(app) as c:
        assert c.get("/api/shared/lesson-1").headers["x-robots-tag"] == "noindex"


def test_counts_are_totals_and_browsers_cannot_invent_steps():
    with TestClient(app) as c:
        c.post("/api/event", json={"name": "visit", "source": "Reddit.com/<script>"})
        c.post("/api/event", json={"name": "signup", "source": "x"})
        guest(c, source="reddit.com")
    text = growth.report(1)
    assert "reddit.comscript" in text and "<" not in text
    rows = growth._table().execute("SELECT name, SUM(n) FROM counts GROUP BY name").fetchall()
    assert dict(rows) == {"visit": 1, "guest": 1, "active": 1}


def test_contact_messages_are_kept_for_us():
    with TestClient(app) as c:
        assert c.post("/api/contact", json={"message": " "}).status_code == 422
        assert c.post("/api/contact", json={"message": "Hello", "email": "a@b.co"}).status_code == 204
        assert db.find("message")[0]["message"] == "Hello"
