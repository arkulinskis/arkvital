"""Builds 3d-timeline.html (English) from work.html's header and footer + the stops below. Then run: python tools/i18n.py build
Dates and durations: months counted like LinkedIn does (first and last month both count). Facts from the CV (EN) unless noted."""
import html, pathlib, re, sys
HERE = pathlib.Path(__file__).resolve().parent.parent; sys.path.insert(0, str(HERE / "tools"))
V = "1"
e = lambda s: html.escape(s, quote=False)
# id, pin place in the 3D world, label on the pin, name, dates, how long, short, (from, to), title, role, number, unit, facts, extra
S = [
 ("s1", "-1.33,-.42,.24", "2010", "McGill and aircraft", "September 2010 to December 2015", "5 years 4 months", "5 yr 4 mo", (2010.67, 2016), "McGill and the aircraft years", "Mechanical engineering student and intern: Bombardier, Dassault Systèmes, McGill", "200+", "CSeries change requests handled", ["Bachelor of Mechanical Engineering, with 2 years of internships", "Mesh reuse method that saved $100k a year", "Software lead for McGill’s underwater robot"], ""),
 ("s2", "-.3,-.4,.2", "2016", "Mattel", "January 2016 to November 2017", "1 year 11 months", "1 yr 11 mo", (2016, 2017.87), "The toy factory", "Cost Engineer, Mattel", "$500k", "in savings negotiated", ["5 product lines, 97% cost compliance", "Pokémon, Call of Duty and Halo toys", "Cost agreements cut from 2 weeks to 3 days"], ""),
 ("s3", ".68,-.42,.35", "2017", "CAE", "November 2017 to August 2021", "3 years 10 months", "3 yr 10 mo", (2017.87, 2021.67), "The flight simulators", "Process Improvement Analyst, then Product Owner, CAE", "4,000+", "manual hours removed", ["Automations in Python, SQL and VBA", "Launched an in-house team with a $1.4M budget", "Budget renewed at $1.7M on results"], ""),
 ("s4", ".78,.12,.47", "2021", "Ixiasoft", "October 2021 to March 2023", "1 year 6 months", "1 yr 6 mo", (2021.75, 2023.25), "The library of releases", "Product Owner, Ixiasoft", "6.6 and 6.7", "two major releases delivered", ["Fast-growing B2B documentation SaaS", "The DITA XML standard turned into usable features", "Yearly roadmap, backlog and UX advice"], 'data-park=".06"'),
 ("s5", "-.6,.16,.27", "2023", "Hydro-Québec", "April 2023 to May 2025", "2 years 2 months", "2 yr 2 mo", (2023.25, 2025.42), "The dam", "Delivery Manager and Product Owner Lead, Hydro-Québec", "$8M", "analytics platform owned", ["30+ people in 5 agile teams", "7 data platform projects, 2 web apps, 10+ dashboards", "Quarterly plans signed off by HR, Finance and Energy"], 'data-park=".12"'),
 ("s6", "-.68,.7,.47", "2025", "Vooban", "July 2025 to March 2026", "9 months", "9 mo", (2025.5, 2026.2), "The AI workshop", "Solutions Architect, Vooban", "2x", "faster emailed purchase requests for a client", ["40+ discovery workshops with three clients", "A forecasting API designed to cut holding costs by 10%", "Every plan adopted with at most minor changes"], ""),
 ("s7", ".12,.7,.5", "2026", "Anvil", "March 2026 to November 2026", "9 months", "9 mo", (2026.2, 2026.92), "The map station", "Product Owner, Anvil", "50+", "stories delivered", ["Map and sensor software built to NATO standards", "120+ item backlog, validated with design", "Later features shrank from 5 stories to 1"], ""),
 ("s8", "1.02,.72,.42", "+", "My own apps", "Alongside the day job", "since 2025", "since 2025", (2025, 0), "My own street", "Founder and builder", "60+", "apps built, one house each on the hill", ["PlanPlate has served 6,000+ restaurant customers", "Clearstone gets apps ready for clients", "Planned, built and tested end to end"], 'data-lane="1"'),
 ("s9", "1.78,.7,.56", "2027", "Back at Vooban", "From 2027", "next stop", "next stop", (2027, 2028.45), "Back at Vooban, in the field", "Forward Deployed AI Strategist, Vooban", "2027", "the next adventure begins", ["Back with the team I worked with in 2025 and 2026", "Working where the client works, not from a distance", "My first stay: 40+ workshops, and every plan adopted"], ""),
 ("s10", "2.44,.62,.44", "→", "The future", "After 2027", "", "", (2028.45, 2029.9), "The track keeps going", "Not built yet, so it is still drawn in light", "Open", "that is the exciting part", ["The rails are laid as far as 2027", "Past this point there is only a sketch, and a tunnel", "If you have an idea for what comes next, tell me"], ""),
]
UI = {"no3d": "This browser cannot draw 3D. The same story is in words below.", "failed": "The pictures did not load. The same story is in words below.", "stop": "Stop the motion", "start": "Start the motion", "evening": "Evening", "daylight": "Daylight", "next": "Next stop", "finish": "See it all"}
def stop(s):
    i, at, n, pin, dates, long, short, (a, b), title, role, big, unit, facts, extra = s
    link = '<a class="tl-link btn btn-primary" href="https://www.linkedin.com/in/vitalijsarkulinskis/" target="_blank" rel="noopener">Write to me on LinkedIn ↗</a>' if i == "s10" else ""
    return (f'<li class="tl-stop" data-id="{i}" data-at="{at}" data-n="{n}" data-from="{a}" data-to="{b}" {extra}><p class="tl-when"><span class="tl-dates">{e(dates)}</span>' + (f'<span class="tl-long">{e(long)}</span><span class="tl-short" hidden>{e(short)}</span>' if long else "") + f'<span class="tl-pin" hidden>{e(pin)}</span></p>'
            f'<h3>{e(title)}</h3><p class="tl-role">{e(role)}</p><p class="tl-big"><b>{e(big)}</b><span>{e(unit)}</span></p><ul>' + "".join(f"<li>{e(f)}</li>" for f in facts) + f'</ul>{link}<button type="button" data-go hidden>See it in 3D</button></li>')
