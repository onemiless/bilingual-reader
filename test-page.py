from pathlib import Path
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=p.chromium.executable_path)
    page = browser.new_page()
    page.set_content('<article hidden><p>hidden</p></article><main><span translate="no">private</span><code>private</code><div>Hello <code>example.org</code> <span>world</span></div><table><tr><td>cell</td></tr></table><input value="private"></main>')
    page.evaluate("""() => {
      let settings = {provider:"chatgpt"};
      window.browser = {storage:{local:{get:async()=>settings,set:async v=>Object.assign(settings,v)}},
        runtime:{onMessage:{addListener(fn){window.receive=fn}},sendMessage:async msg=>{
          if(msg.action==='models') return {models:[{slug:'a'},{slug:'b'}]};
          window.request=msg; return {translations:msg.parts.map(x=>'译 '+x)};
        }}};
    }""")
    page.add_script_tag(path=str(Path(__file__).parent.joinpath("Extension/Resources/page.js").resolve()))
    assert page.locator("button,select,html > div").count() == 0
    resources = Path(__file__).parent / "Extension/Resources"
    def open_popup():
        with page.expect_popup() as opened:
            page.evaluate("window.open('about:blank')")
        popup = opened.value
        popup.set_content((resources / "popup.html").read_text().replace('<script src="popup.js"></script>', ''))
        popup.evaluate("""window.browser={...opener.browser,tabs:{
          query:async()=>[{id:1}],sendMessage:async(id,msg)=>new Promise(resolve=>opener.receive(msg,{},resolve))}}""")
        popup.add_script_tag(path=str((resources / "popup.js").resolve()))
        return popup
    popup = open_popup()
    popup.get_by_role("button",name="供应商与模型",exact=True).click()
    popup.get_by_label("翻译模型").select_option("b")
    popup.get_by_role("button",name="翻译",exact=True).click()
    page.get_by_text("译 Hello example.org world",exact=True).wait_for()
    assert page.evaluate("request") == {"action":"translate","provider":"chatgpt","model":"b","source":"auto","target":"zh-CN","parts":["Hello example.org world","cell"]}
    popup.get_by_role("button",name="恢复原文").click()
    assert not page.get_by_text("译 Hello example.org world",exact=True).count()
    popup.get_by_role("button",name="自动识别 → 简体中文").click()
    popup.get_by_label("译文").select_option("ja")
    popup.get_by_role("button",name="翻译",exact=True).click()
    page.get_by_text("译 Hello example.org world",exact=True).wait_for()
    assert page.evaluate("request.source === 'auto' && request.target === 'ja' && request.model === 'b'")
    assert page.get_by_text("译 Hello example.org world",exact=True).get_attribute("lang") == "ja"
    popup.get_by_role("button",name="恢复原文").click()
    assert popup.get_by_label("翻译模型").is_hidden()
    popup.get_by_role("button",name="供应商与模型").click()
    popup.get_by_label("翻译供应商").select_option("deepseek")
    popup.get_by_role("button",name="翻译",exact=True).click()
    page.get_by_text("译 Hello example.org world",exact=True).wait_for()
    assert popup.get_by_label("翻译供应商").is_hidden()
    assert page.evaluate("request.provider === 'deepseek' && request.model === ''")
    popup.get_by_role("button",name="恢复原文").click()
    page.evaluate("""() => {
      document.querySelector("main").innerHTML=Array.from({length:45},(_,i)=>'<p>Line '+i+'</p>').join('');
      window.batches=[];window.active=0;window.maxActive=0;
      browser.runtime.sendMessage=async ({parts})=>{
        batches.push(parts.length);maxActive=Math.max(maxActive,++active);
        await new Promise(resolve=>setTimeout(resolve,parts.length===4?30:5));active--;
        return {translations:parts.map(x=>'译 '+x)};
      };
    }""")
    popup.get_by_role("button",name="翻译",exact=True).click()
    page.get_by_text("译 Line 44",exact=True).wait_for()
    assert page.evaluate("batches") == [4,20,20,1]
    assert page.evaluate("maxActive") == 2
    assert page.evaluate("Array.from(document.querySelectorAll('main p')).every(p=>p.lastElementChild.textContent==='译 '+p.firstChild.textContent)")
    popup.get_by_role("button",name="恢复原文").click()
    page.evaluate("""document.querySelector('main').innerHTML = '<section style="background:white;color:black"><p>Light</p></section><section style="background:#111;color:white"><p>Dark</p></section><section style="background:white;color:#00645e"><p>Teal</p></section>'""")
    popup.get_by_role("button",name="翻译",exact=True).click()
    page.get_by_text("译 Teal",exact=True).wait_for()
    colors = page.locator("main section p > span[translate=no]").evaluate_all("(nodes)=>nodes.map(n=>getComputedStyle(n).color)")
    assert colors == ["rgb(0, 100, 94)", "rgb(160, 242, 220)", "rgb(99, 52, 156)"], colors
    popup.get_by_role("button",name="恢复原文").click()
    before = page.evaluate("batches.length")
    popup.get_by_role("button",name="翻译",exact=True).click()
    page.get_by_text("译 Teal",exact=True).wait_for()
    assert page.evaluate("batches.length") == before
    popup.get_by_role("button",name="恢复原文").click()
    page.evaluate("""document.querySelector('main').innerHTML='<section style="display:grid;grid-template-columns:1fr 1fr"><p>Left</p><p>Right</p></section><div style="display:flex"><p>First</p><p>Second</p></div><ul><li>Outer<ul><li>Inner</li></ul></li></ul><table><tr><td>A</td><td>B</td></tr></table>'""")
    original = page.locator("main").inner_html()
    popup.get_by_role("button",name="翻译",exact=True).click()
    page.get_by_text("译 Inner",exact=True).wait_for()
    page.wait_for_function("document.querySelectorAll('main [translate=no]').length === 8")
    assert page.locator("main p, main li, main td").evaluate_all("""els=>els.every(el=>{
      const range=document.createRange(); range.selectNode(el.firstChild);
      const translation=el.firstElementChild.getBoundingClientRect();
      const source=range.getBoundingClientRect();
      return translation.top >= source.bottom-1 && Math.abs(translation.left-source.left)<2;
    })""")
    popup.get_by_role("button",name="恢复原文").click()
    assert page.locator("main").inner_html() == original
    page.evaluate("""() => {
      document.querySelector("main").innerHTML="<p>Background job</p>";
      browser.runtime.sendMessage=async()=>{await new Promise(r=>setTimeout(r,600));return {translations:["后台完成"]}};
    }""")
    popup.get_by_role("button",name="翻译",exact=True).click()
    popup.close()
    page.get_by_text("后台完成",exact=True).wait_for()
    popup = open_popup()
    popup.get_by_role("button",name="恢复原文").click()
    assert page.locator("main [translate=no],button,select").count() == 0
    page.evaluate("""() => {
      document.querySelector("main").innerHTML="<p>First paragraph</p><p>Second paragraph</p>";
      browser.runtime.sendMessage=({batchId})=>new Promise(resolve=>{
        receive({action:"paragraph",batchId,index:0,text:"第一段"},{},()=>{});
        window.finishBatch=()=>resolve({translations:["第一段","第二段"]});
      });
    }""")
    popup.get_by_role("button",name="翻译",exact=True).click()
    page.get_by_text("第一段",exact=True).wait_for()
    assert page.locator("main [translate=no]").count() == 1
    page.evaluate("finishBatch()")
    page.get_by_text("第二段",exact=True).wait_for()
    assert page.locator("main [translate=no]").count() == 2
    browser.close()
