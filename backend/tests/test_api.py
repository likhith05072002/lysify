"""Offline tests: the AI and voice services are faked."""
import time

import pytest
from fastapi.testclient import TestClient

from app import config, db, providers, study, usage
from app.main import app
from app.classroom import wake_question
from app import wake
import numpy as np
from app.voice import Turns


@pytest.fixture(autouse=True)
def fresh(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "DATA_DIR", tmp_path)
    monkeypatch.setattr(config, "GOOGLE_CLIENT_ID", "")
    monkeypatch.setattr(config, "PUBLIC_URL", "")
    monkeypatch.setattr(config, "DEV_LOGIN", True)
    monkeypatch.setattr(db, "_conn", None)

    async def chat_json(messages, max_tokens=0):
        if "study plan" in messages[0]["content"]:
            return {"chapters": [{"title": "C", "lessons": [{"title": "L", "start_page": 1, "end_page": 99}]}]}
        return {"sentences": [{"text": "Cells use ATP.", "page": 1}]}

    async def audio(text, voice):
        return providers.wav(b"\0\0" * 100, 24000)
    monkeypatch.setattr(providers, "chat_json", chat_json)
    monkeypatch.setattr(providers, "lesson_audio", audio)
    yield


def signed_in(client):
    client.get("/api/auth/google/start", follow_redirects=False)
    return client


def ready_doc(c):
    doc = c.post("/api/documents", data={"sample": "true"}).json()
    for _ in range(50):
        doc = c.get(f"/api/documents/{doc['id']}").json()
        if doc["status"]["stage"] in ("ready", "failed"):
            return doc
        time.sleep(0.1)
    raise AssertionError(doc)


def test_signed_out_is_refused_with_the_contract_error_shape():
    with TestClient(app) as c:
        r = c.get("/api/auth/me")
        assert r.status_code == 401 and r.json()["error"]["code"] == "unauthorized"


def test_dev_login_is_local_only(monkeypatch):
    with TestClient(app) as c:
        monkeypatch.setattr(config, "PUBLIC_URL", "https://lysify.example")
        r = c.get("/api/auth/google/start", follow_redirects=False)
        assert r.headers["location"] == "/signin?error=1" and "set-cookie" not in r.headers


def test_return_to_cannot_leave_the_site():
    with TestClient(app) as c:
        r = c.get("/api/auth/google/start?return_to=//evil.example", follow_redirects=False)
        assert r.headers["location"] == "/app"


def test_upload_to_lesson_audio_and_usage():
    with TestClient(app) as c:
        signed_in(c)
        doc = ready_doc(c)
        assert doc["status"]["stage"] == "ready" and doc["current_lesson_id"]
        lesson = c.get(f"/api/lessons/{doc['current_lesson_id']}").json()
        assert lesson["sentences"][0]["text"] == "Cells use ATP." and "start_page" not in lesson
        url = c.get(f"/api/lessons/{lesson['id']}/audio").json()["chunks"][0]["url"]
        assert c.get(url).content[:4] == b"RIFF"
        used = c.get("/api/usage").json()["used_seconds"]
        c.get(url)                                           # replay is not charged again
        assert c.get("/api/usage").json()["used_seconds"] == used


def test_out_of_time_is_402(monkeypatch):
    with TestClient(app) as c:
        signed_in(c)
        doc = ready_doc(c)
        monkeypatch.setattr(config, "FREE_SECONDS", 0)
        assert c.get(f"/api/lessons/{doc['current_lesson_id']}/audio").status_code == 402


def test_another_user_cannot_read_a_document():
    with TestClient(app) as c:
        signed_in(c)
        doc = ready_doc(c)
        db.put("document", "doc_other", "usr_other", {**db.get("document", doc["id"]), "id": "doc_other"})
        assert c.get("/api/documents/doc_other").status_code == 404
        assert c.get("/api/documents/doc_other/pages/1").status_code == 404


def test_upload_needs_the_rights_checkbox_and_a_supported_type():
    with TestClient(app) as c:
        signed_in(c)
        assert c.post("/api/documents", data={"text": "hello"}).status_code == 422
        r = c.post("/api/documents", data={"rights_confirmed": "true"}, files={"file": ("a.exe", b"x")})
        assert r.status_code == 415


def test_cross_site_writes_are_refused():
    with TestClient(app) as c:
        signed_in(c)
        r = c.patch("/api/profile", json={"name": "x"}, headers={"origin": "https://evil.example"})
        assert r.status_code == 403


