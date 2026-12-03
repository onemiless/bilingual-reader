(() => {
  const extension = globalThis.browser ?? globalThis.chrome;
  const modelKeys = {openai:"openaiModel",chatgpt:"model",deepseek:"deepseekModel"};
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
  const incoming = new Map();
  const rendered = new Map();
  const translations = new Map();
  let generation = 0, running = false;
  const selectionText = () => window.getSelection()?.toString().trim();
  let progress = "";
  function restore() {
    ++generation;
    running = false;
    for (const node of rendered.values()) node.remove();
    rendered.clear();
    progress = "";
  }
  extension.runtime.onMessage.addListener((msg,sender,respond) => {
    if (msg.action === "paragraph") {
      incoming.get(msg.batchId)?.(msg.index,msg.text);
      respond(true);
      return;
    }
    if (!["toggle","state","restore"].includes(msg.action)) return;
    if (msg.action === "restore") restore();
    if (msg.action === "toggle") {
      if (running || (!selectionText() && rendered.size)) restore();
      else translate().catch(error => {progress = error.message; running = false;});
    }
    const label = running ? "停止翻译" : selectionText() ? "翻译选区" : rendered.size ? "恢复原文" : "翻译";
    respond({label,progress,running});
  });

  async function translate() {
    const run = ++generation;
    const targets = [];
    const anchors = new Map();
    const selection = window.getSelection();
    const excluded = "input,textarea,form,[translate=no],.notranslate,pre,[hidden],[contenteditable]:not([contenteditable=false])";
    if (selectionText()) {
      const range = selection.getRangeAt(0);
      const parent = range.commonAncestorContainer;
      const el = parent.nodeType === 1 ? parent : parent.parentElement;
      if (el && !el.closest(excluded)) {
        const end = range.endContainer;
        const last = end.nodeType === 1 ? end.childNodes[Math.max(0,range.endOffset-1)] || end : end;
        const lastElement = last.nodeType === 1 ? last : last.parentElement;
        const source = lastElement.closest("p,li,td,th,blockquote,h1,h2,h3,h4,h5,h6") || lastElement;
        targets.push([source,selectionText()]);
        anchors.set(source,last);
      }
    } else {
      const groups = new Map();
      const prose = new Set();
      function scan(root) {
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
          acceptNode(node) {
            if (node.nodeType === Node.TEXT_NODE) return NodeFilter.FILTER_ACCEPT;
            if (node.matches(excluded+",script,style,noscript,template,select,button,svg,canvas,[aria-hidden=true]") ||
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
          if (node.textContent.trim()) anchors.set(source,node);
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
    if (!targets.length) { progress = "没有可翻译的文字"; return; }
    running = true;

    try {
      const settings = await extension.storage.local.get(["provider",...Object.values(modelKeys),"target"]);
      const {provider = "openai",target:toLang = "zh-CN"} = settings;
      const model = settings[modelKeys[provider]] || "";

      let done = 0;
      let next = 0;
      function display(source,original,text) {
        if (!source.isConnected || text.trim() === original.trim()) return;
        const previous = rendered.get(source);
        if (previous?.isConnected && previous.textContent === text) return;
        previous?.remove();
        const node = source.ownerDocument.createElement("span");
        node.lang = toLang;
        node.translate = false;
        node.style.cssText = "display:block!important;float:none!important;position:static!important;margin:.18em 0 .45em;padding-inline-start:.7em;border-inline-start:2px solid #71988a;white-space:pre-line;font:inherit";
        node.textContent = text;
        // Keep a translation in the original cell, list item or layout column.
        let anchor = anchors.get(source);
        if (source.nodeType === 1 && anchor && source.contains(anchor) && anchor !== source) {
          while (anchor.parentNode !== source) anchor = anchor.parentNode;
          anchor.after(node);
        } else if (source.nodeType === 1) {
          source.append(node);
        } else {
          source.after(node);
        }
        node.style.setProperty("color",translationColor(source,node),"important");
        node.style.setProperty("-webkit-text-fill-color","currentColor","important");
        rendered.set(source,node);
      }
      async function requestBatch() {
        const start = next;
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
          const batchId = provider === "chatgpt" ? null : run+"-"+start;
          const previewed = new Set();
          if (batchId) incoming.set(batchId,(index,text) => {
            if (generation !== run) return;
            const original = missing[index];
            batch.forEach((item,i) => {
              if (item !== original) return;
              const [source] = targets[start+i];
              display(source,original,text);
              if (rendered.has(source)) previewed.add(source);
            });
          });
          const reply = await extension.runtime.sendMessage({action:"translate",parts:missing,provider,model,source:"auto",target:toLang,...(batchId && {batchId})})
            .catch(error => ({error:error.message}));
          incoming.delete(batchId);
          if (reply.error) {
            if (generation === run) for (const source of previewed) {
              rendered.get(source)?.remove();
              rendered.delete(source);
            }
            return reply;
          }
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
          progress = `正在翻译 · ${done}/${targets.length}`;
          const reply = await requestBatch();
          if (run !== generation) return;
          if (reply.error) throw Error(reply.error);
          for (const text of reply.translations) {
            const [source,original] = targets[index++];
            done++;
            display(source,original,text);
          }
        }
      }
      await Promise.all([translateBatches(),translateBatches()]);
      if (run === generation) progress = "";
    } catch (e) { if (run === generation) { ++generation; running = false; progress = e.message; } }
    finally { if (run === generation) { running = false; } }
  }
})();
