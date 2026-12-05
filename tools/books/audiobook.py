"""Audiobook editions of both books in every language they exist in (EN, FR, RU, LV).

    python tools/books/audiobook.py [lang ...] [--book 180|hope] [--only N] [--sample]

Reads the same manuscripts the PDFs/EPUBs are built from, splits them into tracks (one per part and
chapter), voices each track and writes, per book and language, to Documents/CLAUDE/audiobooks/<slug>[-lang]/:
    tracks/NN Title.mp3     one MP3 per chapter (mono 64 kbps, tagged, cover art)
    <slug>[-lang].m4b       the whole book with chapter markers and cover
    script/NN.txt           the exact text that was spoken (for checking)

Voices: English = Kokoro af_bella on the local GPU (same voice as the reels). French, Russian and
Latvian = Microsoft neural voices through edge-tts (Kokoro has no Russian or Latvian), the same three
as the Addanapp pitch videos. Tracks already voiced are skipped (delete a script/NN.txt + its mp3 to redo).
The table of contents and the source lists are not read; a closing track points to the PDF instead.
"""
import argparse, asyncio, json, re, subprocess, sys, tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]          # Documents/CLAUDE
OUT = ROOT / "audiobooks"

BOOKS = {
    "180": dict(slug="adds-up-to-180", en=ROOT / "adds-up-to-180/Adds-Up-To-180.md", track_level=2,
                skip_en=["Contents", "Appendix B: Sources, Checked"]),
    "hope": dict(slug="addicted-to-hope", en=ROOT / "addicted-to-hope/Addicted-To-Hope.md", track_level=3,
                 skip_en=["Notes"]),
}

LANGS = {
    "en": dict(engine="kokoro", voice="af_bella", author="Arkvital", reader="Read by Bella, a Kokoro AI voice",
               closing="The research behind this book, with every source checked, is listed in the free PDF and "
                       "ebook editions at arkvital dot com. Thank you for listening.",
               by="by Arkvital", chapter_word="Chapter", track_word="Track"),
    "fr": dict(engine="edge", voice="fr-CA-SylvieNeural", author="Arkvital", reader="Lu par Sylvie, une voix de synthèse",
               closing="Les recherches derrière ce livre, avec chaque source vérifiée, sont listées dans les éditions "
                       "PDF et ebook gratuites sur arkvital point com. Merci de m'avoir écouté.",
               by="par Arkvital"),
    "ru": dict(engine="edge", voice="ru-RU-SvetlanaNeural", author="Arkvital", reader="Читает Светлана, синтезированный голос",
               closing="Исследования, на которых построена эта книга, и все проверенные источники перечислены "
                       "в бесплатных изданиях PDF и EPUB на сайте arkvital точка com. Спасибо, что слушал.",
               by="Arkvital"),
    "lv": dict(engine="edge", voice="lv-LV-EveritaNeural", author="Arkvital", reader="Lasa Everita, sintezēta balss",
               closing="Pētījumi, uz kuriem balstās šī grāmata, un visi pārbaudītie avoti ir uzskaitīti bezmaksas "
                       "PDF un e-grāmatas izdevumos vietnē arkvital punkts com. Paldies, ka klausījies.",
               by="Arkvital"),
}

# How each language should say the big exhale (the books spell it AAH / AAAAHHH).
EXHALE = {"en": ("Aah", "Aaaaaah"), "fr": ("Aah", "Aaaaaah"), "lv": ("Āā", "Āāāāāh"), "ru": ("А-а-ах", "А-а-а-а-ах")}


def src_path(book, lang):
    b = BOOKS[book]
    return b["en"] if lang == "en" else ROOT / f"books-{lang}/{b['slug']}-{lang}.md"


def cover_path(book, lang):
    b = BOOKS[book]
    return b["en"].parent / f"{b['slug']}-cover.png" if lang == "en" else ROOT / f"books-{lang}/{b['slug']}-{lang}-cover.png"


