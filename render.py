#!/usr/bin/env python3
"""Render index.html (explainer kucing) -> frames -> MP4 + audio kucing.wav.

Pakai (dari folder yang berisi index.html, *.glb, kucing.wav):
    python3 render.py                 # render semua frame + rakit MP4
    python3 render.py 0 90            # hanya frame 0..89 (uji cepat), tanpa rakit
    python3 render.py --assemble      # rakit MP4 dari frame yang sudah ada

Frame yang sudah ada dilewati, jadi aman dilanjutkan kalau job terhenti.
Butuh: pip install playwright && playwright install --with-deps chromium ; ffmpeg.
"""
import asyncio, functools, http.server, os, subprocess, sys, threading, time

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "frames")
FPS = 30
DURATION = 69.6
TOTAL = int(round(DURATION * FPS))
MP4 = os.path.join(HERE, "kucing-righting-reflex.mp4")


def serve():
    h = functools.partial(http.server.SimpleHTTPRequestHandler, directory=HERE)
    h.log_message = lambda *a, **k: None
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), h)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, srv.server_address[1]


def assemble():
    cmd = [
        "ffmpeg", "-y", "-framerate", str(FPS), "-i", os.path.join(OUT, "f%05d.jpg"),
        "-i", os.path.join(HERE, "kucing.wav"),
        "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "20", "-preset", "medium",
        "-c:a", "aac", "-b:a", "160k", "-shortest", "-movflags", "+faststart", MP4,
    ]
    subprocess.check_call(cmd)
    print("selesai:", MP4)


async def render(a, b):
    from playwright.async_api import async_playwright  # lazy: --assemble tidak butuh playwright
    os.makedirs(OUT, exist_ok=True)
    srv, port = serve()
    async with async_playwright() as p:
        br = await p.chromium.launch(args=[
            "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader",
            "--ignore-gpu-blocklist"])
        pg = await br.new_page(viewport={"width": 720, "height": 1280})
        pg.on("pageerror", lambda e: print("PAGEERR:", e, flush=True))
        await pg.goto(f"http://127.0.0.1:{port}/index.html?render")
        await pg.evaluate("window.ready")
        t0 = time.time()
        done = 0
        for i in range(a, b):
            fn = os.path.join(OUT, f"f{i:05d}.jpg")
            if os.path.exists(fn):
                continue
            await pg.evaluate(f"window.renderFrame({i / FPS})")
            await pg.screenshot(path=fn, type="jpeg", quality=93)
            done += 1
            if done % 30 == 0:
                el = time.time() - t0
                print(f"{i + 1}/{b}  {el / done:.2f}s/frame  sisa ~{(b - i - 1) * el / done / 60:.1f} menit", flush=True)
        await br.close()
    srv.shutdown()


if __name__ == "__main__":
    args = sys.argv[1:]
    if args and args[0] == "--assemble":
        assemble()
    elif len(args) == 2:
        asyncio.run(render(int(args[0]), int(args[1])))
    else:
        asyncio.run(render(0, TOTAL))
        assemble()