def test_marks_split_material_from_general_knowledge_across_chunks():
    parser = study.MarkParser("d", ["Cells use ATP to contract muscle."])
    events = []
    for piece in ["[[", "M]]Cells use ATP.[[p", "1]] [[G]]Also [a note].", ""]:
        events += parser.feed(piece)
    events += parser.feed("", final=True)
    text = [(d["source"], d["text"]) for n, d in events if n == "delta"]
    assert "".join(t for s, t in text if s == "material").strip() == "Cells use ATP."
    assert "".join(t for s, t in text if s == "general") == "Also [a note]."
    assert [d["page"] for n, d in events if n == "citation"] == [1]


def test_a_question_only_sends_the_relevant_pages():
    pages = ["friction slows surfaces"] + ["unrelated filler text"] * 50 + ["inertia resists change"]
    assert study.retrieve(pages, "what is inertia")[0] == 52


def test_turn_detection_ends_after_silence():
    turns = Turns()
    loud, quiet = (b"\x00\x20" * 640), (b"\x00\x00" * 640)
    assert all(turns.feed(loud) is None for _ in range(10))
    results = [turns.feed(quiet) for _ in range(30)]
    assert sum(r is not None for r in results) == 1


@pytest.mark.parametrize("heard, rest", [
    ("Halicify.", ""), ("Hey Lissify!", ""), ("Hey, LeSciFi, I have a doubt.", "I have a doubt."),
    ("Hey, LeSyfy, why does mass matter?", "why does mass matter?"), ("OK, Lissify, can you repeat that?", "can you repeat that?"),
    ("Hey Lysify, wait.", "wait."),
    ("Halisophy.", ""), ("Hey Lysophy, why does mass matter?", "why does mass matter?")])
def test_wake_phrase_spellings_from_speech_to_text(heard, rest):
    assert wake_question(heard) == rest


@pytest.mark.parametrize("heard", [
    "Hey, listen to this, the force is bigger.", "The law of inertia applies here.", "Okay, let's see.",
    "Hi, this is physics.", "I think Lysify is nice.", "Hey, last Friday we did this.", "Okay, let us focus.", "Hi, lots of people."])
def test_ordinary_speech_is_not_a_wake_phrase(heard):
    assert wake_question(heard) is None


def _phrase(seed, stretch=1.0, n=14000):
    """A repeatable speech-like sound: a few vowel-like formant segments."""
    rng = np.random.default_rng(seed)
    t = np.arange(int(n * stretch)) / 16000
    f = np.interp(t, np.linspace(0, t[-1], 5), [300, 900, 500, 1200, 400])
    return (0.3 * np.sin(2 * np.pi * np.cumsum(f) / 16000) * np.hanning(len(t)) + rng.normal(0, 0.003, len(t))).astype(np.float32)


def _pcm(x):
    return (np.clip(x, -1, 1) * 32767).astype(np.int16).tobytes()


def test_wake_enrollment_rejects_silence():
    with pytest.raises(ValueError):
        wake.enroll([_pcm(np.zeros(32000, np.float32))] * 3)


def test_wake_detector_fires_on_the_phrase_and_not_on_other_sound():
    profile = wake.enroll([_pcm(_phrase(1, s)) for s in (0.95, 1.0, 1.05)])
    lead = np.zeros(16000, np.float32)

    def run(audio):
        det = wake.Detector(profile)
        pcm = _pcm(np.concatenate([lead, audio, lead]))
        return any(det.feed(pcm[i:i + 1280]) for i in range(0, len(pcm), 1280))
    assert run(_phrase(2, 1.02))
    rng = np.random.default_rng(5)
    assert not run((0.3 * np.sin(2 * np.pi * 180 * np.arange(20000) / 16000) * rng.uniform(0.5, 1, 20000)).astype(np.float32))


def test_barge_in_noise_filter():
    from app.classroom import is_noise
    for text in ["", "you", "Thank you.", "Hmm.", "uh", " Okay. "]:
        assert is_noise(text), text
    for text in ["Wait, why?", "Can you give me an example?", "What is ATP?"]:
        assert not is_noise(text), text


def test_barge_in_echo_filter():
    from app.classroom import is_echo
    said = ["Think of ATP like cash in your pocket.", "Glucose is money locked in a savings account."]
    assert is_echo("like cash in your pocket", said)
    assert is_echo("money locked in a savings account.", said)
    assert not is_echo("Wait, why is glucose locked?", said)
    assert not is_echo("Can you give me an example?", said)


