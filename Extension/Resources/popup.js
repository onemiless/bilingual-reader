const extension = globalThis.browser ?? globalThis.chrome;
const button = document.querySelector("#toggle"), status = document.querySelector("#status");
const activeTab = extension.tabs.query({active:true,currentWindow:true}).then(([tab]) => tab.id);
let timer;
async function command(action) {
  clearTimeout(timer);
  try {
    const state = await extension.tabs.sendMessage(await activeTab,{action});
    button.textContent = state.label;
    button.disabled = false;
    document.querySelector("#progress").textContent = state.progress;
    if (state.running) timer = setTimeout(() => command("state"),350);
  } catch {
    button.disabled = true;
    document.querySelector("#progress").textContent = "请刷新网页并允许扩展访问此网站。";
  }
}
button.onclick = () => command("toggle");
command("state");

const picker = document.querySelector("#model");
const to = document.querySelector("#to");
const languages = {en:"英语","zh-CN":"简体中文","zh-TW":"繁体中文",ja:"日语",ko:"韩语",fr:"法语",de:"德语",es:"西班牙语",it:"意大利语",pt:"葡萄牙语",ru:"俄语"};
for (const [code,label] of Object.entries(languages)) {
  to.add(new Option(label,code));
}
const languageButton = document.querySelector("#languages");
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
  const panel = document.querySelector("fieldset");
  panel.hidden = !panel.hidden;
  languageButton.setAttribute("aria-expanded",String(!panel.hidden));
};
to.onchange = async () => {
  await extension.storage.local.set({target:to.value});
  showTarget(to.value);
  document.querySelector("fieldset").hidden = true;
  languageButton.setAttribute("aria-expanded","false");
  await command("restore");
  status.textContent = "已保存语言，点击翻译生效";
};
const providerPicker = document.querySelector("#provider");
const modelsButton = document.querySelector("#models");
const modelKeys = {openai:"openaiModel",chatgpt:"model",deepseek:"deepseekModel"};
const keysButton = document.querySelector("#keys");
keysButton.onclick = event => {
  if (event.isTrusted) extension.tabs.create({url:extension.runtime.getURL("options.html")});
};
function closeModels() {
  keysButton.hidden = providerPicker.hidden = picker.hidden = true;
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
  keysButton.hidden = providerPicker.hidden = false;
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
