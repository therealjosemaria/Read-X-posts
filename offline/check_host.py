"""Offline test of the actual installed launcher and native framing."""
import base64
import array
import math
import io
import os
from pathlib import Path
import json
import struct
import subprocess
import time
import wave
from register import APP

with subprocess.Popen([APP / "readx"], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                      cwd=APP, env={"PATH":"/usr/bin:/bin","HOME":str(Path.home())}) as host:
    def speak(text, lang="pt-BR", engine=None,save=None):
        started = time.monotonic()
        payload = dict(text=text,lang=lang)
        if engine is not None:
            payload["engine"] = engine
        request = json.dumps(payload).encode()
        host.stdin.write(struct.pack("<I",len(request))+request)
        host.stdin.flush()
        largest = total = 0
        parts = []
        captions = []
        while True:
            size, = struct.unpack("<I",host.stdout.read(4))
            assert 0 < size < 1024*1024
            largest=max(largest,size)
            data=json.loads(host.stdout.read(size))
            assert not data.get("error")
            if data.get("done"):
                break
            if "part" in data:
                total+=len(data["part"])
                parts.append(base64.b64decode(data["part"]))
            if "play" in data:
                raw=b"".join(parts)
                parts.clear()
                expected=engine if engine in ("piper","kokoro") else ("piper" if lang=="pt-BR" else "kokoro")
                assert data["engine"]==expected
                if save and os.getenv("READX_SAMPLES"):
                    (Path(os.environ["READX_SAMPLES"]) / (save+".wav")).write_bytes(raw)
                if expected=="piper":
                    assert raw[36:40]==b"data" and int.from_bytes(raw[40:44],"little")==len(raw)-44
                with wave.open(io.BytesIO(raw)) as wav:
                    assert wav.getnframes()>500 and wav.getframerate()==(22050 if expected=="piper" else 24000)
                    samples=array.array("h",wav.readframes(wav.getnframes()))
                    assert 0<max(map(abs,samples))<29204
                    if save:
                        rms=10*math.log10(sum(v*v for v in samples)/len(samples)/32768**2)
                        print(save,round(rms,2),"dBFS",flush=True)
                        assert -23 < rms < -16
                if not captions:
                    first=time.monotonic()-started
                captions.append(data["caption"])
        print(str(engine),lang,round(first,3),total,largest,captions[0],flush=True)
        return total,captions

    try:
        sample="Good morning, today we are testing two different voices."
        for lang,engine,filename in [("pt-BR","piper","pt-BR-piper-faber"),("pt-BR","kokoro","pt-BR-kokoro-dora"),
                                     ("en","kokoro","en-kokoro-michael"),("en","piper","en-piper-lj")]:
            for n in range(2):
                _,lines=speak(sample,lang,engine,None if n else filename)
                assert lines==(["Bom dia, hoje estamos testando duas vozes diferentes."] if lang=="pt-BR" else [sample])
        phrase = "We do not have 25 dollars."
        assert speak(phrase)[1]==["Não temos 25 dólares."]
        assert speak(phrase)[1]==["Não temos 25 dólares."]
        for source,target in [("The bus is late.","ônibus"),("This train is not late.","trem não"),
                              ("My cell phone is broken.","celular"),("I'm working.","Estou trabalhando")]:
            assert target in speak(source)[1][0]
        size,lines=speak("You can now listen to your favorite posts in Portuguese. "*12)
        assert size>1048576 and len(lines)==12
        # Legacy mac preference must still produce a Piper WAV (standard 44-byte header).
        assert speak(phrase,engine="mac")[1]==["Não temos 25 dólares."]
        assert speak(phrase,lang="en",engine="mac")[1]==[phrase]
    finally:
        host.stdin.close()
