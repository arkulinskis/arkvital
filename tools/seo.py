"""Search-engine and AI-assistant files for arkvital.com. Re-run after adding a page, a book or a live app.

    python tools/seo.py

Writes robots.txt, sitemap.xml, llms.txt and apps.html (the "Lab" page, all apps with a Featured row) at the site root, adds share tags
(Open Graph + Twitter card) to pages that don't have them yet, Person / Organization structured data on the home page,
and rewrites the home page JSON-LD. The app list comes from APP_MAKER/apps.json (live
address) and APP_MAKER/seo/apps/<key>.json (description, category).

Why: every app links back to arkvital.com and names "Arkvital" as its publisher. The directory links back to each app
and the structured data uses the same @id, so search engines can join the apps and the studio into one entity.
"""
import datetime
import html
import json
import pathlib
import re
import subprocess
import sys

SITE = "https://arkvital.com"
HERE = pathlib.Path(__file__).resolve().parent.parent
MAKER = HERE.parent / "APP_MAKER"
TODAY = datetime.date.today().isoformat()
LINKEDIN = "https://www.linkedin.com/in/vitalijsarkulinskis/"
GITHUB = "https://github.com/arkulinskis"
# Apps left out of the public directory: Addanapp is the parent company (linked on its own), Image Enhancer is a
# private API. Apps with "board": false in apps.json are left out too. YourUpskill waits until yourupskill.com
# answers (DNS not set up yet, 2026-12-07).
SKIP_APPS = {"addanapp", "imageenhancer", "yourupskill"}
# Public address when it differs from apps.json (planplate.com runs the live PlanPlate business).
PUBLIC_URL = {"restres": "https://planplate.com"}
# Lab page: the products most relevant to product work, shown first (2026-12-07). They are left out of the groups below.
# Agent Studio (pitchrxchainge) waits until pitch-for-rxchainge.anvil.app answers again (404 on 2026-12-07); add it back after "autoagile".
FEATURED = ["clearstone", "robointern", "sheetsmith", "autoagile", "restres", "vitalrpa"]
# Lab groups = the four Addanapp hubs and their sections, from APP_MAKER/portfolio.json (approved 2026-12-15).
# Apps listed there under "hidden" never appear; apps in no hub fall into the last section.
PORTFOLIO = json.loads((MAKER / "portfolio.json").read_text(encoding="utf-8"))
HUBS = PORTFOLIO["hubs"]
SECTION_OF = {k: (h, sec) for h in HUBS for sec in h["sections"] for k in sec["apps"]}
# Addresses still waiting for their HTTPS certificate (APP_MAKER/dns/certs_pending.py): labelled so visitors know why.
try:
    CERT_PENDING = set(json.loads((MAKER / "cert_pending.json").read_text(encoding="utf-8"))["pending"])
except OSError:
    CERT_PENDING = set()
PENDING_TIP = "This new address is waiting for its security certificate. It should open within a few days."


def pending_tag(host):
    return ('<span class="cert-pending" title="%s">Certificate pending</span>' % PENDING_TIP) if host in CERT_PENDING else ""
PAGES = ["index.html", "work.html", "3d-timeline.html", "consulting.html", "apps.html", "blogs.html", "blog_1.html", "blog_2.html", "blog_3.html", "privacy.html"]
AI_BOTS = ["GPTBot", "OAI-SearchBot", "ChatGPT-User", "ClaudeBot", "Claude-SearchBot", "Claude-User", "PerplexityBot",
           "Perplexity-User", "Google-Extended", "Applebot-Extended", "Amazonbot", "meta-externalagent", "DuckAssistBot",
           "MistralAI-User", "CCBot"]


def read(p):
    return (HERE / p).read_text(encoding="utf-8")


def meta(text, pat):
    m = re.search(pat, text, re.S | re.I)
    return html.unescape(m.group(1).strip()) if m else ""


def url_of(page):
    return SITE + "/" if page == "index.html" else SITE + "/" + page


def robots():
    lines = ["# robots.txt for arkvital.com. Search engines and AI assistants are welcome to read and cite this site.",
             "User-agent: *", "Allow: /", "", "# AI search and answer engines, named so it's clear they are welcome too"]
    lines += ["User-agent: %s" % b for b in AI_BOTS] + ["Allow: /", "", "Sitemap: %s/sitemap.xml" % SITE, ""]
    return "\n".join(lines)