def test_break_requests():
    from app.classroom import is_noise, pause_request
    cases = {
        "Wait for 3 minutes.": 180, "Stop for 1 hour": 3600, "Can you wait 5 minutes?": 300,
        "Hold on, give me two minutes": 120, "Pause for half an hour": 1800, "Stop for an hour please": 3600,
        "Give me a few minutes": 180, "I'll be back in 10 minutes": 600, "wait 30 seconds": 30,
        "Pause the class": 0, "Stop.": 0, "Let's stop here": 0, "Take a break": 0,
    }
    for text, seconds in cases.items():
        assert pause_request(text) == seconds, text
    for text in ["Why does ATP matter?", "What does ADP stand for?", "Wait, can you repeat that?",
                 "Can you give me an example?"]:
        assert pause_request(text) is None, text
    for text in ["Hmm.", "Hmmm", "Ohh.", "Ohhh!", "Oh, okay.", "Mm-hmm.", "I see.", "Uh huh", "Got it."]:
        assert is_noise(text), text


def test_question_reusing_tutor_words_is_not_echo():
    from app.classroom import is_echo
    said = ["We're on why cells use ATP instead of glucose.", "Why not just spend glucose directly to power the work?"]
    assert not is_echo("Why do cells not just use glucose directly?", said)
    assert is_echo("not just spend glucose directly to power", said)


def test_lesson_words_for_the_tutor_check():
    from app.classroom import content_words
    vocab = content_words("ATP stores energy in phosphate bonds. Glucose is broken down by mitochondria.")
    assert content_words("Why do cells not just use glucose directly?") & vocab
    assert not content_words("Hey John, where are you? I'm on the train.") & vocab
    assert not content_words("Next station is Central. Doors will open on the left.") & vocab


def test_break_phrasings_from_real_use():
    from app.classroom import pause_request
    assert pause_request("I'm taking off for one minute.") == 60
    assert pause_request("Give me a minute") == 60
    assert pause_request("be right back") == 0
    assert pause_request("I have to go, sorry") == 0
    assert pause_request("Why does it take 5 minutes to recover?") is None


def test_pasted_text_is_named_after_its_first_line():
    with TestClient(app) as c:
        signed_in(c)
        text = "Define what the best model means\nA public ranking cannot settle the model choice."
        doc = c.post("/api/documents", data={"text": text, "rights_confirmed": "true"}).json()
        assert doc["title"] == "Define what the best model means"


def test_a_file_attached_in_class_comes_back_as_text():
    with TestClient(app) as c:
        signed_in(c)
        r = c.post("/api/extract", files={"file": ("notes.txt", b"Model landscape: a shortlist, not a ranking.")})
        assert r.status_code == 200 and r.json()["name"] == "notes" and "shortlist" in r.json()["text"]
        assert c.post("/api/extract", files={"file": ("a.exe", b"x")}).status_code == 415
        assert c.post("/api/extract", files={"file": ("empty.txt", b"   ")}).status_code == 422


def test_a_photo_is_read_by_the_ai(monkeypatch):
    async def read_image(data, mime):
        assert mime == "image/jpeg"
        return "Photosynthesis turns light into glucose."
    monkeypatch.setattr(providers, "read_image", read_image)
    with TestClient(app) as c:
        signed_in(c)
        r = c.post("/api/extract", files={"file": ("board.jpg", b"\xff\xd8fake")})
        assert r.status_code == 200 and "Photosynthesis" in r.json()["text"]


def test_read_along_finds_the_paragraph_being_taught():
    from app.source import Locator, build_blocks
    page = ("Chapter 4: Caching\nA cache stores the results of expensive work so the next request is fast.\n"
            "Cache hit: the answer is already stored. Cache miss: compute it, then store it.\n"
            "Eviction: when the cache is full, LRU removes the least recently used item.\n"
            "Invalidation: stale data must be removed when the source changes.")
    blocks = build_blocks([page], 1)
    assert blocks[0]["heading"] and len(blocks) == 5
    loc = Locator(blocks)
    assert loc.find("When it's full, you throw out what you used least recently.", 1) == "b3"
    assert loc.find("If the source changes, the stale answer must go.", 1, "b3") == "b4"
    assert loc.find("Hi there!", 1, "b4") == "b4"          # nothing about the material: stay put


def test_photos_of_pages_are_kept_with_the_course():
    with TestClient(app) as c:
        signed_in(c)
        doc = c.post("/api/documents", data={"text": "Chapter 4: Caching\nA cache stores results.", "rights_confirmed": "true"},
                     files=[("photos", ("p1.jpg", b"\xff\xd8one", "image/jpeg")), ("photos", ("p2.jpg", b"\xff\xd8two", "image/jpeg"))]).json()
        assert doc["photos"] == 2
        assert c.get(f"/api/documents/{doc['id']}/photos/1").content == b"\xff\xd8two"
        c.delete(f"/api/documents/{doc['id']}")
        assert c.get(f"/api/documents/{doc['id']}/photos/0").status_code == 404


