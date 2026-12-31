"""Exercise the packaged worker directly and optionally export synthetic speech."""
import array
import base64
import io
import math
import os
import wave
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright
from browser_test import browser, dist, popup_url


def measure(raw, rate):
    with wave.open(io.BytesIO(raw)) as wav:
        assert wav.getnchannels() == 1 and wav.getsampwidth() == 2
        assert wav.getframerate() == rate and wav.getnframes() > rate
        samples = array.array("h", wav.readframes(wav.getnframes()))
    assert 0 < max(map(abs, samples)) < 29204
    return 10 * math.log10(sum(v*v for v in samples) / len(samples) / 32768**2)


source = "Good morning, today we are testing two different voices."
translated = "Bom dia, hoje estamos testando duas vozes diferentes."
with TemporaryDirectory() as temp, sync_playwright() as pw:
    ctx = pw.chromium.launch_persistent_context(
        temp, executable_path=browser, channel=None if browser else 'chromium', headless=True, ignore_default_args=["--disable-extensions"],
        chromium_sandbox=True, args=[f"--disable-extensions-except={dist}", f"--load-extension={dist}",
        "--mute-audio", "--disable-background-networking", "--host-resolver-rules=MAP * ~NOTFOUND"])
    page = ctx.new_page()
    page.goto(popup_url(ctx))
    page.evaluate("window.speechWorker = new Worker('inference.mjs', {type:'module'})")
    for lang in ["pt-BR", "en"]:
        levels = []
        for engine in ["piper", "kokoro"]:
            name = lang + "-" + engine
            result = page.evaluate("""job=>new Promise((resolve,reject)=>{
              const worker=window.speechWorker;
              const timer=setTimeout(()=>reject(Error("Speech timed out")),90000);
              worker.onerror=event=>reject(Error(event.message));
              worker.onmessage=({data})=>{
                if(data.id!==job.id || data.done) return;
                clearTimeout(timer);
                if(data.error) return reject(Error("Speech failed"));
                const bytes=new Uint8Array(data.bytes);
                let binary='';
                for(let i=0;i<bytes.length;i+=16000)
                  binary+=String.fromCharCode(...bytes.slice(i,i+16000));
                resolve({caption:data.caption,audio:btoa(binary)});
              };
              worker.postMessage(job);
            })""", dict(id=name, lang=lang, engine=engine, text=source))
            assert result["caption"] == (translated if lang == "pt-BR" else source)
            audio = base64.b64decode(result["audio"])
            level = measure(audio, 22050 if engine == "piper" else 24000)
            print(name, round(level, 2), "dBFS", result["caption"], flush=True)
            if os.getenv("READX_SAMPLES"):
                (Path(os.environ["READX_SAMPLES"]) / (name + ".wav")).write_bytes(audio)
            levels.append(level)
            assert -23 < level < -16
        assert abs(levels[0] - levels[1]) < 3
    ctx.close()
