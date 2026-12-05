"""Upload the audiobooks (Documents/CLAUDE/audiobooks, made by audiobook.py) to Cloudflare R2.

    python tools/books/audiobook_r2.py [edition ...] [--dry-run]

Bucket "arkvital-media" (the same one as the apps' music), served by the arkvital-media Worker
(APP_MAKER/media/cloudflare/worker.js, which allows books/<edition>/...):
    books/<edition>/NN.mp3          chapter tracks (the Listen player on blogs.html streams these)
    books/<edition>/<edition>.m4b   whole book with chapters (?dl=1 downloads it)
    books/<edition>/chapters.json   title, hours, m4b size, [{n, title, seconds}] for the player
Edition = adds-up-to-180, addicted-to-hope-fr, ... Uploads go through wrangler (logged in on this PC).
tools/books/.audiobook-r2.json remembers what went up (by size + mtime) so reruns only send changes;
cache is 7 days, so a re-voiced chapter can take that long to reach people who already played it.
"""
import json, shutil, subprocess, sys, threading, time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HERE = Path(__file__).resolve().parent
SRC = HERE.parents[2] / "audiobooks"
STATE = HERE / ".audiobook-r2.json"
BUCKET = "arkvital-media"
BASE = "https://arkvital-media.addanapp.workers.dev/"
AUDIO_CACHE = "public, max-age=604800"


def editions():
    return sorted(p.name for p in SRC.iterdir() if (p / "chapters.json").exists() and not p.name.startswith("_"))


def manifest(ed):
    """chapters.json for the web: R2 keys instead of local file names."""
    d = json.loads((SRC / ed / "chapters.json").read_text(encoding="utf-8"))
    m4b = SRC / ed / f"{ed}.m4b"
    return dict(title=d["title"], hours=d["hours"], m4b=f"{ed}.m4b", m4b_mb=round(m4b.stat().st_size / 1e6),
                chapters=[dict(n=i, title=c["title"], file=f"{i:02d}.mp3", seconds=round(c["seconds"]))
                          for i, c in enumerate(d["chapters"], 1)])


def files(ed):
    d = json.loads((SRC / ed / "chapters.json").read_text(encoding="utf-8"))
    out = [(SRC / ed / "tracks" / c["file"], f"books/{ed}/{i:02d}.mp3", "audio/mpeg", AUDIO_CACHE)
           for i, c in enumerate(d["chapters"], 1)]
    out.append((SRC / ed / f"{ed}.m4b", f"books/{ed}/{ed}.m4b", "audio/mp4", AUDIO_CACHE))
    web = SRC / ed / "chapters.web.json"
    web.write_text(json.dumps(manifest(ed), ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    out.append((web, f"books/{ed}/chapters.json", "application/json; charset=utf-8", "public, max-age=3600"))
    return out


def sig(p):
    st = p.stat()
    return f"{st.st_size}:{int(st.st_mtime)}" if not p.name.endswith(".json") else p.read_text(encoding="utf-8")


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    dry = "--dry-run" in sys.argv
    state = json.loads(STATE.read_text(encoding="utf-8")) if STATE.exists() else {}
    todo = [f for ed in (args or editions()) for f in files(ed) if state.get(f[1]) != sig(f[0])]
    print(f"{len(todo)} files to upload, {sum(f[0].stat().st_size for f in todo) / 1e6:,.0f} MB", flush=True)
    if dry:
        return
    npx = shutil.which("npx.cmd") or shutil.which("npx")
    lock, failed = threading.Lock(), []

    def put(f):
        path, key, ctype, cache = f
        for attempt in range(5):
            r = subprocess.run([npx, "--yes", "wrangler@4", "r2", "object", "put", f"{BUCKET}/{key}", "--file", str(path),
                                "--content-type", ctype, "--cache-control", cache, "--remote"],
                               capture_output=True, text=True, encoding="utf-8", errors="replace")
            if not r.returncode:
                break
            time.sleep(4 * (attempt + 1))
        else:
            failed.append(key)
            print(f"  FAILED {key}: {(r.stdout + r.stderr)[-400:]}", flush=True)
            return
        with lock:
            state[key] = sig(path)
            STATE.write_text(json.dumps(state, indent=0), encoding="utf-8")
            print(f"  {key} {path.stat().st_size / 1e6:.1f} MB", flush=True)

    with ThreadPoolExecutor(max_workers=4) as pool:
        list(pool.map(put, todo))
    print("FAILED: %d (run again)" % len(failed) if failed else "all uploaded", flush=True)


if __name__ == "__main__":
    main()
