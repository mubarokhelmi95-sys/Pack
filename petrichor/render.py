#!/usr/bin/env python3
"""Render frames dari halaman WebGL (window.renderFrame(t)) via Playwright + SwiftShader.
Pakai:  python3 render.py SCENE.html OUTDIR range START END   (frame index @30fps, END eksklusif)
        python3 render.py SCENE.html OUTDIR times 1.0,2.5,...  (frame uji, nama t0xx.xx.jpg)
Lanjut otomatis: frame yang sudah ada dilewati. WAJIB dijalankan dengan:
  setsid nohup python3 render.py ... > render.log 2>&1 < /dev/null &
(kalau tidak, proses mati saat tool call berakhir). Satu perintah tool maksimal 300 dtk: polling pakai sleep <=280."""
import asyncio,sys,os,time
from playwright.async_api import async_playwright
async def main():
    scene=os.path.abspath(sys.argv[1]);out=sys.argv[2];mode=sys.argv[3];os.makedirs(out,exist_ok=True)
    if mode=='times': items=[(f"t{float(x):06.2f}",float(x)) for x in sys.argv[4].split(',')]
    else:
        a,b=int(sys.argv[4]),int(sys.argv[5]);items=[(f"f{i:05d}",i/30) for i in range(a,b)]
    async with async_playwright() as p:
        br=await p.chromium.launch(args=["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist"])
        pg=await br.new_page(viewport={"width":720,"height":1280})
        pg.on("console",lambda m:print("console:",m.text,flush=True));pg.on("pageerror",lambda e:print("PAGEERR:",e,flush=True))
        await pg.goto(os.environ.get("SCENE_URL","http://127.0.0.1:8765/")+os.path.basename(scene));await pg.evaluate("window.ready");t0=time.time()
        for n,(name,t) in enumerate(items):
            fn=f"{out}/{name}.jpg"
            if os.path.exists(fn):continue
            await pg.evaluate(f"window.renderFrame({t})");await pg.screenshot(path=fn,type="jpeg",quality=93)
            if n%20==0:print(n,len(items),round(time.time()-t0,1),flush=True)
        await br.close()
asyncio.run(main())
