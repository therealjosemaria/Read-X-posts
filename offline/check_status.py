"""Offline status and history regression using a disposable Brave profile."""
import re
import time
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright, expect
from browser_test import browser, dist, popup_url

direct = "https://x.com/alice/status/500?s=20&t=demo#reply"
main = """<article data-testid="tweet" tabindex="-1">
  <div data-testid="User-Name"><a href="/alice">Alice</a></div>
  <div data-testid="tweetText" lang="en">The bus is late.</div>
  <div data-testid="quoteTweet"><article data-testid="tweet">
    <div data-testid="tweetText">Do not read this</div>
    <div role="group"><button data-testid="reply">reply</button></div>
  </article></div>
  <time>Nov 4, 2026</time>
  <div role="group"><button data-testid="reply">reply</button>
    <button data-testid="like">like</button></div></article>"""
modern = """<div class="expanded"><div><a href="/bob"><span dir="auto">Bob</span></a></div>
  <div style="white-space:pre-wrap">I'm working.</div><div role="link">Ignore this quoted post</div>
  <div>11:35 PM</div><div role="group">
    <button><svg><use href="#icon-reply"></use></svg></button>
    <button><svg><use href="#icon-share"></use></svg></button></div></div>"""


def reply(i,text):
    return f"""<article role="article"><a href="/bob/status/{i}?s=20"><time>now</time></a>
      <div data-testid="tweetText" lang="en">{text}</div>
      <div role="group"><button data-testid="reply">reply</button></div></article>"""


parent = reply(499,"My cell phone is broken.")
child = reply(501,"We do not have 25 dollars.")
thread = '<article>' + parent + main + child + '</article>' + modern
with TemporaryDirectory() as temp, sync_playwright() as pw:
    ctx = pw.chromium.launch_persistent_context(
        temp, executable_path=browser, channel=None if browser else 'chromium', headless=True, ignore_default_args=["--disable-extensions"],
        chromium_sandbox=True, args=[f"--disable-extensions-except={dist}", f"--load-extension={dist}",
        "--mute-audio", "--disable-background-networking", "--host-resolver-rules=MAP * ~NOTFOUND"])
    requests,errors=[],[]
    ctx.on("weberror", lambda e: errors.append(str(e.error)))

    def intercept(route):
        if route.request.url in ("https://x.com/i/history?demo=1", "https://x.com/i/history/likes/?demo=1"):
            route.fulfill(content_type="text/html; charset=utf-8", body='<main>'+parent+child+'</main>')
        elif route.request.url.split("#")[0] == direct.split("#")[0]:
            route.fulfill(content_type="text/html; charset=utf-8", body='<main>'+thread+'</main>')
        else:
            requests.append(route.request.url)
            route.abort()

    ctx.set_default_timeout(60000)
    ctx.route(re.compile("^https?://"),intercept)
    page=ctx.new_page()
    page.goto(direct)
    buttons=page.locator("[data-readx-listen]")
    expect(buttons).to_have_count(4)
    expect(page.locator('[data-testid="quoteTweet"] [data-readx-listen]')).to_have_count(0)
    popup=ctx.new_page()
    popup.goto(popup_url(ctx))
    expect(popup.locator("#voice")).to_have_value("piper")

    def state():
        return popup.evaluate("chrome.runtime.sendMessage({target:'readx',command:{type:'state'}})")

    def listen(i,expected):
        start=time.monotonic()
        buttons.nth(i).click()
        page.wait_for_function("""i=>['playing','error'].includes(
            document.querySelectorAll('[data-readx-listen]')[i]?.dataset.readxListen)""",arg=i)
        result=state()
        assert result["mode"]=="playing",result
        print(page.url, i, result['id'],result['caption'],round(time.monotonic()-start,3),flush=True)
        assert result["caption"]==expected
        expect(page.locator('[data-readx-listen=playing]')).to_have_count(1)
        return result["id"]

    root=listen(1,"O ônibus está atrasado.")
    popup.wait_for_function("""async()=> (await chrome.runtime.sendMessage({
        target:'readx',command:{type:'state'}})).position>0.08""")
    buttons.nth(1).click()
    expect(buttons.nth(1)).to_have_attribute("data-readx-listen","paused")
    assert listen(2,"Não temos 25 dólares.")=="501"
    assert listen(0,"Meu celular está quebrado.")=="499"
    assert listen(3,"Estou trabalhando.")!=root
    popup.locator("#stop").click()
    expect(page.locator('[data-readx-listen=idle]')).to_have_count(4)

    def visit(path,count):
        page.evaluate("path=>history.pushState({},'',path)",path)
        expect(buttons).to_have_count(count)

    visit("/home",2)
    visit("/alice/status/500",4)
    visit("/bob/status/502?ref=thread",4)
    page.locator("main > article > article").nth(1).locator('[data-testid="tweetText"]').first.evaluate(
        "node=>node.textContent='This train is not late.'")
    assert listen(1,"Este trem não está atrasado.")!=root
    page.go_back()
    expect(page).to_have_url("https://x.com/alice/status/500")
    page.locator("main").evaluate("(el,markup)=>el.innerHTML=markup",thread)
    expect(buttons).to_have_count(4)
    listen(1,"O ônibus está atrasado.")
    page.go_back()
    expect(page).to_have_url("https://x.com/home")
    expect(buttons).to_have_count(2)
    visit("/i/web/status/500",4)
    visit("/i/status/500/",4)
    for path in ["/alice/status/500/photo/1","/alice/status/500/likes","/alice/status/0",
                 "/history","/history/likes","/i/history/other","/i/history/likes/more","/alice/likes",
                 "/messages","/search?q=posts","/explore","/alice"]:
        visit(path,0)
    visit("/home?tab=following",2)
    for url in ["/i/history?demo=1#test", "/i/history/likes/?demo=1#test"]:
        page.goto("https://x.com"+url)
        expect(buttons).to_have_count(2)
        assert listen(1,"Não temos 25 dólares.")=="501"
        popup.locator("#stop").click()
    visit("/home",2)
    visit("/i/history/",2)
    visit("/i/history/likes",2)
    assert listen(0,"Meu celular está quebrado.")=="499"
    popup.locator("#stop").click()
    expect(buttons.first).to_have_attribute("data-readx-listen","idle")
    page.go_back()
    expect(page).to_have_url("https://x.com/i/history/")
    expect(buttons).to_have_count(2)
    visit("/messages",0)
    visit("/i/history",2)
    assert listen(1,"Não temos 25 dólares.")=="501"
    print("requests",requests,"errors",errors)
    assert not requests and not errors
    ctx.close()
