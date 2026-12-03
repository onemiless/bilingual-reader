const extension = globalThis.browser ?? globalThis.chrome;
extension.action.onClicked.addListener(tab => extension.tabs.sendMessage(tab.id, {action:"toggle"}));
extension.runtime.onMessage.addListener((msg, sender, respond) => {
  if (!sender.tab || !["models","translate"].includes(msg.action)) return;
  (async () => {
    try {
      const response = await fetch("http://127.0.0.1:58437/" + msg.action, {
        method:"POST", headers:{"X-Provider":msg.provider || "chatgpt","X-Bilingual":"2","Content-Type":"application/json"},
        body:msg.action === "translate" ? JSON.stringify({parts:msg.parts, model:msg.model,provider:msg.provider,source:msg.source,target:msg.target}) : undefined
      });
      if (!response.ok) return {error:await response.text()};
      return msg.action === "models" ? {models:await response.json()} : {translations:await response.json()};
    } catch { return {error:"请先打开新版双语阅读，并允许扩展访问本机翻译服务。"}; }
  })().then(respond);
  return true;
});