def changed(p):
    """Last commit date of a file, so lastmod only moves when the page really changes (today if uncommitted)."""
    try:
        dirty = subprocess.run(["git", "-C", str(HERE), "status", "--porcelain", "--", p], capture_output=True, text=True).stdout.strip()
        day = subprocess.run(["git", "-C", str(HERE), "log", "-1", "--format=%cs", "--", p], capture_output=True, text=True).stdout.strip()
    except OSError:
        return TODAY
    return TODAY if dirty or not day else day


LANGS = ["en", "fr", "es", "ru", "lv"]  # translated copies in /<lang>/ come from tools/i18n.py


def lang_url(lang, p):
    return url_of(p) if lang == "en" else SITE + "/%s/" % lang + ("" if p == "index.html" else p)


def sitemap():
    rows = []
    for p in PAGES:
        alts = "".join('<xhtml:link rel="alternate" hreflang="%s" href="%s"/>' % (l, lang_url(l, p)) for l in LANGS)
        alts += '<xhtml:link rel="alternate" hreflang="x-default" href="%s"/>' % url_of(p)
        pri = "1.0" if p == "index.html" else "0.8" if p == "apps.html" else "0.7"
        for l in LANGS:
            if l != "en" and not (HERE / l / p).exists():
                continue
            day = changed(p) if l == "en" else max(changed(p), changed(l + "/" + p))
            rows.append("<url><loc>%s</loc><lastmod>%s</lastmod><priority>%s</priority>%s</url>"
                        % (lang_url(l, p), day, pri if l == "en" else "%.1f" % (float(pri) - 0.1), alts))
    for pdf in sorted((HERE / "books").glob("*.pdf")):
        rows.append("<url><loc>%s/books/%s</loc><lastmod>%s</lastmod><priority>0.6</priority></url>" % (SITE, pdf.name, changed("books/" + pdf.name)))
        epub = pdf.with_suffix(".epub")
        if epub.exists():
            rows.append("<url><loc>%s/books/%s</loc><lastmod>%s</lastmod><priority>0.5</priority></url>" % (SITE, epub.name, changed("books/" + epub.name)))
    return ('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n'
            + "\n".join(rows) + "\n</urlset>\n")


def app_list():
    """Live public apps: dicts with key, name, url, host, tagline, description, category, free."""
    out = []
    try:
        reg = json.loads((MAKER / "apps.json").read_text(encoding="utf-8"))["apps"]
    except OSError:
        return out
    for key, a in sorted(reg.items(), key=lambda kv: kv[1]["name"].lower()):
        f = MAKER / "seo" / "apps" / (key + ".json")
        if not a.get("url") or not f.exists() or key in SKIP_APPS or a.get("board") is False or key in PORTFOLIO["hidden"] or key in PORTFOLIO["hub_apps"]:
            continue
        d = json.loads(f.read_text(encoding="utf-8"))
        url = PUBLIC_URL.get(key, a["url"]).rstrip("/") + "/"
        out.append({"key": key, "name": a["name"], "url": url, "host": url.split("//", 1)[1].rstrip("/"),
                    "tagline": d.get("tagline", ""), "description": d["description"],
                    "category": d.get("category"), "free": d.get("free") is True})
    return out


def apps():
    return ["- [%s](%s): %s" % (a["name"], a["url"], a["description"]) for a in app_list()]



BOOK_TITLES = {"adds-up-to-180": "Adds Up to 180", "addicted-to-hope": "Addicted to Hope"}
BOOK_LANGS = {"fr": "French", "ru": "Russian", "lv": "Latvian", "es": "Spanish"}


def book_name(stem):
    """'addicted-to-hope-fr' -> 'Accro à l'espoir (French edition of Addicted to Hope)'."""
    sys.path.insert(0, str(HERE / "tools"))
    from i18n import BOOK_EDITIONS
    base, _, lang = stem.rpartition("-")
    if lang in BOOK_LANGS and base in BOOK_TITLES:
        title = BOOK_EDITIONS.get(lang, {}).get(base, (BOOK_TITLES[base],))[0]
        return "%s (%s edition of %s)" % (title, BOOK_LANGS[lang], BOOK_TITLES[base])
    return BOOK_TITLES.get(stem, stem.replace("-", " ").title())

