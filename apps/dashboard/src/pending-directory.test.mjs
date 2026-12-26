// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {queueDirectoryChange,journalFor,withDirectoryEdits,directoryChange} from './pending-directory.ts';
import {recoverSessionOutbox} from './session-outbox.ts';

const owner=randomUUID(),other=randomUUID();
const person={id:'a.vcf',tag:'"one"',title:'Alex',hasPhoto:true,notes:'Note',attributes:[
  {kind:'phone',label:'Home',value:'123',id:4},{kind:'email',label:'Other',value:'example@example.test',id:5}
]};
const event={id:'b.ics',title:'Lunch',tag:'"two"',start:'20261227',end:'20261228'};
const newPerson={title:'Robin',id:'',photo:'fake-portrait'};
const contacts=journalFor('contacts'),calendar=journalFor('calendar');
function memory(){
  const data=new Map();
  return {data,id:randomUUID,get:async key=>structuredClone(data.get(key)),
    put:async(k,v)=>data.set(k,structuredClone(v)),remove:async k=>data.delete(k)};
}
const queue=(store,...rest)=>queueDirectoryChange('contacts',owner,store,...rest);
const meeting=(store,...rest)=>queueDirectoryChange('calendar',owner,store,...rest);
test('successive unsent vCard edits preserve the first revision, row IDs and untouched fields',async()=>{
  const store=memory();
  const extra={kind:'phone',label:'Work',value:'456'};
  const one=await queue(store,{...person,title:'Morgan',attributes:[person.attributes[1],extra]},person);
  const [shown]=withDirectoryEdits([person],one);
  assert.equal(shown.title,'Morgan');
  const two=await queue(store,{...shown,notes:'Revised',attributes:[person.attributes[1],{...extra,value:'789'}]},shown);
  assert.equal(two.length,1);
  assert.equal(two[0].mutation.tag,person.tag);
  assert.equal(two[0].mutation.notes,'Revised');
  assert.equal(two[0].mutation.title,'Morgan');
  assert.deepEqual(two[0].mutation.attributeChanges,[{id:4,kind:'phone',remove:true},{...extra,value:'789'}]);
  for(const field of ['hasPhoto','photo','local','waiting','attributes','original'])assert.ok(!(field in two[0].mutation));
  await assert.rejects(queue(store,shown,shown),/Stale/);
  const [updated]=withDirectoryEdits([person],two);
  const cleared=await queue(store,{...updated,title:'Alex',photo:null},updated);
  assert.ok(!('title' in cleared[0].mutation));
  assert.equal(cleared[0].mutation.photo,null);
  assert.equal(withDirectoryEdits([person],cleared)[0].hasPhoto,false);
});
test('a contact created offline keeps a stable card, and deleting it cancels upload',async()=>{
  const store=memory();
  const [first]=withDirectoryEdits([],await queue(store,newPerson));
  assert.ok(first.id.endsWith('.vcf')&&first.hasPhoto);
  const [updated]=withDirectoryEdits([],await queue(store,{...first,phone:'123'},first));
  assert.equal(updated.id,first.id);
  assert.notEqual(updated.local,first.local);
  await assert.rejects(queue(store,first,first,true),/Stale/);
  assert.deepEqual(await queue(store,updated,updated,true),[]);
  await contacts.flush(owner,store,assert.fail);
});
test('event edits keep recurrence and local dates, and a pending removal has no private payload',async()=>{
  const store=memory();
  const series={...event,frequency:'WEEKLY',reminderMinutes:20,location:'Harbor'};
  const [shown]=withDirectoryEdits([event],await meeting(store,series,event));
  assert.equal(shown.repeat.rule,'FREQ=WEEKLY');
  const rows=await meeting(store,{...shown,start:'20261228',end:'20261229'},shown);
  const {mutation}=rows[0];
  assert.equal(mutation.frequency,'WEEKLY');
  assert.equal(mutation.start,'20261228');
  assert.equal(mutation.end,'20261229');
  assert.equal(mutation.reminderMinutes,20);
  assert.equal(mutation.location,'Harbor');
  const [edited]=withDirectoryEdits([event],rows);
  const removed=await meeting(store,edited,edited,true);
  assert.deepEqual(withDirectoryEdits([event],removed),[]);
  assert.deepEqual(removed[0].mutation,{owner,operation:removed[0].mutation.operation,id:event.id,tag:event.tag,action:'delete'});
  assert.throws(()=>directoryChange('calendar',owner,event,{...event,repeat:{readOnly:true}}),/Stale/);
});
test('lost replies retried under the same identity, with foreign or malformed acknowledgments rejected',async()=>{
  const store=memory(),sent=[];
  await queue(store,newPerson);
  const attempt=reply=>contacts.flush(owner,store,async(path,body)=>{
    assert.equal(path,'contacts');
    sent.push(JSON.stringify(body));
    return reply();
  });
  for(const reply of [()=>{throw Error('network');},()=>({owner:other,items:[]}),()=>({items:[]}),()=>({owner})]){
    await attempt(reply);
    const [row]=withDirectoryEdits([],await contacts.list(owner,store));
    assert.equal(row.waiting,true);
    await assert.rejects(queue(store,row,row,true),/Stale/);
  }
  await Promise.all([attempt(()=>({owner,items:[]})),attempt(()=>assert.fail())]);
  assert.equal(sent.length,5);
  assert.equal(new Set(sent).size,1);
  assert.deepEqual(await contacts.list(owner,store),[]);
});
test('conflicts stay reviewable, without suppressing independent entries or overwriting newer data',async()=>{
  const store=memory();
  await meeting(store,{...event,title:'Dinner'},event);
  await meeting(store,{id:'',title:'Tea',start:'20261230'});
  let n=0;
  await calendar.flush(owner,store,async(path,change)=>{
    assert.equal(path,'calendar');
    ++n;
    if(change.action==='update')throw {status:412};
    return {owner,items:[]};
  });
  const conflicts=await calendar.list(owner,store);
  assert.equal(n,2);
  assert.equal(conflicts.length,1);
  assert.equal(conflicts[0].conflict,true);
  assert.equal(conflicts[0].item.title,'Dinner');
  assert.deepEqual(withDirectoryEdits([event],conflicts),[event]);
  await calendar.flush(owner,store,assert.fail);
  await assert.rejects(meeting(store,event,event,true),/Stale/);
  assert.deepEqual(await calendar.discard(owner,store,conflicts[0].mutation.operation),[]);
});
test('same-account session replacement verifies each journal, preserves failed transfers and rejects corrupt data',async()=>{
  const source=memory(),target=memory();
  await queue(source,newPerson);
  await meeting(source,event,event,true);
  const rotate=publish=>recoverSessionOutbox({id:owner,token:'a'},{id:owner,token:'b'},
    (_,token)=>token==='a'?source:target,publish);
  await assert.rejects(contacts.list(other,source),/Unreadable/);
  await assert.rejects(rotate(async()=>{throw Error('busy');}),/busy/);
  assert.equal((await contacts.list(owner,source)).length,1);
  assert.equal((await calendar.list(owner,source)).length,1);
  await rotate(async()=>assert.deepEqual(source.data,target.data));
  assert.equal(source.data.size,0);
  const [row]=await contacts.list(owner,target);
  target.data.set('pending-calendar-v1',[row]);
  await assert.rejects(calendar.flush(owner,target,assert.fail),/Unreadable/);
  await assert.rejects(queue(memory(),{id:'',title:'Oversize',photo:'A'.repeat(200000)}),/limit/);
  await assert.rejects(queue(memory(),{...person,tag:'"new"'},person),/Stale/);
  await assert.rejects(meeting(memory(),{...event,id:'../bad.ics'},{...event,id:'../bad.ics'}),/queue/);
});
test('a bulk replay reads one projected directory and receives one authenticated acknowledgment per earlier edit',async()=>{
  const store=memory();
  for(let i=0;i<20;i++)await queue(store,{id:'',title:'Contact '+i});
  const requests=[];
  await contacts.flush(owner,store,async(path,data)=>{
    assert.equal(path,'contacts');
    requests.push(data);
    return data.receiptOnly?{owner,operation:data.operation}:{owner,items:[]};
  });
  assert.equal(requests.length,20);
  assert.equal(requests.filter(data=>data.receiptOnly).length,19);
  assert.equal(requests.at(-1).title,'Contact 19');
  assert.equal(requests.at(-1).receiptOnly,undefined);
  assert.deepEqual(await contacts.list(owner,store),[]);
});
test('a partial replay with no final snapshot retains frozen edits until the owner can refresh',async()=>{
  const store=memory();
  await queue(store,{id:'',title:'Contact 1'});
  await queue(store,{id:'',title:'Contact 2'});
  const data=[];
  for(const failure of ['network','owner','conflict']){
    await contacts.flush(owner,store,async(path,op)=>{
      if(!op){
        if(failure==='network')throw Error('offline');
        return {owner:other,items:[]};
      }
      if(op.receiptOnly){data.push(op);return {owner,operation:op.operation};}
      if(failure==='conflict')throw {status:412};
      throw Error('interrupted');
    });
    const retained=await contacts.list(owner,store);
    assert.equal(retained.length,2);
    assert.ok(retained.every(row=>row.sent));
    assert.equal(!!retained[1].conflict,failure==='conflict');
  }
  await contacts.flush(owner,store,async(path,op)=>{
    if(!op)return {owner,items:[]};
    data.push(op);return {owner,operation:op.operation};
  });
  assert.equal(data.length,4);
  assert.equal(new Set(data.map(row=>JSON.stringify(row))).size,1);
  const remaining=await contacts.list(owner,store);
  assert.equal(remaining.length,1);
  assert.equal(remaining[0].conflict,true);
});
test('compact responses never clear an edit on a missing or mismatched operation',async()=>{
  const store=memory();
  await queue(store,{id:'',title:'Contact 1'});
  await queue(store,{id:'',title:'Contact 2'});
  await contacts.flush(owner,store,async()=>({owner,operation:randomUUID()}));
  const pending=await contacts.list(owner,store);
  assert.equal(pending.length,2);
  assert.ok(pending[0].sent&&!pending[1].sent);
});
