from pathlib import Path
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=p.chromium.executable_path)
    page = browser.new_page()
    page.set_content('<article hidden><p>hidden</p></article><main><span translate="no">private</span><code>private</code><div>Hello <code>example.org</code> <span>world</span></div><table><tr><td>cell</td></tr></table><input value="private"></main>')
    page.evaluate("""() => {
      const attach = Element.prototype.attachShadow;
      Element.prototype.attachShadow = function() { return attach.call(this,{mode:'open'}); };
      let settings = {provider:"chatgpt"};
      window.browser = {storage:{local:{get:async()=>settings,set:async v=>Object.assign(settings,v)}},
        runtime:{onMessage:{addListener(){}},sendMessage:async msg=>{
          if(msg.action==='models') return {models:[{slug:'a'},{slug:'b'}]};
          window.request=msg; return {translations:msg.parts.map(x=>'译 '+x)};
        }}};
    }""")
    page.add_script_tag(path=str(Path(__file__).parent.joinpath("Extension/Resources/page.js").resolve()))
    page.get_by_role("button",name="供应商与模型",exact=True).click()
    page.get_by_label("翻译模型").select_option("b")
    page.get_by_role("button",name="翻译",exact=True).click()
    page.get_by_text("译 Hello example.org world",exact=True).wait_for()
    assert page.evaluate("request") == {"action":"translate","provider":"chatgpt","model":"b","source":"auto","target":"zh-CN","parts":["Hello example.org world","cell"]}
    page.get_by_role("button",name="恢复原文").click()
    assert not page.get_by_text("译 Hello example.org world",exact=True).count()
    page.get_by_role("button",name="自动识别 → 简体中文").click()
    page.get_by_label("译文").select_option("ja")
    page.get_by_role("button",name="翻译",exact=True).click()
    page.get_by_text("译 Hello example.org world",exact=True).wait_for()
    assert page.evaluate("request.source === 'auto' && request.target === 'ja' && request.model === 'b'")
    assert page.get_by_text("译 Hello example.org world",exact=True).get_attribute("lang") == "ja"
    page.get_by_role("button",name="恢复原文").click()
    assert page.get_by_label("翻译模型").is_hidden()
    page.get_by_role("button",name="供应商与模型").click()
    page.get_by_label("翻译供应商").select_option("deepseek")
    page.get_by_role("button",name="翻译",exact=True).click()
    page.get_by_text("译 Hello example.org world",exact=True).wait_for()
    assert page.get_by_label("翻译供应商").is_hidden()
    assert page.evaluate("request.provider === 'deepseek' && request.model === ''")
    page.get_by_role("button",name="恢复原文").click()
    page.evaluate("""() => {
      document.querySelector("main").innerHTML=Array.from({length:45},(_,i)=>'<p>Line '+i+'</p>').join('');
      window.batches=[];window.active=0;window.maxActive=0;
      browser.runtime.sendMessage=async ({parts})=>{
        batches.push(parts.length);maxActive=Math.max(maxActive,++active);
        await new Promise(resolve=>setTimeout(resolve,parts.length===4?30:5));active--;
        return {translations:parts.map(x=>'译 '+x)};
      };
    }""")
    page.get_by_role("button",name="翻译",exact=True).click()
    page.get_by_text("译 Line 44",exact=True).wait_for()
    assert page.evaluate("batches") == [4,20,20,1]
    assert page.evaluate("maxActive") == 2
    assert page.evaluate("Array.from(document.querySelectorAll('main p')).every(p=>p.nextElementSibling.textContent==='译 '+p.textContent)")
    page.get_by_role("button",name="恢复原文").click()
    page.evaluate("""document.querySelector('main').innerHTML = '<section style="background:white;color:black"><p>Light</p></section><section style="background:#111;color:white"><p>Dark</p></section><section style="background:white;color:#00645e"><p>Teal</p></section>'""")
    page.get_by_role("button",name="翻译",exact=True).click()
    page.get_by_text("译 Teal",exact=True).wait_for()
    colors = page.locator("main section p + div").evaluate_all("(nodes)=>nodes.map(n=>getComputedStyle(n).color)")
    assert colors == ["rgb(0, 100, 94)", "rgb(160, 242, 220)", "rgb(99, 52, 156)"], colors
    page.get_by_role("button",name="恢复原文").click()
    before = page.evaluate("batches.length")
    page.get_by_role("button",name="翻译",exact=True).click()
    page.get_by_text("译 Teal",exact=True).wait_for()
    assert page.evaluate("batches.length") == before
    browser.close()
