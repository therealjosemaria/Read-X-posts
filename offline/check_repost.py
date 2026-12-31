"""Brave Home regression. Synthetic post and surrounding DOM."""
import re
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright, expect
from register import ROOT, extension

brave = "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser"
dist = ROOT / "dist/Leitor-local"
original = "The bus is late."
post_id = "321"
banner = '<a href="/demo_author"><span dir="auto">Demo Author reposted</span></a>'
preview = """<div><a href="https://example.invalid/story" role="link"><span dir="auto">Link preview</span></a>
  <a href="https://example.invalid/story">From example.invalid</a></div>"""
buttons = """<div role="group"><button aria-label="0 Replies. Reply"><svg><use href="#icon-reply"></use></svg></button>
<button aria-label="4 reposts. Repost"><svg><use href="#icon-repost"></use></svg></button>
<button aria-label="19 Likes. Like"></button><button aria-label="Bookmark"></button>
<button aria-label="Share"><svg><use href="#icon-share-ios"></use></svg></button></div>"""


def row(repost,card,variant):
    link = f'<a href="/demo_author/status/{post_id}">12h</a>'
    if variant != "plain-date":
        link = link.replace("<a ", "<a data-base-ui-tooltip-trigger ")
    if variant == "split-date":
        link = "<div>"+link+"</div>"
    header = f"""<div><a href="/demo_author">Demo Author</a>
      <a href="/demo_author">@demo_author</a> · {link}<button>More</button></div>"""
    body = '<div dir="auto" style="white-space:pre-wrap">'+original+'</div>'
    inner = header+body+(preview if card else "")+buttons
    if variant=="nested":
        inner='<article role="none">'+inner+'</article>'
    tag = {"generic":"article", "div":"div"}.get(variant,'article role="none"')
    return f'<{tag}>'+(banner if repost else "")+inner+f'</{tag.split()[0]}>'


with TemporaryDirectory() as temp, sync_playwright() as pw:
    ctx=pw.chromium.launch_persistent_context(temp,executable_path=brave,headless=True,
        ignore_default_args=["--disable-extensions"],chromium_sandbox=True,
        args=[f"--disable-extensions-except={dist}",f"--load-extension={dist}",
              "--mute-audio","--disable-background-networking","--host-resolver-rules=MAP * ~NOTFOUND"])
    ctx.set_default_timeout(12000)
    requests=[]
    errors=[]
    ctx.on("weberror",lambda e: errors.append(str(e.error)))
    def intercept(route):
        if route.request.url=="https://x.com/home":
            route.fulfill(content_type="text/html; charset=utf-8",body="<main></main>")
        else:
            requests.append(route.request.url)
            route.abort()
    ctx.route(re.compile("^https?://"),intercept)
    page=ctx.new_page()
    page.goto("https://x.com/home")
    main=page.locator("main")
    speaker=page.locator("[data-readx-listen]")
    def render(markup):
        main.evaluate("(el,html)=>{el.innerHTML=html}",markup)
        page.evaluate("()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())))")
    missing=[]
    for variant in ["standard","generic","nested","div","plain-date","split-date"]:
        counts=[]
        for repost,card in [(False,False),(False,True),(True,False),(True,True)]:
            render(row(repost,card,variant))
            counts.append(speaker.count())
        print(variant,counts,flush=True)
        if counts!=[1]*4:
            missing.append(variant)
    assert not missing,missing
    popup=ctx.new_page()
    popup.goto("chrome-extension://"+extension+"/popup.html")
    for lang,variant in [("pt-BR","split-date"),("en","nested")]:
        popup.locator("#lang").select_option(lang)
        render(row(True,True,variant))
        expect(speaker).to_have_count(1)
        speaker.click()
        expect(speaker).to_have_attribute("data-readx-listen","playing")
        popup.wait_for_function("""async()=> (await chrome.runtime.sendMessage({
          target:'readx',command:{type:'state'}})).position>0.1""")
        state=popup.evaluate("chrome.runtime.sendMessage({target:'readx',command:{type:'state'}})")
        assert state["id"]==post_id
        text=state["caption"]
        assert "Link preview" not in text and "Demo Author" not in text
        if lang=="pt-BR":
            assert text=="O ônibus está atrasado."
        else:
            assert text==original
        print(lang,text,flush=True)
        popup.locator("#stop").click()
        expect(speaker).to_have_attribute("data-readx-listen","idle")
    for markup in [row(True,True,"split-date").replace("More",'<i data-testid="icon-lock"></i>'),
                   '<div data-testid="quoteTweet">'+row(True,True,"generic")+'</div>',
                   row(True,True,"plain-date").replace('/demo_author/status/', '/other/status/')]:
        render(markup)
        expect(speaker).to_have_count(0)
    print("requests",requests,"errors",errors)
    assert not requests and not errors
    ctx.close()
