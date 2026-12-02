import { createBackend } from '../electron/backend.js';
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import assert from 'node:assert';
const T=fs.mkdtempSync(path.join(os.tmpdir(),'xf-')); const ud=path.join(T,'ud'); const work=path.join(T,'work');
fs.mkdirSync(path.join(work,'sub/deep'),{recursive:true});
fs.writeFileSync(path.join(work,'a.txt'),'hello world');
const big=Buffer.alloc(3*1024*1024+17); for(let i=0;i<big.length;i++)big[i]=(i*31)&255; fs.writeFileSync(path.join(work,'sub/big.bin'),big);
fs.writeFileSync(path.join(work,'sub/deep/pic.jpg'),'jpgdata'); fs.writeFileSync(path.join(work,'dup1.dat'),Buffer.alloc(5000,7)); fs.writeFileSync(path.join(work,'sub/dup2.dat'),Buffer.alloc(5000,7));
const ev=[]; const b=createBackend({userData:ud,emit:(t,d)=>ev.push(t),kdf:{memKiB:8192,iterations:2,parallelism:1}});
const l=await b.list(work); assert.equal(l.items.length,3);
// encrypt/decrypt
const [enc]=await b.encrypt([path.join(work,'sub/big.bin')],'pw',{deleteOriginal:true},'j1');
assert(!fs.existsSync(path.join(work,'sub/big.bin')));
console.log('info',await b.inspectEncrypted(enc));
await assert.rejects(b.decrypt([enc],'bad'));
const [dec]=await b.decrypt([enc],'pw',{deleteEncrypted:true},'j2'); assert(fs.readFileSync(dec).equals(big)); assert.equal(path.basename(dec),'big.bin');
assert.equal(fs.readdirSync(path.join(work,'sub')).filter(f=>f.includes('.part')).length,0);
// zip + extract
const z=await b.zip([path.join(work,'sub'),path.join(work,'a.txt')],path.join(T,'out.zip'),{},'j3');
const ls=await b.listArchive(z); console.log('zip entries',ls.map(e=>e.name));
const ex=await b.extract(z,T,{},'j4'); assert(fs.readFileSync(path.join(ex,'sub/big.bin')).equals(big));
// zip+encrypt
const ze=await b.zip([path.join(work,'a.txt')],path.join(T,'sec.zip'),{password:'zz'},'j5'); assert(ze.endsWith('.zip.xflr'));
const [zd]=await b.decrypt([ze],'zz'); assert.equal(path.basename(zd),'sec.zip');
// trash
await b.remove([path.join(work,'a.txt')]); const tl=await b.trashList(); assert.equal(tl.length,1);
await b.trashRestore([tl[0].id]); assert(fs.existsSync(path.join(work,'a.txt')));
// vault
await b.vaultSetup('1234'); await b.vaultHide([path.join(work,'sub/deep')],'j6');
assert(!fs.existsSync(path.join(work,'sub/deep')));
let vl=await b.vaultList(); assert.equal(vl.length,1);
const rd=await b.vaultRead(vl[0].id); assert.equal(rd.data.toString(),'jpgdata');
await b.vaultLock(); await assert.rejects(b.vaultList()); await assert.rejects(b.vaultUnlock('0000')); await b.vaultUnlock('1234');
await b.vaultChangePassword('1234','5678'); await b.vaultLock(); await b.vaultUnlock('5678');
const [rs]=await b.vaultRestore([vl[0].id]); assert.equal(fs.readFileSync(rs,'utf8'),'jpgdata');
// vault store not visible in listings of userData
const ul=await b.list(ud); assert.equal(ul.items.length,0);
// analyzer/dups/search/cleaner
const an=await b.analyze(work,'j7'); console.log('analyze',an.files,an.bytes,Object.keys(an.byCat));
const du=await b.duplicates(work,'j8'); assert.equal(du.length,1);
const se=await b.search(work,'pic'); assert.equal(se.length,1);
// share
const s=await b.shareStart({root:work,port:18686}); const r1=await fetch('http://127.0.0.1:18686/'); assert((await r1.text()).includes('PIN'));
const r2=await fetch('http://127.0.0.1:18686/login',{method:'POST',body:'pin='+s.pin,headers:{'content-type':'application/x-www-form-urlencoded'},redirect:'manual'}); const ck=r2.headers.get('set-cookie').split(';')[0];
const r3=await fetch('http://127.0.0.1:18686/a.txt',{headers:{cookie:ck}}); assert.equal(await r3.text(),'hello world');
const r4=await fetch('http://127.0.0.1:18686/..%2f..%2fetc/passwd',{headers:{cookie:ck}}); console.log('traversal status',r4.status);
await b.shareStop();
console.log('ALL BACKEND TESTS PASS'); process.exit(0);