def llms():
    idx = read("index.html")
    desc = meta(idx, r'<meta name="description" content="([^"]*)"')
    out = ["# Vitalijs Arkulinskis (Arkvital)", "", "> " + desc, "",
           "Arkvital is the Montreal studio of Vitalijs Arkulinskis. Its parent company is Addanapp (https://addanapp.com). Arkvital publishes the web apps below; each one has an /about page and an /llms.txt with more detail.", "",
           "The site is in English, with full translations in French (%s/fr/), Spanish (%s/es/), Russian (%s/ru/) and Latvian (%s/lv/)." % (SITE, SITE, SITE, SITE), "",
           "## Pages", ""]
    for p in PAGES:
        t = meta(read(p), r"<title>(.*?)</title>")
        out.append("- [%s](%s)" % (t, url_of(p)))
    books = sorted((HERE / "books").glob("*.pdf"))
    if books:
        out += ["", "## Free books", ""]
        for b in books:
            name = book_name(b.stem)
            out.append("- [%s](%s/books/%s)" % (name, SITE, b.name))
            if b.with_suffix(".epub").exists():
                out.append("- [%s (EPUB)](%s/books/%s)" % (name, SITE, b.with_suffix(".epub").name))
    a = apps()
    if a:
        out += ["", "## Apps by Arkvital", "", "The same list as a web page: %s/apps.html" % SITE, ""] + a
    out += ["", "Contact: arkvital@outlook.com", ""]
    return "\n".join(out)


def share_tags(page, text):
    if 'property="og:image"' in text:
        return text
    title = meta(text, r"<title>(.*?)</title>")
    desc = meta(text, r'<meta name="description" content="([^"]*)"')
    e = lambda s: html.escape(s, quote=True)
    tags = ('<meta property="og:title" content="%s"><meta property="og:description" content="%s">'
            '<meta property="og:image" content="%s/assets/img/og.jpg"><meta property="og:url" content="%s">'
            '<meta property="og:type" content="%s"><meta property="og:site_name" content="Arkvital">'
            '<meta name="twitter:card" content="summary_large_image">'
            % (e(title), e(desc), SITE, url_of(page), "article" if page.startswith("blog_") else "website"))
    return re.sub(r'(<link rel="canonical" href="[^"]*">)', lambda m: m.group(1) + tags, text, count=1)


def ld_tag(ld):
    return '<script type="application/ld+json">%s</script>' % json.dumps(ld, ensure_ascii=False).replace("</", "<\\/")


ORG = {"@type": "Organization", "@id": SITE + "/#org", "name": "Arkvital", "url": SITE + "/", "email": "arkvital@outlook.com",
       "logo": SITE + "/assets/img/logo-ark.svg", "founder": {"@id": SITE + "/#person"},
       "address": {"@type": "PostalAddress", "addressLocality": "Montreal", "addressRegion": "QC", "addressCountry": "CA"},
       "parentOrganization": {"@type": "Organization", "@id": "https://addanapp.com/#org", "name": "Addanapp",
                              "url": "https://addanapp.com/", "sameAs": ["https://www.youtube.com/@addanapp"]},
       "sameAs": [GITHUB]}


def person_ld(text):
    """Person + Organization + WebSite on the home page. Rewritten every run so it stays current."""
    desc = meta(text, r'<meta name="description" content="([^"]*)"')
    ld = {"@context": "https://schema.org", "@graph": [
        {"@type": "Person", "@id": SITE + "/#person", "name": "Vitalijs Arkulinskis", "alternateName": ["Arkvital", "Виталий Аркулинский", "Vitālijs Arkulinskis"],
         "url": SITE + "/", "image": SITE + "/assets/img/og.jpg", "description": desc,
         "worksFor": {"@id": SITE + "/#org"}, "sameAs": [LINKEDIN, GITHUB],
         "jobTitle": "Technical Product Manager",
         "knowsAbout": ["Product management", "SaaS", "Data platforms", "Data analytics", "Machine learning",
                        "AI products", "APIs", "Python", "SQL", "Agile delivery", "Process automation"],
         "address": {"@type": "PostalAddress", "addressLocality": "Montreal", "addressRegion": "QC", "addressCountry": "CA"}},
        ORG,
        {"@type": "WebSite", "@id": SITE + "/#site", "url": SITE + "/", "name": "Arkvital", "inLanguage": LANGS,
         "publisher": {"@id": SITE + "/#org"}}]}
    text = re.sub(r'<script type="application/ld\+json">.*?</script>\n?', "", text, flags=re.S)
    return text.replace("</head>", ld_tag(ld) + "\n</head>", 1)