HEAD = re.compile(r"^(#{1,6})\s+(.*\S)\s*$")


def sections(md):
    """[(level, title, body_lines)] with a level-0 front section for text before the first heading."""
    out, cur = [], [0, "", []]
    in_code = False
    for line in md.splitlines():
        if line.strip().startswith("```"):
            in_code = not in_code
            continue
        m = None if in_code else HEAD.match(line)
        if m:
            out.append(cur)
            cur = [len(m.group(1)), m.group(2), []]
        else:
            cur[2].append(line)
    out.append(cur)
    return out


def tracks_for(book, lang):
    """Split a manuscript into tracks. Translations mirror the English heading order, so the English
    headings decide where tracks start and which ones are skipped (by position)."""
    b = BOOKS[book]
    en_secs = sections(b["en"].read_text(encoding="utf-8"))
    secs = sections(src_path(book, lang).read_text(encoding="utf-8"))
    assert len(secs) == len(en_secs), f"{lang}: {len(secs)} headings vs {len(en_secs)} in English"
    L = b["track_level"]
    tracks, skipping = [], False
    for i, ((lvl, title, body), (en_lvl, en_title, _)) in enumerate(zip(secs, en_secs)):
        if i == 0 or (lvl == 1 and i == 1):                       # front matter + book title: own intro track
            continue
        if lvl <= L:
            skipping = en_title in b["skip_en"]
            if not skipping:
                tracks.append(dict(title=clean_inline(title), level=lvl, parts=[("head", title)]))
        elif skipping or not tracks:
            continue
        else:
            tracks[-1]["parts"].append(("sub", title))
        if not skipping and tracks:
            tracks[-1]["parts"].append(("body", "\n".join(body)))
    return tracks


def intro_text(book, lang):
    """Title, subtitle and byline from the top of the manuscript."""
    secs = sections(src_path(book, lang).read_text(encoding="utf-8"))
    title = clean_inline(secs[1][1])
    sub = ""
    for lvl, t, body in secs[1:3]:
        if lvl == 3:
            sub = clean_inline(t)
    if not sub:                                                   # Hope keeps its subtitle in italics
        for line in secs[1][2]:
            s = line.strip()
            if s.startswith("*") and s.endswith("*") and len(s) > 4:
                sub = clean_inline(s)
                break
    L = LANGS[lang]
    return title, [title + ".", sub + "." if sub and not sub.endswith((".", "!", "?")) else sub, L["by"] + ".", L["reader"] + "."]


# ---------------------------------------------------------------- text clean-up

EMOJI = re.compile("[\U0001F000-\U0001FFFF☀-➿️⭐✅❌]")


def clean_inline(s):
    s = re.sub(r"!\[[^\]]*\]\([^)]*\)", "", s)                   # images
    s = re.sub(r"\[([^\]]+)\]\([^)]*\)", r"\1", s)               # links -> text
    s = re.sub(r"https?://\S+", "", s)
    s = re.sub(r"`([^`]*)`", r"\1", s)
    s = re.sub(r"(\*\*|__)(.+?)\1", r"\2", s)
    s = re.sub(r"(?<![\w*])[*_](?!\s)(.+?)(?<!\s)[*_](?![\w*])", r"\1", s)
    s = s.replace("*", "")
    s = EMOJI.sub("", s)
    s = s.replace("→", "").replace("&", " & ").replace("_____", "").replace("____", "").replace("___", "")
    return re.sub(r"\s+", " ", s).strip()


def speakable(text, lang):
    a, long_ = EXHALE[lang]
    text = re.sub(r"\bA{3,}H{2,}\b|\bА{3,}Х{2,}\b", long_, text)
    text = re.sub(r"\bAAH\b", a, text)
    if lang == "en":
        text = text.replace(" & ", " and ").replace(" + ", " plus ")
    elif lang == "fr":
        text = text.replace(" & ", " et ").replace(" + ", " plus ")
    elif lang == "ru":
        text = text.replace(" & ", " и ").replace(" + ", " плюс ")
    elif lang == "lv":
        text = text.replace(" & ", " un ").replace(" + ", " plus ")
    return re.sub(r"\s+", " ", text).strip()


