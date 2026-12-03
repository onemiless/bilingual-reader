// Only extension-origin pages and the background worker open this database.
async function vault() {
  return new Promise((resolve,reject) => {
    const request = indexedDB.open("bilingual-api-keys",1);
    request.onupgradeneeded = () => request.result.createObjectStore("keys");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
export async function readKey(provider) {
  const db = await vault();
  try {
    return await new Promise((resolve,reject) => {
      const request = db.transaction("keys").objectStore("keys").get(provider);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } finally { db.close(); }
}
export async function saveKey(provider,value) {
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