def test_changing_speed_mid_sentence_rescales_what_is_left():
    import time
    from types import SimpleNamespace
    from app.classroom import Classroom
    room = SimpleNamespace(ends=time.monotonic() + 6, speed=1.0)
    Classroom.set_speed(room, 2.0)
    assert room.speed == 2.0 and 2.9 < room.ends - time.monotonic() <= 3.0
    Classroom.set_speed(room, 9)
    assert room.speed == 2.0


def test_every_class_opens_with_an_introduction(monkeypatch):
    import asyncio
    from types import SimpleNamespace
    from app.classroom import Classroom
    asked = []

    async def chat_json(messages, max_tokens=0):
        return {"sections": [{"title": "Cache hits", "points": ["hit"], "page": 1}]}

    async def chat(messages, max_tokens=0, json_mode=False):
        asked.append(messages[-1]["content"])
        return "Hello. These are notes on caching."
    monkeypatch.setattr(providers, "chat_json", chat_json)
    monkeypatch.setattr(providers, "chat", chat)
    room = SimpleNamespace(goal="understand", level="new", topic="Caching", material="A cache.", pages=["A cache."],
                           doc={"title": "Notes", "id": "d"}, lesson={"start_page": 1, "id": "l"}, sections=[], wishes=lambda: "",
                           user_id="u", brief="Quiz me like an interviewer")
    room.write_intro = lambda: Classroom.write_intro(room)

    async def run():
        await Classroom.plan(room)
        return await Classroom.write(room, 0)
    sentences = asyncio.run(run())
    assert room.sections[0]["intro"] and room.sections[0]["points"] == ["Cache hits"]
    assert sentences[0] == "Hello." and "Quiz me like an interviewer" in asked[-1]


def test_website_furniture_is_dropped_from_pasted_pages():
    from app.ingest import clean_web_text
    page = ["Skip to content", "My path", "Model Landscape", "A shortlist is provisional.", "Read more", "(c) footer", "© 2026 Someone"]
    cleaned = clean_web_text("\n".join(page * 3))
    assert "Skip to content" not in cleaned and "Read more" not in cleaned and "2026" not in cleaned
    assert cleaned.count("My path") == 1 and cleaned.startswith("My path")
    assert clean_web_text("Plain notes.\nTrue\nFalse") == "Plain notes.\nTrue\nFalse"


def test_reaction_tags_are_spoken_but_never_shown():
    from app.classroom import shown, voiced
    line = "Oh, nice [chuckle] you got it. [pause] [Laugh] Next."
    assert voiced(line) == "Oh, nice [chuckle] you got it. [Laugh] Next."
    assert shown(line) == "Oh, nice you got it. Next."
    assert shown("[laugh]") == ""


def test_a_pause_mid_sentence_is_not_the_end():
    from app.classroom import finished_by_rule
    for cut in ["I think it depends on the", "Well, um...", "It matters because", "You look at the task,", "Wait"]:
        assert finished_by_rule(cut) is False, cut
    for done in ["Yes.", "Continue.", "Pause the class", "Wait for 3 minutes", ""]:
        assert finished_by_rule(done) is True, done
    assert finished_by_rule("Why does the budget matter?") is None     # left to the model


def test_check_in_answers():
    from app.classroom import means_go_on
    for yes in ["Yes.", "Yeah, got it.", "Makes sense, go on.", "No doubts, continue.", "Okay", "I understand."]:
        assert means_go_on(yes), yes
    for more in ["No.", "Not really.", "I didn't understand that.", "Yes, but why Tamil?", "Okay, can you explain again?",
                 "I have a doubt.", "What is a shortlist?", "It means the task decides which model is best."]:
        assert not means_go_on(more), more


def test_testers_need_the_access_code(monkeypatch):
    from app import main
    monkeypatch.setattr(config, "TEST_ACCESS_CODE", "letmein123")
    monkeypatch.setattr(config, "PUBLIC_URL", "https://testserver")
    main._wrong_codes.clear()
    with TestClient(app, base_url="https://testserver") as c:
        assert "Access code" in c.get("/api/auth/google/start").text
        assert c.post("/api/auth/test", data={"name": "Ann", "code": "nope"}).status_code == 401
        assert c.get("/api/auth/me").status_code == 401
        r = c.post("/api/auth/test", data={"name": "Ann", "code": "letmein123"}, follow_redirects=False)
        assert r.status_code == 303 and r.headers["location"] == "/app"
        assert c.get("/api/auth/me").json()["name"] == "Ann"
        for _ in range(8):
            c.post("/api/auth/test", data={"name": "x", "code": "nope"})
        assert c.post("/api/auth/test", data={"name": "x", "code": "letmein123"}).status_code == 429