def body_paragraphs(body, lang):
    """Markdown body -> list of spoken paragraphs."""
    paras, cur = [], []

    def flush():
        if cur:
            p = speakable(clean_inline(" ".join(cur)), lang)
            if re.search(r"\w", p):
                paras.append(p)
            cur.clear()

    for raw in body.splitlines():
        line = raw.strip()
        if not line or re.fullmatch(r"[-*_]{3,}", line) or line == ">":
            flush()
            continue
        if line.startswith("|"):                                  # table row -> "a, b, c."
            if re.fullmatch(r"\|?[\s:|-]+\|?", line):
                continue
            flush()
            cells = [clean_inline(c) for c in line.strip("|").split("|")]
            cells = [c for c in cells if c]
            if cells:
                cur.append(", ".join(cells) + ".")
            flush()
            continue
        line = re.sub(r"^>\s?", "", line)
        if re.match(r"^([-*+]|\d+[.)])\s+", line) or re.match(r"^- \[[ x]\]\s+", line):
            flush()                                                # each list item its own sentence
            line = re.sub(r"^- \[[ x]\]\s+", "", line)
            line = re.sub(r"^[-*+]\s+", "", line)
            cur.append(line if re.search(r"[.!?:;…»\"”)]$", clean_inline(line)) else line + ".")
            flush()
            continue
        if not line:
            flush()
            continue
        cur.append(line)
    flush()
    return paras


def track_script(track, lang):
    """[(kind, text)] where kind is head/sub/para, for the voice step and the .txt record."""
    out = []
    for kind, text in track["parts"]:
        if kind == "body":
            out += [("para", p) for p in body_paragraphs(text, lang)]
        else:
            t = speakable(clean_inline(text), lang)
            if t:
                out.append((kind, t if re.search(r"[.!?…]$", t) else t + "."))
    return out


# ---------------------------------------------------------------- voices

SR = 24000
GAP = {"head": 1.1, "sub": 0.8, "para": 0.45}                    # silence after each kind (seconds)
_KOKORO = None


def kokoro_wav(script, voice, wav_path):
    global _KOKORO
    import numpy as np, soundfile as sf
    if _KOKORO is None:
        from kokoro import KPipeline
        _KOKORO = KPipeline(lang_code="a", repo_id="hexgrad/Kokoro-82M")
    pieces = [np.zeros(int(SR * 0.4), dtype=np.float32)]
    for kind, text in script:
        for _, _, audio in _KOKORO(text, voice=voice, speed=1.0, split_pattern=None):
            if audio is not None:
                pieces.append(audio.numpy() if hasattr(audio, "numpy") else audio)
        pieces.append(np.zeros(int(SR * GAP[kind]), dtype=np.float32))
    sf.write(str(wav_path), np.concatenate(pieces), SR)


async def edge_piece(text, voice, path, tries=8):
    import edge_tts
    err = "empty audio"
    for n in range(tries):
        try:
            await asyncio.wait_for(edge_tts.Communicate(text, voice).save(str(path)), timeout=180)
            if path.exists() and path.stat().st_size > 1000:
                return
        except Exception as e:                                     # network hiccups: back off and retry
            err = f"{type(e).__name__} {e}"
        await asyncio.sleep(2 + 3 * n)
    raise RuntimeError(f"edge-tts failed for {path.name}: {err}")


