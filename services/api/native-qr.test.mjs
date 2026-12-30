// SPDX-License-Identifier: AGPL-3.0-only
import assert from 'node:assert/strict';
import {createHash,randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {mkdtempSync,rmSync} from 'node:fs';
import {createServer} from 'node:http';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import sharp from 'sharp';
import {toQR} from 'toqr';
import {DatabaseSync} from './fixtures/database.mjs';
import {createAccounts} from './accounts.mjs';
import {createAppApprovals} from './app-approval.mjs';
import {createAccountApprovalRoute} from './account-approval.mjs';
import {createNativeApproval} from './native-approval.mjs';
import {openNativeSession} from './native-session.mjs';

const origin='https://id.example.test';
const key=()=>randomBytes(32).toString('base64url');
const hash=(value,encoding='hex')=>createHash('sha256').update(value).digest(encoding);
const native={'content-type':'application/json','x-authnjs-native':'account-manager','x-authnjs-device-platform':'ios'};

async function fixture(t){
  const dir=mkdtempSync(join(tmpdir(),'xid-native-qr-'));
  const database=join(dir,'accounts.sqlite');
  let advance=0;
  const approvals=createAppApprovals(()=>Date.now()+advance);
  const accounts=createAccounts({database,origin,approvals,profileKey:randomBytes(32)});
  const accountApproval=createAccountApprovalRoute({origin,accounts,approvals});
  const review=createNativeApproval({accounts,approvals,accountApproval});
  const db=new DatabaseSync(database);
  const at=Date.now(),mobile=key(),owner='test-owner';
  db.prepare('INSERT INTO accounts VALUES(?,?,?)').run(owner,'Reader',at);
  db.prepare('INSERT INTO identity_profiles VALUES(?,?,?,?,?)').run(owner,'reader','Demo','Reader','adult');
  db.prepare('INSERT INTO account_sessions VALUES(?,?,?,?)').run(hash(mobile),owner,at,at+30*86400000);
  openNativeSession(db).bind(hash(mobile));
  const server=createServer(async(req,res)=>{
    if(req.url==='/account/device/review')return review(req,res);
    return accounts.handle(req,res,req.url);
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{server.close();db.close();rmSync(dir,{recursive:true,force:true});});
  async function send(input,headers={},path='/account/native/qr',expected=200){
    const res=await fetch('http://127.0.0.1:'+server.address().port+path,{
      method:'POST',headers:{...native,...headers},body:JSON.stringify(input),
    });
    assert.equal(res.headers.get('cache-control'),'no-store');
    assert.equal(res.headers.get('set-cookie'),null);
    assert.equal(res.status,expected);
    return res.json();
  }
  async function start(){
    const verifier=key(),challenge=hash(verifier,'base64url');
    const data=await send({action:'start',challenge});
    const {code,request}=data;
    assert.equal(data.state,'waiting');
    assert.match(code,/^\d{6}$/);
    assert.ok(data.expires>at&&data.expires<=Date.now()+180000);
    const target=accountApproval.codePath(code);
    assert.match(target,/^\/account-approval\/[a-zA-Z0-9_-]{43}$/);
    assert.ok(!target.includes(request)&&!target.includes(verifier));
    const poll=async(action,other={})=>send({action,request,verifier,...other});
    return {image:data.image,code,request,target,poll,verifier};
  }
  const decision=(input,expected=200)=>send(input,{authorization:'Bearer '+mobile},'/account/device/review',expected);
  return {start,send,decision,db,mobile,accounts,expire(){advance+=181000;}};
}

test('the mobile code and QR route to the same explicit account review, and only the initiator redeems once',async t=>{
  const {start,decision,accounts,db,mobile}=await fixture(t);
  const flow=await start();
  assert.match(flow.image,/^data:image\/png;base64,/);
  const expected=toQR(origin+flow.target);
  const {data,info}=await sharp(Buffer.from(flow.image.split(',')[1],'base64')).greyscale().raw().toBuffer({resolveWithObject:true});
  const side=Math.sqrt(expected.length);
  assert.equal(info.width,(side+8)*8);
  assert.equal(data[0],255);
  for(let i=0;i<expected.length;i++){
    const row=Math.floor(i/side),col=i%side;
    assert.equal(data[((4+row)*8+4)*info.width+(4+col)*8+4],expected[i]?0:255);
  }
  const scan=await decision({target:flow.target});
  const code=await decision({code:flow.code});
  assert.equal(code.kind,'account');
  assert.equal(scan.username,code.username);
  assert.deepEqual(await flow.poll('finish'),{state:'waiting'});
  assert.equal((await decision({review:scan.review,action:'approve'})).approved,true);
  await decision({review:code.review,action:'approve'},409);
  assert.deepEqual(await flow.poll('check'),{state:'ready'});
  for(const verifier of [key(),flow.request,flow.target.split('/').pop()]){
    assert.deepEqual(await flow.poll('finish',{verifier}),{state:'expired'});
  }
  const [a,b]=await Promise.all([flow.poll('finish'),flow.poll('finish')]);
  const token=a.token||b.token;
  assert.ok(token&&token!==mobile);
  assert.deepEqual([a.state,b.state].sort(),['complete','expired']);
  assert.equal(accounts.nativeCurrent({headers:{...native,authorization:'Bearer '+token}}).owner,'test-owner');
  assert.equal(accounts.recentlyConfirmed({headers:{...native,authorization:'Bearer '+token}}),false);
  assert.equal(db.prepare('SELECT count(*) n FROM account_sessions').get().n,2);
  assert.deepEqual(await flow.poll('finish'),{state:'expired'});
});

test('native QR honors denial, abandonment, source session revocation and expiry without creating a session',async t=>{
  const {start,decision,expire,db,mobile}=await fixture(t);
  const abandoned=await start();
  const view=await decision({code:abandoned.code});
  assert.deepEqual(await abandoned.poll('cancel'),{state:'canceled'});
  await decision({review:view.review,action:'approve'},409);
  const denied=await start();
  const viewed=await decision({target:denied.target});
  await decision({review:viewed.review,action:'deny'});
  assert.deepEqual(await denied.poll('finish'),{state:'denied'});
  const approved=await start();
  const another=await decision({code:approved.code});
  await decision({review:another.review,action:'approve'});
  db.prepare('DELETE FROM account_sessions WHERE hash=?').run(hash(mobile));
  assert.deepEqual(await approved.poll('finish'),{state:'expired'});
  const late=await start();expire();
  assert.deepEqual(await late.poll('check'),{state:'expired'});
  assert.equal(db.prepare('SELECT count(*) n FROM account_sessions').get().n,0);
});

test('reject browser cookies, origins, ambient authority, malformed proofs, oversize requests and excessive starts',async t=>{
  const {send}=await fixture(t);
  const begin={action:'start',challenge:key()};
  for(const headers of [{origin},{cookie:'session=example'},{authorization:'Bearer '+key()},{'x-authnjs-native':'none'}]){
    await send(begin,headers,undefined,403);
  }
  await send({action:'start',challenge:'bad'},{},undefined,400);
  await send({action:'finish',request:key(),verifier:'bad'},{},undefined,400);
  await send({action:'unknown'},{},undefined,400);
  await send({data:'z'.repeat(650)},{},undefined,413);
  for(let i=0;i<11;i++)await send({...begin,challenge:key()});
  await send(begin,{},undefined,429);
});
