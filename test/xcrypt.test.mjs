import * as X from '../src/core/xcrypt.js';
import assert from 'node:assert';
const kdf={memKiB:8192,iterations:2,parallelism:1};
for (const size of [0,1,1000,4096,8192,8193,20000]) {
  const data=crypto.getRandomValues(new Uint8Array(Math.min(size,65536))); const d2=new Uint8Array(size); for(let i=0;i<size;i++)d2[i]=data[i%data.length];
  const w=X.memWriter();
  await X.encryptStream({read:X.memReader(d2),write:w.write,password:'pässwörd',kdf,chunkSize:4096,meta:{name:'a.bin',size}});
  const blob=w.result();
  const {data:out,meta}=await X.decryptBytes(blob,{password:'pässwörd'});
  assert.deepStrictEqual(out,d2); assert.equal(meta.name,'a.bin');
  // wrong pw
  await assert.rejects(X.decryptBytes(blob,{password:'nope'}),e=>e.code==='EAUTH');
  // truncation: drop last chunk entirely
  if(size>4096){ const hdr=blob.length; // find structure by re-reading: drop last 10 bytes
    await assert.rejects(X.decryptBytes(blob.slice(0,blob.length-10),{password:'pässwörd'}));
  }
  // tamper
  const t=blob.slice(); t[t.length-5]^=1; await assert.rejects(X.decryptBytes(t,{password:'pässwörd'}));
}
// clean truncation at chunk boundary: 3 full chunks of 4096 -> chunk record size 4+4096+16
const d=new Uint8Array(4096*3); const w=X.memWriter();
await X.encryptStream({read:X.memReader(d),write:w.write,password:'p',kdf,chunkSize:4096});
const b=w.result(); const rec=4+4096+16;
await assert.rejects(X.decryptBytes(b.slice(0,b.length-rec),{password:'p'}),e=>{console.log(' boundary trunc ->',e.code);return true});
// vault
const {record,key}=await X.createVault('1234',kdf);
const k2=await X.unlockVault(record,'1234');
const blob2=await X.encryptBytes(new TextEncoder().encode('secret'),{key});
assert.equal(new TextDecoder().decode((await X.decryptBytes(blob2,{key:k2})).data),'secret');
await assert.rejects(X.unlockVault(record,'0000'));
const r2=await X.rewrapVault(record,'1234','9999'); await X.unlockVault(r2,'9999');
assert.equal(new TextDecoder().decode((await X.decryptBytes(blob2,{key:await X.unlockVault(r2,'9999')})).data),'secret');
console.log('ALL XCRYPT TESTS PASS');
// v2: key file mode
{
  const kf = await X.keyfileDigest(new TextEncoder().encode('my secret key file'));
  const blob = await X.encryptBytes(new TextEncoder().encode('two-factor'), { password: 'pw', keyfile: kf, kdf });
  assert.equal(blob[5], 3);
  await assert.rejects(X.decryptBytes(blob, { password: 'pw' }), (e) => e.code === 'EKEYFILE');
  await assert.rejects(X.decryptBytes(blob, { password: 'pw', keyfile: await X.keyfileDigest(new Uint8Array([1])) }), (e) => e.code === 'EAUTH');
  assert.equal(new TextDecoder().decode((await X.decryptBytes(blob, { password: 'pw', keyfile: kf })).data), 'two-factor');
  console.log('KEYFILE MODE PASS');
}