async def edge_wav(script, voice, wav_path, tmp):
    """Voice paragraph groups (~2500 chars, keeps request count down) and join them with silences."""
    groups, cur, size = [], [], 0
    for kind, text in script:
        if kind != "para" or size + len(text) > 2500:
            if cur:
                groups.append(("para", "\n\n".join(cur)))
            cur, size = [], 0
        if kind == "para":
            cur.append(text)
            size += len(text)
        else:
            groups.append((kind, text))
    if cur:
        groups.append(("para", "\n\n".join(cur)))
    sem = asyncio.Semaphore(6)
    files = []

    async def one(i, text):
        p = tmp / f"g{i:03d}.mp3"
        async with sem:
            await edge_piece(text, voice, p)
        return p

    files = await asyncio.gather(*(one(i, t) for i, (_, t) in enumerate(groups)))
    lst = tmp / "list.txt"
    lines = [f"file '{silence(tmp, 0.4)}'"]
    for (kind, _), f in zip(groups, files):
        lines += [f"file '{f.as_posix()}'", f"file '{silence(tmp, GAP[kind])}'"]
    lst.write_text("\n".join(lines), encoding="utf-8")
    ff(["-f", "concat", "-safe", "0", "-i", str(lst), "-ar", str(SR), "-ac", "1", str(wav_path)])


def silence(tmp, sec):
    p = tmp / f"sil{int(sec * 1000)}.mp3"
    if not p.exists():
        ff(["-f", "lavfi", "-i", f"anullsrc=r={SR}:cl=mono", "-t", str(sec), "-c:a", "libmp3lame", "-b:a", "64k", str(p)])
    return p.as_posix()


def ff(args):
    r = subprocess.run(["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", *args], capture_output=True, text=True)
    if r.returncode:
        raise RuntimeError("ffmpeg failed: " + r.stderr[-800:])


def duration(path):
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)],
                       capture_output=True, text=True)
    return float(r.stdout.strip())


# ---------------------------------------------------------------- build

def safe_name(s):
    s = re.sub(r'[<>:"/\\|?*«»„”“\'’]', "", s)
    return re.sub(r"\s+", " ", s).strip()[:70].rstrip(". ")


def build(book, lang, only=None, sample=False):
    b, L = BOOKS[book], LANGS[lang]
    name = b["slug"] if lang == "en" else f"{b['slug']}-{lang}"
    out = OUT / name
    (out / "tracks").mkdir(parents=True, exist_ok=True)
    (out / "script").mkdir(exist_ok=True)
    title, intro = intro_text(book, lang)
    tracks = [dict(title=title, script=[("head", intro[0])] + [("para", t) for t in intro[1:] if t])]
    for t in tracks_for(book, lang):
        tracks.append(dict(title=t["title"], script=track_script(t, lang)))
    tracks.append(dict(title={"en": "Closing", "fr": "Fin", "ru": "Конец", "lv": "Noslēgums"}[lang],
                       script=[("para", L["closing"])]))
    if sample:                                                     # first two minutes-ish of chapter 1
        t = tracks[2]
        tracks = [dict(title=t["title"], script=t["script"][:5])]
        out = OUT / "_samples"
        (out / "tracks").mkdir(parents=True, exist_ok=True)
        (out / "script").mkdir(exist_ok=True)
    cover = cover_path(book, lang)
    total = len(tracks)
    for n, t in enumerate(tracks, 1):
        if only and n not in only:
            continue
        stem = f"{name}" if sample else f"{n:02d} {safe_name(t['title'])}"
        mp3 = out / "tracks" / f"{stem}.mp3"
        txt = out / "script" / (f"{name}.txt" if sample else f"{n:02d}.txt")
        spoken = "\n\n".join(s for _, s in t["script"])
        if mp3.exists() and txt.exists() and txt.read_text(encoding="utf-8") == spoken:
            continue
        print(f"[{name}] {n}/{total} {t['title']} ({len(spoken):,} chars)", flush=True)
        with tempfile.TemporaryDirectory() as td:
            td = Path(td)
            wav = td / "track.wav"
            if L["engine"] == "kokoro":
                kokoro_wav(t["script"], L["voice"], wav)
            else:
                asyncio.run(edge_wav(t["script"], L["voice"], wav, td))
            meta = ["-metadata", f"title={t['title']}", "-metadata", f"album={title}", "-metadata", f"artist={L['author']}",
                    "-metadata", f"track={n}/{total}", "-metadata", "genre=Audiobook", "-metadata", f"language={lang}"]
            ff(["-i", str(wav), "-i", str(cover), "-map", "0:a", "-map", "1:v", "-c:a", "libmp3lame", "-b:a", "64k",
                "-af", "loudnorm=I=-18:TP=-1.5:LRA=11", "-ac", "1", "-c:v", "mjpeg", "-vf", "scale=600:-2",
                "-disposition:v", "attached_pic", "-id3v2_version", "3", *meta, str(mp3)])
        txt.write_text(spoken, encoding="utf-8")
    if not sample and not only:
        m4b(out, name, title, L, cover, tracks)