def page():
    t = (HERE / "work.html").read_text(encoding="utf-8"); title = "3D Timeline - Vitalijs Arkulinskis"
    desc = "Ride a model railway through the career of Vitalijs Arkulinskis: McGill, Mattel, CAE, Ixiasoft, Hydro-Québec, Vooban and Anvil, with how long he stayed at each, and Vooban again from 2027."
    q = lambda s: html.escape(s, quote=True); url = "https://arkvital.com/3d-timeline.html"
    head = t[:t.index("<body")]; head = re.sub(r'<meta name="description" content="[^"]*">', f'<meta name="description" content="{q(desc)}">', head); head = re.sub(r"<title>.*?</title>", f"<title>{q(title)}</title>", head)
    head = re.sub(r'<link rel="alternate" hreflang="[^"]*" href="[^"]*">', "", head).replace("https://arkvital.com/work.html", url)
    for k, v in (("og:title", title), ("og:description", desc), ("og:image", "https://arkvital.com/assets/timeline/og.jpg")): head = re.sub(rf'<meta property="{k}" content="[^"]*">', f'<meta property="{k}" content="{q(v)}">', head)
    head = re.sub(r'\s*<script type="application/ld\+json">.*?</script>', "", head, flags=re.S).replace("</head>", f'  <link rel="stylesheet" href="assets/timeline/timeline.css?v={V}">\n</head>')
    header = t[t.index("<body"):t.index('<main id="main">')].replace('class="page-projects page-work"', 'class="page-timeline"').replace(' aria-current="page" href="work.html"', ' href="work.html"').replace('<a class="nav-3d" href="3d-timeline.html">', '<a class="nav-3d" aria-current="page" href="3d-timeline.html">')
    footer = t[t.index("</main>"):].replace('<script src="assets/site.js', f'<script src="assets/timeline/three.min.js" defer></script><script src="assets/timeline/timeline.js?v={V}" defer></script><script src="assets/site.js', 1)
    main = f'''<main id="main">
<section id="tl-stage" aria-label="3D model railway">
 <div id="tl-view"><canvas id="tl-gl" aria-hidden="true"></canvas></div>
 <div id="tl-pins"></div>
 <div class="tl-card off" id="tl-intro"><h1>Ride along, from 2010 to the future</h1><p>My career as a model railway. Every stop is a place I worked, and the bar below shows how long I stayed.</p><div class="tl-row"><button type="button" class="btn btn-primary" id="tl-tour">Start the tour</button><small>Or click any stop</small></div></div>
 <article class="tl-card off" id="tl-info" aria-live="polite"><p class="when"><span class="dates when-d"></span><span class="long"></span></p><h2 tabindex="-1"></h2><p class="role"></p><span class="big"></span><span class="unit"></span><ul></ul><div class="tl-row"><a class="btn" id="tl-link" hidden></a><button type="button" class="btn btn-ghost" id="tl-prev">Back</button><button type="button" class="btn btn-primary" id="tl-next">Next stop</button><button type="button" class="btn btn-ghost" id="tl-out">See it all</button></div></article>
 <div id="tl-tools"><button type="button" class="btn" id="tl-pause">Stop the motion</button><button type="button" class="btn" id="tl-day">Evening</button></div>
 <nav id="tl-bar" aria-label="Years"></nav>
 <div id="tl-load"><section><span id="tl-loadt">Setting out the railway</span><div><i></i></div></section></div>
 <div id="tl-ui" hidden>{"".join(f'<span data-k="{k}">{e(v)}</span>' for k, v in UI.items())}</div>
</section>
<section class="section"><div class="wrap"><p class="kicker">The same story in words</p><h2>Ten stops, and how long each one took.</h2>
<ol class="tl-list">
{chr(10).join(stop(s) for s in S)}
</ol></div></section>
'''
    return head + header + main + footer
if __name__ == "__main__": (HERE / "3d-timeline.html").write_text(page(), encoding="utf-8", newline="\n"); print("wrote 3d-timeline.html")
