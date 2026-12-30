import { test } from 'node:test';
import assert from 'node:assert/strict';
import { collectPage,createAdminSearch } from './admin-search.mjs';
import {openRegistry} from './registry.mjs';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from './fixtures/database.mjs';

test('only a confirmed administrator can search and page grouped results',async()=>{
  const users=Array.from({length:25},(_,index)=>({id:String(index),title:'Fixture'}));
  let status=403;
  let searched=0;
  const search=createAdminSearch({
    accounts:{
      adminStatus:(req,write)=>write&&!req.headers.origin?403:status,
      current:()=>({hash:'synthetic-session'}),
      searchAdminUserPage:(query,_,page,size)=>{assert.equal(query,'fixture');searched++;return collectPage(users,page,size);},
      searchAdminUsernameChanges:()=>[],
    },
    registry:{searchAdminApps:()=>[],searchAdminDevelopers:()=>[]},
    mail:{searchSupport:()=>[{id:'ticket',title:'Fixture'}]},
    volumes:()=>[],
  });
  async function get(query){
    let result;
    const res={writeHead(code){return {end(body){result={code,body:JSON.parse(body)};}};}};
    await search({method:'GET',headers:{}},res,new URL('https://example.test/admin-search?'+query));
    return result;
  }
  assert.equal((await get('q=fixture')).code,403);
  assert.equal(searched,0);
  status=200;
  assert.equal((await get('q=fixture&size=0')).code,422);
  const {body:{groups}}=await get('q=%20Fixture%20&size=10');
  assert.equal(groups.users.total,25);
  assert.equal(groups.users.items.length,10);
  assert.equal(groups.support.items[0].id,'ticket');
  const {body:{groups:next}}=await get('q=fixture&size=10&section=users&page=99');
  assert.deepEqual(Object.keys(next),['users']);
  assert.equal(next.users.page,3);
  assert.deepEqual(next.users.items.map(item=>item.id),['20','21','22','23','24']);
});

test('streams page boundaries, clamps exactly and discards results if admin rights change',async()=>{
  let allowed=true,revoking=false,scanned=0;
  const search=createAdminSearch({accounts:{
    adminStatus:()=>allowed?200:403,current:()=>({hash:'session'}),
    searchAdminUserPage(query,aborted,page,size){
      return collectPage(this.searchAdminUsers(query,aborted),page,size);
    },
    async *searchAdminUsers(query,aborted){
      for(let i=0;i<30;i++){
        if(revoking&&i===5)allowed=false;
        if(aborted())return;
        scanned++;
        if(query==='user')yield {id:i};
      }
    }
  }});
  const get=async(query,page)=>{
    let response;
    await search({method:'GET'},{writeHead(status){return {end(body){response={status,...JSON.parse(body)};}};}},
      new URL('https://example.test/search?section=users&q='+query+'&page='+page));
    return response;
  };
  assert.deepEqual((await get('user',2)).groups.users.items.map(r=>r.id),Array.from({length:10},(_,i)=>10+i));
  assert.equal((await get('user',Number.MAX_SAFE_INTEGER)).groups.users.page,3);
  assert.deepEqual((await get('absent',4)).groups.users,{items:[],total:0,page:1});
  revoking=true;scanned=0;
  const denied=await get('user',1);
  assert.equal(denied.status,403);
  assert.equal(denied.groups,undefined);
  assert.equal(scanned,5);
  allowed=true;revoking=false;
  assert.equal((await get('user',1)).groups.users.total,30);
});

test('app and developer scans handle shared names, unlisted developers and revoked apps across batches',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'xid-directory-')),path=join(dir,'apps.sqlite');
  const registry=openRegistry(path),db=new DatabaseSync(path);
  try{
    const add=db.prepare("INSERT INTO clients(id,name,developer,callback,status) VALUES(?,'Team',?,'https://example.test','active')");
    const profile=db.prepare("INSERT INTO developer_profiles(owner,name) VALUES(?,'Team')");
    db.exec('BEGIN');
    for(let i=0;i<270;i++){
      const owner='dev'+i;
      add.run('app-'+i,owner);
      if(i<137)profile.run(owner);
    }
    add.run('extra','dev269');
    add.run('revoked','not-listed');
    db.exec("UPDATE clients SET status='revoked' WHERE id='revoked'; COMMIT");
    const name=owner=>'team-'+owner;
    const apps=await Array.fromAsync(registry.searchAdminApps('team',name,()=>false));
    const developers=await Array.fromAsync(registry.searchAdminDevelopers('team',name,()=>false));
    assert.equal(apps.length,271);
    assert.equal(new Set(apps.map(a=>a.id)).size,271);
    assert.equal(developers.length,270);
    assert.equal(new Set(developers.map(a=>a.id)).size,270);
    assert.deepEqual(developers.map(d=>d.id),db.prepare(`WITH owners(owner) AS (
      SELECT owner FROM developer_profiles UNION SELECT developer FROM clients WHERE status<>'revoked'
    ) SELECT o.owner FROM owners o LEFT JOIN developer_profiles d ON d.owner=o.owner ORDER BY d.name,o.owner`).all().map(row=>row.owner));
    assert.equal((await Array.fromAsync(registry.searchAdminApps('team',name,()=>true))).length,128);
    assert.equal((await Array.fromAsync(registry.searchAdminDevelopers('team',name,()=>true))).length,128);
  }finally{db.close();registry.close();rmSync(dir,{recursive:true,force:true});}
});