def m4b(out, name, title, L, cover, tracks):
    files = sorted((out / "tracks").glob("*.mp3"))
    assert len(files) == len(tracks), f"{name}: {len(files)} mp3s for {len(tracks)} tracks (stale files in tracks/?)"
    meta, start, chapters = [";FFMETADATA1", f"title={title}", f"artist={L['author']}", f"album={title}",
                             "genre=Audiobook"], 0, []
    with tempfile.TemporaryDirectory() as td:
        td = Path(td)
        raw = td / "book.pcm"
        with open(raw, "wb") as fh:                               # decode + join raw audio (the concat demuxer
            for f, t in zip(files, tracks):                       # cut books short on mp3s with cover art)
                pcm = subprocess.run(["ffmpeg", "-v", "error", "-i", str(f), "-vn", "-f", "s16le", "-ar", str(SR),
                                      "-ac", "1", "-"], capture_output=True, check=True).stdout
                fh.write(pcm)
                d = len(pcm) / 2 / SR
                meta += ["[CHAPTER]", "TIMEBASE=1/1000", f"START={int(start * 1000)}",
                         f"END={int((start + d) * 1000)}", f"title={t['title']}"]
                chapters.append(dict(title=t["title"], file=f.name, start=round(start, 2), seconds=round(d, 2)))
                start += d
        (td / "meta.txt").write_text("\n".join(meta) + "\n", encoding="utf-8")
        target = out / f"{name}.m4b"
        ff(["-f", "s16le", "-ar", str(SR), "-ac", "1", "-i", str(raw), "-i", str(td / "meta.txt"), "-i", str(cover),
            "-map", "0:a", "-map", "2:v", "-map_metadata", "1", "-map_chapters", "1", "-c:a", "aac", "-b:a", "64k",
            "-c:v", "mjpeg", "-vf", "scale=600:-2", "-disposition:v", "attached_pic",
            "-movflags", "+faststart", "-f", "mp4", str(target)])
        got = duration(target)
        assert abs(got - start) < 5, f"{name}: m4b is {got:.0f}s, tracks add up to {start:.0f}s"
    (out / "chapters.json").write_text(json.dumps(dict(title=title, voice=L["voice"], hours=round(start / 3600, 2),
                                                       chapters=chapters), ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"[{name}] done: {target.name}, {start / 3600:.2f} h, {len(files)} tracks", flush=True)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("langs", nargs="*", default=list(LANGS))
    ap.add_argument("--book", choices=list(BOOKS))
    ap.add_argument("--only", type=int, nargs="*")
    ap.add_argument("--sample", action="store_true")
    ap.add_argument("--dry", action="store_true", help="list tracks and character counts only")
    a = ap.parse_args()
    for lang in a.langs:
        for book in ([a.book] if a.book else list(BOOKS)):
            if a.dry:
                ts = tracks_for(book, lang)
                chars = sum(len(s) for t in ts for _, s in track_script(t, lang))
                print(f"{book}-{lang}: {len(ts)} tracks, {chars:,} chars")
                continue
            build(book, lang, set(a.only) if a.only else None, a.sample)
