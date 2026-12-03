import {readKey,saveKey} from "./keys.js";
const provider = document.querySelector("#provider"), key = document.querySelector("#key"), status = document.querySelector("#status");
async function refresh() {
  const current = provider.value;
  key.value = "";
  const saved = await readKey(current);
  if (current === provider.value) status.textContent = saved ? "此供应商的密钥已保存。" : "此供应商尚未设置密钥。";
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
