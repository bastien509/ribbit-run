"""Records community-feature footage from the local Ribbit Run copy (mock server on :8790, simulated players).
usage: py record.py [clip ...]   ->  raw/<clip>.webm"""
import asyncio, json, pathlib, shutil, sys, time, urllib.request
from playwright.async_api import async_playwright

HERE = pathlib.Path(__file__).parent
RAW = HERE / "raw"
BASE = "http://localhost:8790"
DAY = "2026-12-08"
USER = "sebastien"

def api(path, day, body=None):
    req = urllib.request.Request(f"{BASE}/api/{path}?mock&user={USER}&day={day}", data=json.dumps(body or {}).encode() if body is not None else None, headers={"content-type": "application/json"}, method="POST" if body is not None else "GET")
    return json.loads(urllib.request.urlopen(req).read())

def make_streak():
    # play a quick (falling) run on the two days before, so the outfits card shows a 2-day streak
    for d in ["2026-12-06", "2026-12-07"]:
        s = api("start", d, {})
        time.sleep(5.2)
        api("finish", d, {"runId": s["runId"], "run": {"presses": []}})

async def record(b, name, size, fn):
    ctx = await b.new_context(viewport=size, device_scale_factor=2, record_video_dir=str(RAW / "_tmp"), record_video_size=size)
    pg = await ctx.new_page()
    await fn(pg)
    path = await pg.video.path()
    await ctx.close()
    shutil.move(path, RAW / f"{name}.webm")
    print("recorded", name)

async def feed(pg):
    await pg.goto(f"{BASE}/splash.html?mock&day={DAY}&user={USER}")
    await pg.wait_for_selector("text=Rescue goal", timeout=60000)
    await pg.wait_for_timeout(7000)

async def community(pg):
    await pg.goto(f"{BASE}/game.html?mock&day={DAY}&user={USER}")
    await pg.wait_for_selector("text=SUBREDDIT RESCUE GOAL", timeout=60000)
    await pg.wait_for_timeout(1500)
    for _ in range(60):
        await pg.mouse.move(195, 600)
        await pg.mouse.wheel(0, 28)
        await pg.wait_for_timeout(110)
    await pg.wait_for_timeout(1500)

async def golden(pg):
    await pg.goto(f"{BASE}/game.html?mock&day=2026-12-07&user=goldie&unlimited&autoplay&golden&outfit=crown")
    await pg.wait_for_selector("text=Hop in", timeout=60000)
    await pg.get_by_text("Hop in").first.evaluate("e => e.click()")
    await pg.wait_for_timeout(13000)

async def main():
    only = sys.argv[1:]
    if not only or "community" in only:
        make_streak()
    async with async_playwright() as pw:
        b = await pw.chromium.launch(channel="chrome")
        for name, size, fn in [("feed", {"width": 390, "height": 600}, feed), ("community", {"width": 390, "height": 844}, community), ("golden", {"width": 1240, "height": 884}, golden)]:
            if only and name not in only: continue
            await record(b, name, size, fn)
        await b.close()

asyncio.run(main())
