import {hasKey,saveKey,importLegacy,usesKeychain} from "./keys.js";
const provider = document.querySelector("#provider"), key = document.querySelector("#key"), status = document.querySelector("#status");
async function refresh() {
  const current = provider.value;
  key.value = "";
  let saved;
  try { saved = await hasKey(current); } catch (error) {status.textContent = "无法检查已保存的密钥："+error.message;return;}
  if (current !== provider.value) return;
  key.placeholder = saved ? "已保存；输入新密钥可替换" : "输入 API Key";
  status.textContent = saved ? "此供应商的密钥已保存。" : "此供应商尚未设置密钥。";
}
async function persist(value) {
  try {
    await saveKey(provider.value,value);
    await refresh();
  } catch {status.textContent = "无法写入浏览器扩展存储。";}
}
provider.onchange = refresh;
document.querySelector("form").onsubmit = event => {
  event.preventDefault();
  if (key.value.trim()) persist(key.value.trim());
};
document.querySelector("#remove").onclick = () => persist("");
refresh();

document.querySelector("#legacy").hidden = !usesKeychain;
document.querySelector("#file").onchange = async event => {
  const file = event.target.files[0];
  if (!file) return;
  try { await importLegacy(provider.value,file); await refresh(); }
  catch (error) {status.textContent = "导入失败："+error.message;}
  event.target.value = "";
};