def slug(label):
    return re.sub(r"[^a-z]+", "-", label.lower()).strip("-")


def group_of(a):
    """'ArviFun · Games': the app's hub and section (portfolio.json)."""
    h, sec = SECTION_OF.get(a["key"], (HUBS[-1], HUBS[-1]["sections"][-1]))
    return "%s · %s" % (h["name"], sec["name"])


HOME_START, HOME_END = "<!-- apps:start -->", "<!-- apps:end -->"
HOME_OLD = '  <section class="section"><div class="wrap"><div class="section-head"><p class="kicker">My work through Addanapp</p>'


def home_picks(text, apps):
    """Home page: three apps (random in the browser via site.js; a fixed three for crawlers and no-JS), Shuffle, See all."""
    e = lambda x: html.escape(x, quote=True)
    if HOME_START not in text:
        i = text.index(HOME_OLD)
        j = text.index("</section>", i) + len("</section>")
        text = text[:i] + "  " + HOME_START + HOME_END + text[j:]
    have = [a for a in apps if (HERE / "assets" / "img" / "apps" / (a["key"] + ".webp")).exists()]
    n = datetime.date.today().toordinal()
    first = [have[(n * 7 + k * 19) % len(have)] for k in range(3)] if len(have) >= 3 else have
    cards = "".join(
        '<a class="project app-pick" data-key="%s" href="%s" target="_blank" rel="noopener">'
        '<img src="assets/img/apps/%s.webp" alt="" width="720" height="450" loading="lazy">'
        '<div><span class="project-type">%s</span><h3>%s</h3><p>%s</p><span class="project-link">%s ↗</span>%s</div></a>'
        % (e(a["key"]), e(a["url"]), e(a["key"]), e(group_of(a)), e(a["name"]), e(a["description"]), e(a["host"]),
           pending_tag(a["host"])) for a in first)
    data = json.dumps([{"key": a["key"], "name": a["name"], "url": a["url"], "host": a["host"], "description": a["description"],
                        "group": group_of(a), "pending": a["host"] in CERT_PENDING} for a in have], ensure_ascii=False).replace("</", "<\\/")
    block = ('<section class="section home-apps" aria-labelledby="home-apps-h"><div class="wrap"><div class="section-head">'
             '<p class="kicker">My work through Addanapp</p><h2 id="home-apps-h">From restaurant bookings to music theory games.</h2>'
             '<p class="lead">I’ve built %d live apps for businesses, learners, families and creators. Here are three, picked at random.</p></div>'
             '<div class="projects" data-app-picks>%s</div>'
             '<div class="section-end apps-actions"><button class="btn btn-ghost" type="button" data-app-shuffle hidden>Shuffle <span aria-hidden="true">↻</span></button>'
             '<a class="btn btn-primary" href="apps.html">See all %d apps <span aria-hidden="true">→</span></a>'
             '<a class="text-link" href="projects.html">Selected work <span aria-hidden="true">→</span></a>'
             '<span class="visually-hidden" id="app-picks-status" aria-live="polite"></span>'
             '<span class="cert-pending" id="cert-pending-tpl" hidden title="%s">Certificate pending</span></div></div>'
             '<script type="application/json" id="app-picks-data">%s</script></section>' % (len(apps), cards, len(apps), PENDING_TIP, data))
    i, j = text.index(HOME_START) + len(HOME_START), text.index(HOME_END)
    return text[:i] + block + text[j:]


