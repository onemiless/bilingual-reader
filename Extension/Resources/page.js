(() => {
  const extension = globalThis.browser ?? globalThis.chrome;
  const host = document.createElement("div");
  host.style.cssText = "all:initial!important;position:fixed!important;right:16px!important;bottom:14vh!important;z-index:2147483647!important";
  const ui = host.attachShadow({mode:"closed"});
  ui.innerHTML = `<style>div{display:grid;justify-items:end;gap:5px;font:14px system-ui}button{font:inherit;padding:7px 12px;border:1px solid #72938d;border-radius:20px;background:#184d45;color:white;cursor:pointer}small:not(:empty){max-width:230px;background:white;color:#183c35;padding:6px;border-radius:6px}</style><div><button type="button">翻译</button><button id="languages" type="button" aria-expanded="false">语言</button><fieldset hidden><legend>翻译语言</legend><label>译文 <select id="to"></select></label></fieldset><button id="models" type="button">供应商与模型</button><select id="provider" aria-label="翻译供应商" hidden><option value="openai">OpenAI API</option><option value="chatgpt">ChatGPT 订阅</option><option value="deepseek">DeepSeek API</option></select><select id="model" aria-label="翻译模型" hidden></select><small role="status"></small></div>`;
  document.documentElement.append(host);
  const button = ui.querySelector("button"), status = ui.querySelector("small");
  const picker = ui.querySelector("#model");
  const to = ui.querySelector("#to");
  const languages = {en:"英语","zh-CN":"简体中文","zh-TW":"繁体中文",ja:"日语",ko:"韩语",fr:"法语",de:"德语",es:"西班牙语",it:"意大利语",pt:"葡萄牙语",ru:"俄语"};
  for (const [code,label] of Object.entries(languages)) {
    to.add(new Option(label,code));
  }
  const languageButton = ui.querySelector("#languages");
  function showTarget(target) {
    to.value = target;
    languageButton.textContent =  "自动识别 → "+languages[target];
  }
  const loadPair = async () => {
    const {target = "zh-CN"} = await extension.storage.local.get("target");
    showTarget(target);
  };
  loadPair();
  languageButton.onclick = async () => {
    await loadPair();
    const panel = ui.querySelector("fieldset");
    panel.hidden = !panel.hidden;
    languageButton.setAttribute("aria-expanded",String(!panel.hidden));
  };
  to.onchange = async () => {
    await extension.storage.local.set({target:to.value});
    showTarget(to.value);
    ui.querySelector("fieldset").hidden = true;
    languageButton.setAttribute("aria-expanded","false");
    if (running || rendered.size) {
      ++generation;
      running = false;
      for (const node of rendered.values()) node.remove();
      rendered.clear();
      update();
    }
    status.textContent = "已保存语言，点击翻译生效";
  };
  const providerPicker = ui.querySelector("#provider");
  const modelsButton = ui.querySelector("#models");
  const modelKeys = {openai:"openaiModel",chatgpt:"model",deepseek:"deepseekModel"};
  function closeModels() {
    providerPicker.hidden = picker.hidden = true;
    modelsButton.setAttribute("aria-expanded","false");
    status.textContent = "";
  }
  async function showModels() {
    const provider = providerPicker.value;
    picker.hidden = true;
    try {
      status.textContent = "正在读取模型…";
      const reply = await extension.runtime.sendMessage({action:"models",provider});
      if (providerPicker.hidden || providerPicker.value !== provider) return;
      if (reply.error) throw Error(reply.error);
      if (!reply.models.length) throw Error("当前账号没有可用模型。");
      picker.replaceChildren(new Option("自动选择", ""), ...reply.models.map(m => new Option(m.displayName || m.slug, m.slug)));
      const key = modelKeys[provider];
      const saved = await extension.storage.local.get(key);
      picker.value = reply.models.some(m => m.slug === saved[key]) ? saved[key] : "";
      picker.hidden = false;
      status.textContent = "";
    } catch (e) {status.textContent = e.message;}
  }
  modelsButton.onclick = async event => {
    if (!event.isTrusted) return;
    if (!providerPicker.hidden) { closeModels(); return; }
    const {provider = "openai"} = await extension.storage.local.get("provider");
    providerPicker.value = provider;
    providerPicker.hidden = false;
    modelsButton.setAttribute("aria-expanded","true");
    await showModels();
  };
  providerPicker.onchange = async () => {
    await extension.storage.local.set({provider:providerPicker.value});
    closeModels();
  };
  picker.onchange = async () => {
    const key = modelKeys[providerPicker.value];
    await extension.storage.local.set({[key]:picker.value});
    closeModels();
  };
  const swatch = document.createElement("canvas");
  swatch.width = swatch.height = 1;
  const brush = swatch.getContext("2d", {willReadFrequently:true});
  function translationColor(source, translation) {
    const layers = [];
    for (let el = translation; el; el = el.parentElement || el.getRootNode().host) {
      layers.push(getComputedStyle(el).backgroundColor);
    }
    const scheme = getComputedStyle(translation).colorScheme;
    brush.fillStyle = scheme === "dark" || (scheme.includes("dark") && matchMedia("(prefers-color-scheme: dark)").matches) ? "#111" : "#fff";
    brush.fillRect(0,0,1,1);
    for (const color of layers.reverse()) {
      brush.fillStyle = color;
      brush.fillRect(0,0,1,1);
    }
    const rgb = () => Array.from(brush.getImageData(0,0,1,1).data).slice(0,3);
    const luminance = channels => channels.reduce((sum,channel,i) => {
      const v = channel/255;
      return sum + [0.2126,0.7152,0.0722][i] * (v <= 0.04045 ? v/12.92 : ((v+0.055)/1.055)**2.4);
    },0);
    const background = luminance(rgb());
    brush.fillStyle = getComputedStyle(source.nodeType === 1 ? source : source.parentElement).color;
    brush.fillRect(0,0,1,1);
    const original = rgb();
    // Prefer teal, switching hue if the original already uses a similar color.
    for (const color of ["#00645e","#a0f2dc","#63349c","#efd4ff","#111","#fff","#000"]) {
      brush.fillStyle = color;
      brush.fillRect(0,0,1,1);
      const channels = rgb(), ink = luminance(channels);
      if ((Math.max(ink,background)+0.05)/(Math.min(ink,background)+0.05) >= 4.5 &&
          Math.hypot(...channels.map((v,i)=>v-original[i])) >= 58) return color;
    }
    return background > 0.179 ? "#000" : "#fff";
  }
  const rendered = new Map();
  const translations = new Map();
  let generation = 0, running = false;
  const selectionText = () => window.getSelection()?.toString().trim();
  function update() {
    button.textContent = running ? "停止翻译" : selectionText() ? "翻译选区" : rendered.size ? "恢复原文" : "翻译";
  }
  document.addEventListener("selectionchange",update);
  button.onmousedown = event => event.preventDefault();
  button.onclick = event => { if (event.isTrusted) toggle(); };
  extension.runtime.onMessage.addListener(msg => { if (msg.action === "toggle") toggle(); });

  async function toggle() {
    const run = ++generation;
    if (running || (!selectionText() && rendered.size)) {
      running = false;
      for (const node of rendered.values()) node.remove();
      rendered.clear();
      status.textContent = "";
      update();
      return;
    }
    const targets = [];
    const selection = window.getSelection();
    const excluded = "input,textarea,form,[translate=no],.notranslate,pre,[hidden],[contenteditable]:not([contenteditable=false])";
    if (selectionText()) {
      const parent = selection.getRangeAt(0).commonAncestorContainer;
      const el = parent.nodeType === 1 ? parent : parent.parentElement;
      if (el && !el.closest(excluded)) targets.push([el.closest("p,li,blockquote") || el,selectionText()]);
    } else {
      const groups = new Map();
      const prose = new Set();
      function scan(root) {
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
          acceptNode(node) {
            if (node.nodeType === Node.TEXT_NODE) return NodeFilter.FILTER_ACCEPT;
            if (node === host || node.matches(excluded+",script,style,noscript,template,select,button,svg,canvas,[aria-hidden=true]") ||
                getComputedStyle(node).display === "none") return NodeFilter.FILTER_REJECT;
            return NodeFilter.FILTER_ACCEPT;
          }
        });
        while (walker.nextNode()) {
          const node = walker.currentNode;
          if (node.nodeType === Node.ELEMENT_NODE) {
            if (node.shadowRoot) scan(node.shadowRoot);
            if (node.tagName === "IFRAME" && node.contentDocument?.body) scan(node.contentDocument.body);
            continue;
          }
          const el = node.parentElement;
          if (!el || !node.textContent || getComputedStyle(el).visibility !== "visible") continue;
          const range = node.ownerDocument.createRange();
          range.selectNodeContents(node);
          if (!range.getClientRects().length) continue;
          let block = el;
          while (block.parentElement && ["inline","contents"].includes(getComputedStyle(block).display))
            block = block.parentElement;
          // Keep loose text at its own position instead of placing a translation after the entire body.
          const source = block === root || block === node.ownerDocument.body ? node : block;
          if (node.textContent.trim() && !el.closest("code")) prose.add(source);
          groups.set(source,(groups.get(source) || "") + node.textContent);
        }
      }
      scan(document.body);
      for (const [el,text] of groups) if (prose.has(el)) targets.push([el,text.trim()]);
    }
    function priority([node]) {
      const el = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
      const box = el.getBoundingClientRect();
      return (box.bottom > 0 && box.top < innerHeight ? 0 : 2) + (el.closest("article,main,[role=main]") ? 0 : 1);
    }
    const order = new Map(targets.map(item => [item,priority(item)]));
    targets.sort((a,b) => order.get(a)-order.get(b));
    if (!targets.length) { status.textContent = "没有可翻译的文字"; return; }
    running = true;
    update();
    try {
      const settings = await extension.storage.local.get(["provider",...Object.values(modelKeys),"target"]);
      const {provider = "openai",target:toLang = "zh-CN"} = settings;
      const model = settings[modelKeys[provider]] || "";
      showTarget(toLang);
      let done = 0;
      let next = 0;
      async function requestBatch() {
        const batch = [];
        let size = 0;
        for (const [,text] of targets.slice(next,next+(next === 0 ? 4 : 20))) {
          if (size+text.length > 12000) break;
          batch.push(text);
          size += text.length;
        }
        if (!batch.length) {
          next = targets.length;
          return Promise.resolve({error:"单段文字过长，请选中一部分翻译。"});
        }
        next += batch.length;
        const keyFor = text => JSON.stringify([provider,model,toLang,text]);
        const results = new Map(batch.map(text => [text,translations.get(keyFor(text))]));
        const missing = [...results.keys()].filter(text => results.get(text) === undefined);
        if (missing.length) {
          const reply = await extension.runtime.sendMessage({action:"translate",parts:missing,provider,model,source:"auto",target:toLang})
            .catch(error => ({error:error.message}));
          if (reply.error) return reply;
          missing.forEach((original,i) => {
            results.set(original,reply.translations[i]);
            const key = keyFor(original);
            translations.set(key,reply.translations[i]);
            if (translations.size > 512) translations.delete(translations.keys().next().value);
          });
        }
        return {translations:batch.map(text => results.get(text))};
      }
      async function translateBatches() {
        while (next < targets.length && run === generation) {
          let index = next;
          status.textContent = `正在翻译 · ${done}/${targets.length}`;
          const reply = await requestBatch();
          if (run !== generation) return;
          if (reply.error) throw Error(reply.error);
          for (const text of reply.translations) {
            const [source,original] = targets[index++];
            done++;
            if (!source.isConnected || text.trim() === original.trim()) continue;
            rendered.get(source)?.remove();
            const node = document.createElement("div");
            node.lang = toLang;
            node.translate = false;
            node.style.cssText = "margin:.35em 0 .8em;padding-inline-start:.7em;border-inline-start:2px solid #71988a;white-space:pre-line;font:inherit";
            node.textContent = text;
            source.after(node);
            node.style.setProperty("color",translationColor(source,node),"important");
            node.style.setProperty("-webkit-text-fill-color","currentColor","important");
            rendered.set(source,node);
          }
        }
      }
      await Promise.all([translateBatches(),translateBatches()]);
      if (run === generation) status.textContent = "";
    } catch (e) { if (run === generation) { ++generation; running = false; update(); status.textContent = e.message; } }
    finally { if (run === generation) { running = false; update(); } }
  }
})();
