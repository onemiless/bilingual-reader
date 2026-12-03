// Only extension-origin pages and the background worker open this database.
async function vault() {
  return new Promise((resolve,reject) => {
    const request = indexedDB.open("bilingual-api-keys",1);
    request.onupgradeneeded = () => request.result.createObjectStore("keys");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
async function legacyRead(provider) {
  const db = await vault();
  try {
    return await new Promise((resolve,reject) => {
      const request = db.transaction("keys").objectStore("keys").get(provider);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } finally { db.close(); }
}
async function legacyWrite(provider,value) {
  const db = await vault();
  try {
    await new Promise((resolve,reject) => {
      const tx = db.transaction("keys","readwrite");
      const store = tx.objectStore("keys");
      if (value) store.put(value,provider); else store.delete(provider);
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}

export const usesKeychain = location.protocol === "safari-web-extension:";
async function native(action,provider,value) {
  const result = await browser.runtime.sendNativeMessage("local.mile.SafariBilingual",{action,provider,...(value && {value})});
  if (!result || result.error) throw Error(result?.error || "钥匙串未响应");
  return result;
}
async function lookup(provider,action) {
  if (!usesKeychain) return legacyRead(provider);
  const entry = await native(action,provider);
  if (entry.saved) return action === "has" ? true : entry.value;
  const previous = await legacyRead(provider);
  if (previous) await saveKey(provider,previous);
  return previous;
}
export const readKey = provider => lookup(provider,"get");
export const hasKey = async provider => Boolean(await lookup(provider,"has"));
export async function saveKey(provider,value) {
  if (!usesKeychain) return legacyWrite(provider,value);
  if (value) {
    await native("save",provider,value);
    await legacyWrite(provider,"");
  } else {
    await legacyWrite(provider,"");
    await native("remove",provider);
  }
}
export async function importLegacy(provider,file) {
  if (file.name !== provider+".enc" || file.size > 16384) throw Error("请选择 "+provider+".enc");
  const bytes = new Uint8Array(await file.arrayBuffer());
  await native("import",provider,btoa(String.fromCharCode(...bytes)));
  await legacyWrite(provider,"");
}
