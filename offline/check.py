"""Brave in a disposable profile. Synthetic X page, all external HTTP blocked."""
import re
import os
import time
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright, expect
from register import ROOT, extension

brave = "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser"
dist = ROOT / "dist/Leitor-local"
url = "chrome-extension://" + extension + "/"
sample = "You can now listen to your favorite posts in Portuguese."


def tweet(i, text, lang="en"):
    return f"""<article data-testid="tweet"><a href="/abc/status/{i}"><time>now</time></a>
    <div data-testid="quoteTweet"><div data-testid="tweetText">Do not read this</div></div>
    <div data-testid="tweetText" lang="{lang}">{text}</div>
    <div role="group"><button data-testid="reply">reply</button></div></article>"""


with TemporaryDirectory() as temp, sync_playwright() as pw:
    ctx = pw.chromium.launch_persistent_context(
        temp, executable_path=brave, headless=True, ignore_default_args=["--disable-extensions"],
        chromium_sandbox=True, args=[f"--disable-extensions-except={dist}", f"--load-extension={dist}",
        "--mute-audio", "--disable-background-networking", "--host-resolver-rules=MAP * ~NOTFOUND"])
    requests = []
    errors = []
    ctx.on("weberror", lambda e: errors.append(str(e.error)))

    def intercept(route):
        if route.request.url == "https://x.com/home":
            route.fulfill(content_type="text/html; charset=utf-8", body=tweet(123,sample)
                +tweet(124,"We do not have 25 dollars.")+tweet(125, (sample+" ")*12)
                +tweet(126,'Read this…<span data-testid="tweet-text-show-more-link">Show more</span>')
                +tweet(127,"O texto já está em português.","pt"))
        else:
            requests.append(route.request.url)
            route.abort()

    ctx.set_default_timeout(9000)
    ctx.route(re.compile("^https?://"), intercept)
    page=ctx.new_page()
    page.goto("https://x.com/home")
    buttons=page.locator("[data-readx-listen]")
    page.locator("body").evaluate("""body=>body.insertAdjacentHTML('beforeend', `
        <article role="none"><div><a href="/abc">Alice</a>
        <a data-base-ui-tooltip-trigger href="/abc/status/128">1h</a></div>
        <div dir="auto">The bus is late. <a href="https://example.com">example.com/abc…</a></div>
        <div role="link">Ignore this quoted post</div>
        <div role="group"><button><svg><use href="#icon-reply"></use></svg></button>
        <button><svg><use href="#icon-share"></use></svg></button></div></article>`)""")
    expect(buttons).to_have_count(6)
    popup=ctx.new_page()
    popup.goto(url+"popup.html")
    popup.evaluate("chrome.storage.local.set({engine:'mac',lang:'pt-BR'})")
    popup.reload()
    expect(popup.locator("#lang")).to_have_value("pt-BR")
    expect(popup.locator("#voice")).to_have_value("piper")
    expect(popup.locator("select")).to_have_count(2)
    assert "luciana" not in popup.content().lower()

    def state():
        return popup.evaluate("chrome.runtime.sendMessage({target:'readx',command:{type:'state'}})")

    def click(i, mode="playing"):
        start=time.monotonic()
        buttons.nth(i).click()
        page.wait_for_function("([i,state])=>document.querySelectorAll('[data-readx-listen]')[i]?.dataset.readxListen===state",arg=[i,mode])
        elapsed=time.monotonic()-start
        result=state()
        print(i,mode,round(elapsed,3),result.get("caption",result.get("error")),flush=True)
        return result

    assert click(0)["caption"]=="Agora você pode ouvir seus posts favoritos em português."
    page.wait_for_timeout(600)
    assert state()["position"]>.05
    click(0,"paused")
    click(0)
    popup.locator("#subtitles").click()
    expect(popup.locator("#caption")).to_contain_text("Agora você")
    if os.getenv("READX_CAPTURE"):
        popup.locator("main").screenshot(path=os.environ["READX_CAPTURE"])
    popup.locator('#speedChoices button[value="1.2"]').click()
    page.wait_for_timeout(120)
    assert state()["rate"]==1.2
    assert click(5)["caption"]=="O ônibus está atrasado."
    assert click(1)["caption"]=="Não temos 25 dólares."
    expect(buttons.first).to_have_attribute("data-readx-listen","idle")
    click(2)
    for _ in range(90):
        if state()["duration"]>37: break
        page.wait_for_timeout(100)
    print("long duration", state()["duration"])
    assert state()["duration"]>37
    page.keyboard.press("ArrowRight")
    page.wait_for_timeout(250)
    assert state()["position"]>14
    click(0)
    click(2)
    assert click(1)["caption"]=="Não temos 25 dólares."
    page.wait_for_timeout(250)
    assert state()["id"]=="124"
    assert "incompleto" in click(3,"error")["error"]
    assert click(4)["caption"]=="O texto já está em português."
    popup.locator("#lang").select_option("en")
    expect(buttons.nth(4)).to_have_attribute("data-readx-listen","idle")
    expect(popup.locator("#voice")).to_have_value("kokoro")
    assert click(0)["caption"]==sample
    expect(buttons.first).to_have_attribute("data-readx-listen","done",timeout=9000)
    popup.locator("#listen").click()
    expect(buttons.first).to_have_attribute("data-readx-listen","playing")
    popup.locator("#stop").click()
    expect(buttons.first).to_have_attribute("data-readx-listen","idle")
    popup.locator("#lang").select_option("pt-BR")
    expect(popup.locator("#voice")).to_have_value("piper")
    page.wait_for_timeout(150)
    buttons.first.hover()
    page.wait_for_timeout(1500)
    print("warm hover")
    assert click(0)["caption"].startswith("Agora você")
    popup.locator("#stop").click()
    expect(buttons.first).to_have_attribute("data-readx-listen","idle")
    print("requests",requests,"errors",errors)
    assert not requests and not errors
    ctx.close()