def apps_page(apps):
    """apps.html: every live app grouped by kind, with links back and SoftwareApplication data tied to Arkvital."""
    e = lambda x: html.escape(x, quote=True)
    shell = read("work.html")
    header = shell[shell.index("<body"):shell.index('<main id="main">')]
    header = header.replace('class="page-projects page-work"', 'class="page-projects page-apps"')
    header = header.replace(' aria-current="page" href="work.html"', ' href="work.html"')
    header = header.replace('<a href="apps.html">Lab</a>', '<a aria-current="page" href="apps.html">Lab</a>')
    footer = shell[shell.index("</main>") + len("</main>"):]
    footer = footer.replace('<script src="assets/site.js', '<script src="assets/orbit.js?v=5" defer></script><script src="assets/site.js', 1)
    head = shell[:shell.index("<body")]
    title = "Lab - Vitalijs Arkulinskis"
    desc = ("Lab: %d side products Vitalijs Arkulinskis built to test ideas and learn new technology, from compliance "
            "checklists and ML assistants to learning apps and games." % len(apps))
    head = re.sub(r'<meta name="description" content="[^"]*">', lambda m: '<meta name="description" content="%s">' % e(desc), head)
    head = re.sub(r"<title>.*?</title>", lambda m: "<title>%s</title>" % e(title), head)
    head = re.sub(r'<link rel="canonical".*?<meta name="twitter:card"[^>]*>', "", head, flags=re.S)
    tags = ('<link rel="canonical" href="{s}/apps.html"><meta property="og:title" content="{t}"><meta property="og:description" content="{d}">'
            '<meta property="og:image" content="{s}/assets/img/og.jpg"><meta property="og:url" content="{s}/apps.html">'
            '<meta property="og:type" content="website"><meta property="og:site_name" content="Arkvital">'
            '<meta name="twitter:card" content="summary_large_image">').format(s=SITE, t=e(title), d=e(desc))
    head = head.replace('<link rel="icon"', tags + '<link rel="icon"', 1)
    head = re.sub(r'\s*<script type="application/ld\+json">.*?</script>', "", head, flags=re.S)

    feat = [a for k in FEATURED for a in apps if a["key"] == k]
    by_key = {a["key"]: a for a in apps}
    placed = set(SECTION_OF)
    stray = [a for a in apps if a["key"] not in placed]  # live but not in portfolio.json yet: last section

    def cards_of(items):
        out = []
        for a in items:
            free = '<span class="app-free">Free</span>' if a["free"] else ""
            shot = ('<img class="app-shot" src="assets/img/apps/%s.webp" alt="" width="720" height="450" loading="lazy">' % e(a["key"])
                    if (HERE / "assets" / "img" / "apps" / (a["key"] + ".webp")).exists() else "")
            out.append('<li class="app-card">%s<div class="app-body"><h3><a href="%s" target="_blank" rel="noopener">%s</a></h3><p>%s</p>'
                       '<span class="app-host">%s ↗</span>%s%s</div></li>' % (shot, e(a["url"]), e(a["name"]), e(a["description"]), e(a["host"]),
                                                                       pending_tag(a["host"]), free))
        return "".join(out)

    parts, hubs_in = [], []
    if feat:
        parts.append('<section class="app-group" id="featured" aria-labelledby="featured-h"><h2 id="featured-h">Featured <span>%d</span></h2>'
                     '<ul class="app-dir">%s</ul></section>' % (len(feat), cards_of(feat)))
    for hi, h in enumerate(HUBS):
        secs = []
        for si, sec in enumerate(h["sections"]):
            items = [by_key[k] for k in sec["apps"] if k in by_key]
            if hi == len(HUBS) - 1 and si == len(h["sections"]) - 1:
                items += stray
            if items:
                secs.append((sec, items))
        n = sum(len(i) for _s, i in secs)
        if not n:
            continue
        hubs_in.append((h, n))
        link = ('<a href="https://%s/" target="_blank" rel="noopener">%s ↗</a>%s' % (e(h["domain"]), e(h["domain"]), pending_tag(h["domain"]))
                if h["key"] != "arkvital" else '<span>arkvital.com</span>')
        body = "".join('<div class="hub-sec"><h3>%s <span>%d</span></h3><ul class="app-dir">%s</ul></div>'
                       % (e(sec["name"]), len(items), cards_of(items)) for sec, items in secs)
        parts.append('<section class="app-group hub-group" id="%s" aria-labelledby="%s-h"><h2 id="%s-h">%s <span>%d</span></h2>'
                     '<p class="hub-about"><strong>%s.</strong> %s %s</p>%s</section>'
                     % (h["key"], h["key"], h["key"], e(h["name"]), n, e(h["line"]), e(h["about"]), link, body))
    jump = (('<a href="#featured">Featured</a>' if feat else "")
            + "".join('<a href="#%s">%s</a>' % (h["key"], e(h["name"])) for h, n in hubs_in))
    hub_cards = "".join('<li><a class="hub-card" href="#%s"><strong>%s</strong><span class="hub-line">%s</span>'
                        '<span class="hub-n">%d apps</span></a></li>' % (h["key"], e(h["name"]), e(h["line"]), n) for h, n in hubs_in)
    HUB_COLORS = {"yourupskill": "#4f46e5", "arvifun": "#c2410c", "arvioffice": "#1f4d3a", "arkvital": "#a16207"}
    orbit_data = {"center": {"name": "Addanapp"}, "hubs": [
        {"key": h["key"], "name": h["name"], "domain": h["domain"], "pending": h["domain"] in CERT_PENDING,
         "line": h["line"], "color": HUB_COLORS.get(h["key"], "#555"),
         "sections": [{"name": sec["name"], "apps": [{"key": k, "name": by_key[k]["name"], "url": by_key[k]["url"], "host": by_key[k]["host"],
                                                      "pending": by_key[k]["host"] in CERT_PENDING}
                                                     for k in sec["apps"] if k in by_key]} for sec in h["sections"]]}
        for h, n in hubs_in]}
    orbit = ('<div class="orbit-wrap"><canvas class="orbit" id="orbit"></canvas>'
             '<p class="orbit-hint">Pick a home to fly to it and see its apps. Drag to turn, click an app to open its site.</p>'
             '<span class="cert-pending" id="cert-pending-tpl" hidden title="%s">Certificate pending</span>'
             '<div id="orbit-words" hidden><span data-k="all">All homes</span><span data-k="zoomIn">Zoom in</span>'
             '<span data-k="zoomOut">Zoom out</span><span data-k="close">Back to all homes</span><span data-k="soon">Opens soon</span>'
             '<span data-k="visit">Visit</span><span data-k="list">See them in the list</span>'
             '<span data-k="nav">Portfolio navigator</span><span data-k="apps">{n} apps</span></div>'
             '<script type="application/json" id="orbit-data">%s</script></div>'
             % (PENDING_TIP, json.dumps(orbit_data, ensure_ascii=False).replace("</", "<\\/")))
    intro = ('<section class="section hubs-intro" aria-labelledby="hubs-h"><div class="wrap"><div class="section-head"><p class="kicker">How the Lab is organised</p>'
             '<h2 id="hubs-h">Four homes, one maker.</h2><p class="lead">The apps grew past seventy, so each one now lives in one of four homes, '
             'grouped by what it helps you do. Addanapp builds them all; each home has its own address.</p></div>'
             '%s<ul class="hub-cards">%s</ul></div></section>\n' % (orbit, hub_cards))
    parts = "\n".join(parts)

    main = ('<main id="main">\n'
            '  <section class="page-hero page-hero-projects photo-band"><figure class="band-media projects-hero-media" data-parallax="band" aria-hidden="true">'
            '<img src="assets/img/sofa.webp" alt="" fetchpriority="high"></figure><div class="wrap narrow"><nav class="breadcrumbs" aria-label="Breadcrumb"><a href="index.html">Home</a>'
            '<span aria-hidden="true">/</span><span aria-current="page">Lab</span></nav>'
            '<p class="kicker">Side products</p><h1>Lab</h1>'
            '<p class="lead">Side products I build to test ideas and learn new technology. My professional work is on the <a href="work.html">Work page</a>.</p>'
            '<p class="lab-count">%d live web apps. They all run in the browser, with nothing to install.</p>'
            '<nav class="app-jump" aria-label="App groups">%s</nav></div></section>\n  %s'
            '  <section class="section section-tint apps-section"><div class="wrap">%s</div></section>\n'
            '  <section class="section"><div class="wrap split-callout"><div><p class="kicker">Looking for my product work?</p><h2>Case studies are on the Work page.</h2></div>'
            '<div><p>An $8M analytics platform, a B2B documentation SaaS, AI use cases, my own SaaS products and mapping software.</p>'
            '<a class="btn btn-primary" href="work.html">View my work →</a></div></div></section>\n'
            '</main>' % (len(apps), jump, intro, parts))

    ld = {"@context": "https://schema.org", "@graph": [
        {"@type": "CollectionPage", "@id": SITE + "/apps.html#page", "url": SITE + "/apps.html", "name": title, "description": desc,
         "isPartOf": {"@id": SITE + "/#site"}, "about": {"@id": SITE + "/#org"}, "mainEntity": {"@id": SITE + "/apps.html#list"},
         "breadcrumb": {"@type": "BreadcrumbList", "itemListElement": [
             {"@type": "ListItem", "position": 1, "name": "Home", "item": SITE + "/"},
             {"@type": "ListItem", "position": 2, "name": "Lab", "item": SITE + "/apps.html"}]}},
        {"@type": "ItemList", "@id": SITE + "/apps.html#list", "name": "Lab: apps by Vitalijs Arkulinskis", "numberOfItems": len(apps),
         "itemListElement": [{"@type": "ListItem", "position": i + 1, "item": {
             "@type": "SoftwareApplication", "@id": a["url"] + "#app", "name": a["name"], "url": a["url"], "description": a["description"],
             "applicationCategory": a["category"] or "UtilitiesApplication", "operatingSystem": "Web browser",
             "publisher": {"@id": SITE + "/#org"}, "author": {"@id": SITE + "/#person"}}} for i, a in enumerate(apps)]},
        ORG]}
    head = head.replace("</head>", ld_tag(ld) + "\n</head>", 1)
    import i18n  # same language menu and hreflang links the translation build adds
    return i18n.add_hreflang(i18n.add_switcher(head + header + main + footer, "en", "apps.html"), "apps.html")


