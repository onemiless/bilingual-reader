const assert = require('node:assert/strict');
const {mkdtempSync,rmSync} = require('node:fs');
const {tmpdir} = require('node:os');
const {join} = require('node:path');
const {randomBytes} = require('node:crypto');
const {createChatGPT} = require('./App/SDK/siwc.cjs');
const store = mkdtempSync(join(tmpdir(),'bilingual-test-'));
async function check() {
  // Use a disposable encryption provider. Stop before user authentication.
  const controller = new AbortController();
  let verified = false;
  const client = createChatGPT({appName:'Safari Bilingual',appId:'safari-bilingual',redirectPort:0,
    storageDir:store,sendHostId:true,credentialEncryption:{id:'fixture',isAvailable:()=>true,
      encrypt:()=>{throw Error('unexpected credential write')},decrypt:()=>{throw Error('unexpected credential read')}},
    openBrowser:url=>{
      const link = new URL(url);
      assert.equal(link.origin,'https://auth.openai.com');
      assert.equal(link.searchParams.get('code_challenge_method'),'S256');
      assert.ok(link.searchParams.get('scope').split(' ').includes('chatgpt.tokens.use.direct'));
      assert.equal(link.searchParams.get('client_id'),'dynamic_agent_client');
      verified=true;
      controller.abort();
    }
  });
  await assert.rejects(client.signIn({signal:controller.signal}), e => {if (!verified) console.error(e.message); return true});
  assert.ok(verified);
}
check().finally(()=>rmSync(store,{recursive:true,force:true}));
