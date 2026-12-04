"""play_verify.py — Silent War 1.1: a player plays a whole career through the page.

Everything goes through what a player can press: the title menu, the boat
picker, the rings and chips on the map, the combat columns and counters, the
+ / - buttons, the card's choices and Continue. The player follows the coach's
star where there is one (as a newcomer would), and takes the first choice
otherwise. Fails on any console error, any stall, or a decision whose choice
has nothing on screen to press.

  python3 tools/play_verify.py                 wahoo, career, a fixed seed
  python3 tools/play_verify.py --career tang --seed 7 --shots DIR
  python3 tools/play_verify.py --all           every boat, one seed each
"""
import argparse, json, os, sys, time
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
PAGE = "file://" + os.path.join(ROOT, "apps", "game", "index.html")


def same(a, b):
    return json.dumps(a, sort_keys=True) == json.dumps(b, sort_keys=True)


def play(pw, career, seed, one, shots, verbose, resume_at=0):
    br = pw.chromium.launch()
    pg = br.new_page(viewport={"width": 1600, "height": 900})
    errors = []
    pg.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto(PAGE)
    pg.evaluate("localStorage.clear()")
    pg.reload()
    shot_n = [0]
    seen_phase = set()

    def snap(name):
        if shots:
            shot_n[0] += 1
            pg.screenshot(path=os.path.join(shots, "%03d_%s.png" % (shot_n[0], name)))

    snap("title")
    pg.click("#btn-new")
    pg.click('[data-career="%s"]' % career)
    if one:
        pg.click("text=One patrol only")
    snap("picker")
    # fix the seed for a reproducible run: start through the same function the button calls
    pg.evaluate("s => window.__sw.start(%s, {patrolGame: %s}, s)" % (json.dumps(career), "true" if one else "false"), seed)
    presses = decisions = beats = 0
    t0 = time.time()
    while True:
        mode = pg.evaluate("window.__sw.mode()")
        if mode == "end":
            snap("end")
            break
        if mode == "error":
            errors.append("game error card: " + pg.inner_text("#card"))
            break
        if resume_at and presses == resume_at:
            resume_at = 0
            keep = pg.evaluate("JSON.stringify(window.__sw.state().log.length) + window.__sw.state().phase")
            pg.reload()
            pg.click("#btn-continue")
            got = pg.evaluate("JSON.stringify(window.__sw.state().log.length) + window.__sw.state().phase")
            if got != keep:
                errors.append("resume: saved %s, came back %s" % (keep, got))
                break
            if verbose:
                print("resumed at", keep)
            continue
        if mode == "report":
            if "report" not in seen_phase:
                seen_phase.add("report")
                pg.wait_for_timeout(300)
                snap("patrol_report")
            pg.click("#btn-report-continue")
            presses += 1
            continue
        if mode == "beat":
            beats += 1
            title = pg.inner_text("#card h2")
            if title not in seen_phase:
                seen_phase.add(title)
                pg.wait_for_timeout(900)
                snap("beat_" + "".join(ch for ch in title if ch.isalnum())[:24])
            if "chart" not in seen_phase and pg.locator(".tablebtn").count():
                seen_phase.add("chart")
                pg.locator(".tablebtn").first.click()
                pg.wait_for_timeout(600)
                snap("chart")
                pg.click("#modal .btn.primary")
            pg.click("#btn-continue-beat")
            presses += 1
            continue
        if mode != "decide":
            pg.wait_for_timeout(50)
            if time.time() - t0 > 900:
                errors.append("stuck in mode %s" % mode)
                break
            continue
        decisions += 1
        info = pg.evaluate("""() => { const s = window.__sw.shot(), st = window.__sw.state();
            return { phase: st.phase, teach: s.teach && s.teach.action, choices: s.choices.map(c => c.action),
                     legal: window.__sw.legal(), areas: Object.keys(s.board.areas), cols: Object.keys(s.board.columns),
                     units: Object.keys(s.board.units) }; }""")
        ph = info["phase"]
        if ph not in seen_phase:
            seen_phase.add(ph)
            pg.wait_for_timeout(700)
            snap("decide_" + ph.replace(".", "_"))
        a = info["teach"] or info["legal"][0]
        sel = None
        if a["type"] in ("sail", "move") and a.get("area") in info["areas"]:
            sel = '.chip[data-area="%s"]' % a["area"]
        elif a["type"] in ("place", "reposition") and a.get("column") in info["cols"]:
            sel = '.lane[data-col="%s"]' % a["column"]
        elif a["type"] in ("reveal", "tdc", "target") and a.get("unit") in info["units"]:
            sel = '.ctr[data-uid="%s"]' % a["unit"]
        elif a["type"] == "points":
            idx = 1 if a["delta"] > 0 else 0
            sel = '.alloc[data-uid="%s"] .pmb >> nth=%d' % (a["unit"], idx)
        elif a["type"] == "untarget":
            sel = '.alloc[data-uid="%s"] .pmb.x' % a["unit"]
        else:
            for i, c in enumerate(info["choices"]):
                if same(c, a):
                    sel = '.choice[data-i="%d"]' % i
                    break
        if not sel:
            errors.append("phase %s: nothing on screen for %s" % (ph, json.dumps(a)))
            break
        before = pg.evaluate("window.__sw.state().log.length + ':' + window.__sw.state().phase + ':' + JSON.stringify(window.__sw.state().allocations)")
        pg.click(sel)
        presses += 1
        after = pg.evaluate("window.__sw.state().log.length + ':' + window.__sw.state().phase + ':' + JSON.stringify(window.__sw.state().allocations)")
        if verbose:
            print(ph, a["type"], a.get("area") or a.get("unit") or a.get("column") or "", "->", after.split(":")[1])
        if before == after and pg.evaluate("window.__sw.mode()") == "decide" and same(pg.evaluate("window.__sw.legal()"), info["legal"]):
            errors.append("phase %s: pressing %s changed nothing" % (ph, sel))
            break
        if time.time() - t0 > 1500:
            errors.append("time cap")
            break
    st = pg.evaluate("""() => { const s = window.__sw.state(); return { outcome: s.outcome, done: s.done,
        patrols: s.career.patrols.length, tons: s.career.own ? s.career.own.tonsSunk : s.tonnageSunk,
        date: s.career.date, medal: document.querySelector('.medal b') ? document.querySelector('.medal b').textContent : null }; }""")
    br.close()
    return {"career": career, "seed": seed, "presses": presses, "decisions": decisions, "beats": beats,
            "errors": errors, "end": st, "secs": round(time.time() - t0)}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--career", default="wahoo")
    ap.add_argument("--seed", type=int, default=4242)
    ap.add_argument("--one", action="store_true")
    ap.add_argument("--all", action="store_true")
    ap.add_argument("--shots")
    ap.add_argument("-v", action="store_true")
    ap.add_argument("--resume-at", type=int, default=0)
    a = ap.parse_args()
    if a.shots:
        os.makedirs(a.shots, exist_ok=True)
    runs = []
    with sync_playwright() as pw:
        if a.all:
            for c in ["s38", "sculpin", "wahoo", "harder", "tang", "rasher", "flasher", "tirante"]:
                runs.append(play(pw, c, a.seed, False, None, False))
            for c in ["kxiv", "momsen"]:
                runs.append(play(pw, c, a.seed, True, None, False))
        else:
            runs.append(play(pw, a.career, a.seed, a.one, a.shots, a.v, a.resume_at))
    bad = 0
    for r in runs:
        ok = not r["errors"] and r["end"]["done"]
        bad += 0 if ok else 1
        print(("PASS " if ok else "FAIL ") + json.dumps(r)[:600])
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