FOOTER_FROM = '<a href="projects.html">Selected work</a><a href="blogs.html">'
FOOTER_TO = '<a href="projects.html">Selected work</a><a href="apps.html">All apps</a><a href="blogs.html">'
PROJECTS_FROM = '<a class="text-link" href="https://addanapp.com/#work" target="_blank" rel="noopener">See the full portfolio on Addanapp ↗</a>'
GRID_END = '  </div></div></section>\n  <section class="section"><div class="wrap split-callout">'


def links(page, text, n):
    """'All apps' in the footer of every page, and on Selected work under the intro and after the grid."""
    if FOOTER_TO not in text:
        text = text.replace(FOOTER_FROM, FOOTER_TO, 1)
    if page == "projects.html":
        text = re.sub(r'<p class="apps-more">.*?</p>', "", text)
        text = re.sub(r'<a class="text-link apps-link"[^>]*>.*?</a> ', "", text)
        text = text.replace(PROJECTS_FROM, '<a class="text-link apps-link" href="apps.html">See all %d apps →</a> ' % n + PROJECTS_FROM, 1)
        text = text.replace(GRID_END, '  </div><p class="apps-more"><a class="btn btn-ghost" href="apps.html">Browse all %d apps →</a></p></div></section>\n'
                                      '  <section class="section"><div class="wrap split-callout">' % n, 1)
    return text


def write(p, text):
    path = HERE / p
    old = path.read_text(encoding="utf-8") if path.exists() else None
    if old != text:
        path.write_text(text, encoding="utf-8", newline="\n")
        print("wrote", p)


if __name__ == "__main__":
    app_rows = app_list()
    write("apps.html", apps_page(app_rows))
    for p in PAGES + ["404.html"]:
        t = read(p)
        t2 = t
        if p in PAGES and p != "apps.html":
            t2 = share_tags(p, t2)
        if p == "index.html":
            t2 = person_ld(home_picks(t2, app_rows) if HOME_START in t2 else t2)
        if t2 != t:
            write(p, t2)
    write("robots.txt", robots())
    write("sitemap.xml", sitemap())
    write("llms.txt", llms())
    # translated copies (/fr/ /es/ /ru/ /lv/) are rebuilt from the English pages just written
    import i18n
    i18n.build()
