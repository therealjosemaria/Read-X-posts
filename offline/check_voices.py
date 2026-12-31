"""Check model changes, replay and persisted settings in a restarted disposable Brave."""
import re
import time
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright, expect
from register import ROOT, extension

brave="/Applications/Brave Browser.app/Contents/MacOS/Brave Browser"
dist=ROOT / "dist/Leitor-local"
sample="Good morning, today we are testing two different voices."
translated="Bom dia, hoje estamos testando duas vozes diferentes."
fixture=f"""<article data-testid="tweet"><a href="/abc/status/123"><time>now</time></a>
<div data-testid="tweetText" lang="en">{sample}</div>
<div role="group"><button data-testid="reply">reply</button></div></article>"""

with TemporaryDirectory() as temp, sync_playwright() as pw:
    requests=[]
    errors=[]
    def intercept(route):
        if route.request.url=="https://x.com/home":
            route.fulfill(content_type="text/html; charset=utf-8",body=fixture)
        else:
            requests.append(route.request.url)
            route.abort()

    def launch():
        global ctx,page,popup,button,voice,lang
        ctx=pw.chromium.launch_persistent_context(temp,executable_path=brave,headless=True,
            ignore_default_args=["--disable-extensions"],chromium_sandbox=True,
            args=[f"--disable-extensions-except={dist}",f"--load-extension={dist}",
                  "--mute-audio","--disable-background-networking","--host-resolver-rules=MAP * ~NOTFOUND"])
        ctx.set_default_timeout(12000)
        ctx.on("weberror",lambda e: errors.append(str(e.error)))
        ctx.route(re.compile("^https?://"),intercept)
        page=ctx.new_page()
        page.goto("https://x.com/home")
        button=page.locator("[data-readx-listen]")
        expect(button).to_have_count(1)
        popup=ctx.new_page()
        popup.goto("chrome-extension://"+extension+"/popup.html")
        voice=popup.locator("#voice")
        lang=popup.locator("#lang")
        expect(voice).to_be_enabled()

    def select(field,value):
        field.select_option(value)
        expect(button).to_have_attribute("data-readx-listen","idle")
        popup.wait_for_function("""async()=> {
          const s=await chrome.storage.local.get(null);
          return s.lang===document.querySelector('#lang').value &&
            s[s.lang==='en'?'enEngine':'ptEngine']===document.querySelector('#voice').value
        }""")

    def verify(language,engine,name,play=True):
        expect(lang).to_have_value(language)
        expect(voice).to_have_value(engine)
        expect(voice.locator("option:checked")).to_contain_text(name)
        assert not re.search("macOS|Samantha|Luciana",popup.content(),re.I)
        if not play:
            return
        start=time.monotonic()
        button.click()
        page.wait_for_function("()=>document.querySelector('[data-readx-listen]').dataset.readxListen==='playing'")
        elapsed=time.monotonic()-start
        result=popup.evaluate("chrome.runtime.sendMessage({target:'readx',command:{type:'state'}})")
        assert result["lang"]==language and result["engine"]==engine
        assert result["caption"]==(translated if language=="pt-BR" else sample)
        popup.wait_for_function("""async()=> (await chrome.runtime.sendMessage({
          target:'readx',command:{type:'state'}})).position>0.08""")
        print(language,engine,name,round(elapsed,3),flush=True)

    launch()
    popup.evaluate("chrome.storage.local.set({engine:'mac',ptEngine:'luciana',enEngine:'samantha'})")
    popup.reload()
    verify("pt-BR","piper","Faber")
    select(voice,"kokoro")
    verify("pt-BR","kokoro","Dora")
    select(lang,"en")
    verify("en","kokoro","Michael")
    select(voice,"piper")
    verify("en","piper","LJ Speech")
    select(lang,"pt-BR")
    verify("pt-BR","kokoro","Dora",False)
    ctx.close()
    launch()
    verify("pt-BR","kokoro","Dora")
    expect(button).to_have_attribute("data-readx-listen","done",timeout=12000)
    popup.locator("#listen").click()
    expect(button).to_have_attribute("data-readx-listen","playing")
    select(lang,"en")
    verify("en","piper","LJ Speech")
    select(voice,"kokoro")
    button.click()
    select(voice,"piper")
    page.wait_for_timeout(800)
    expect(button).to_have_attribute("data-readx-listen","idle")
    verify("en","piper","LJ Speech")
    ctx.close()
    print("requests",requests,"errors",errors)
    assert not requests and not errors
