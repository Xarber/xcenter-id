// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {calendarDate,localDay} from './calendar-month.ts';
import {discardReminder,flushReminders,previewReminders,queueReminder,readReminders,reminderChange,watchReminders} from './pending-reminders.ts';
import {recoverSessionOutbox} from './session-outbox.ts';
import {canCacheDashboardRead,directoryCache,sanitizeDashboardRead} from './offline-dashboard-data.ts';

const owner=randomUUID(),other=randomUUID();
const original={title:'Buy fruit',notes:'Apples',due:'20261228',completed:false,id:'one.ics',tag:'"v1"'};
const draft={id:'',title:'See a film',completed:false};
function storage(data=new Map()){
  return {data,id:randomUUID,
    get:async k=>structuredClone(data.get(k)),
    put:async(k,v)=>data.set(k,structuredClone(v)),
    remove:async k=>data.delete(k)};
}

test('date-only, UTC and named time zones remain distinct, including daylight saving',()=>{
  assert.equal(localDay(calendarDate('20261025')),'20261025');
  assert.equal(calendarDate('20261225T234500Z').toISOString(),'2026-12-25T23:45:00.000Z');
  assert.equal(calendarDate('20260101T003000','Europe/Rome').toISOString(),'2025-12-31T23:30:00.000Z');
  assert.equal(calendarDate('20260701T003000','Europe/Rome').toISOString(),'2026-06-30T22:30:00.000Z');
  for(const [stamp,zone] of [['20260229'],['20260329T023000','Europe/Rome'],['20261227T013000','not/a/zone'],['oops'],['']])
    assert.equal(calendarDate(stamp,zone),undefined);
});

test('local edits compose exact field patches, preserve existing tags and can be reopened before sync',async()=>{
  const store=storage();
  const rows=await queueReminder(owner,store,{...original,completed:true},original);
  assert.deepEqual(reminderChange({...original,due:'',notes:''},original),{due:'',notes:''});
  const [copy]=previewReminders([original],rows);
  assert.equal(copy.completed,true);
  const updated=await queueReminder(owner,store,{...copy,title:'Market',notes:''},copy);
  const [edit]=previewReminders([original],updated);
  assert.equal(edit.title,'Market');
  assert.equal(updated.length,1);
  assert.deepEqual(updated[0].mutation,{owner,action:'update',id:original.id,tag:original.tag,
    operation:edit.local,completed:true,title:'Market',notes:''});
  await assert.rejects(queueReminder(owner,store,copy,copy),/Stale/);
  const deleted=await queueReminder(owner,store,edit,edit,true);
  assert.deepEqual(deleted[0].mutation,{owner,operation:deleted[0].mutation.operation,id:'one.ics',tag:'"v1"',action:'delete'});
  assert.deepEqual(previewReminders([original],deleted),[]);
  assert.deepEqual(await readReminders(owner,storage(store.data)),deleted);
});

test('deleting a new, unsent reminder does not create a server mutation',async()=>{
  const store=storage();
  const [copy]=previewReminders([],await queueReminder(owner,store,draft));
  const [changed]=previewReminders([],await queueReminder(owner,store,{...copy,due:'20261023'},copy));
  assert.notEqual(changed.id,copy.id);
  assert.deepEqual(await queueReminder(owner,store,changed,changed,true),[]);
  assert.deepEqual(await readReminders(owner,store),[]);
});

test('a lost reply and restart replay the exact operation, once per batch in one app',async()=>{
  const store=storage(),requests=[];
  await queueReminder(owner,store,draft);
  await flushReminders(owner,store,async(path,data)=>{
    requests.push(data);
    assert.equal(path,'reminders');
    throw Error('Timed out after commit');
  });
  const reopened=storage(store.data);
  const [waiting]=previewReminders([],await readReminders(owner,reopened));
  assert.equal(waiting.waiting,true);
  await assert.rejects(queueReminder(owner,reopened,waiting,waiting,true),/Stale/);
  await queueReminder(owner,reopened,{...original,completed:true},original);
  let refresh=0;
  const unsubscribe=watchReminders(owner,()=>refresh++);
  try{
    const send=async(path,data)=>{
      assert.equal(refresh,0);
      requests.push(data);
      return {owner,items:[]};
    };
    await Promise.all([flushReminders(owner,reopened,send),flushReminders(owner,reopened,send)]);
    assert.equal(requests.length,3);
    assert.deepEqual(requests[1],requests[0]);
    assert.equal(requests[2].id,original.id);
    assert.equal(refresh,1);
    assert.deepEqual(await readReminders(owner,reopened),[]);
  }finally{unsubscribe();}
});

test('unreadable responses, auth changes and interrupted replay never delete pending reminders',async()=>{
  const store=storage();
  await queueReminder(owner,store,draft);
  for(const status of [403,401,503,0]){
    await flushReminders(owner,store,async()=>{
      if(status)throw {status};
      return {ok:false};
    });
    const [row]=await readReminders(owner,store);
    assert.equal(row.sent,true);
    assert.ok(!row.conflict);
    assert.equal((await discardReminder(owner,store,row.mutation.operation)).length,1);
  }
  await assert.rejects(readReminders(other,store),/Unreadable/);
  const ro={...original,readOnly:true};
  await assert.rejects(queueReminder(owner,store,ro,ro),/Stale/);
});

test('conflicts leave the remote version intact and retain a copy for explicit review',async()=>{
  for(const status of [412,422]){
    const store=storage();
    await queueReminder(owner,store,{...original,completed:true},original);
    await flushReminders(owner,store,async()=>{throw {status};});
    const rows=await readReminders(owner,store);
    assert.ok(rows[0].conflict);
    assert.deepEqual(previewReminders([original],rows),[original]);
    await flushReminders(owner,store,async()=>assert.fail('never retry a conflict'));
    assert.equal((await discardReminder(owner,store,randomUUID())).length,1);
    assert.deepEqual(await discardReminder(owner,store,rows[0].mutation.operation),[]);
  }
});

test('session replacement transfers drafts only to the same authenticated owner, after readback',async()=>{
  const initial=storage(),replacement=storage();
  const rows=await queueReminder(owner,initial,draft);
  const recover=(id,publish)=>recoverSessionOutbox({id:owner,token:'a'},{id,token:'b'},(_,token)=>token==='a'?initial:replacement,publish);
  await assert.rejects(recover(other,()=>assert.fail()),/does not match/);
  await assert.rejects(recover(owner,async()=>{throw Error('interrupted');}),/interrupted/);
  assert.deepEqual(await readReminders(owner,initial),rows);
  await recover(owner,async()=>assert.deepEqual(replacement.data,initial.data));
  assert.deepEqual(await readReminders(owner,replacement),rows);
  assert.deepEqual(await readReminders(owner,initial),[]);
  await assert.rejects(queueReminder(owner,{...storage(),put:async()=>{}},draft),/Could not save/);
  await assert.rejects(queueReminder(owner,storage(),{...draft,title:'a'.repeat(1024*1024)}),/Unable to queue/);
});

test('late Calendar reads cannot overwrite a newer reminder response',async()=>{
  assert.ok(canCacheDashboardRead('reminders'));
  assert.ok(!canCacheDashboardRead('reminders/other'));
  assert.deepEqual(sanitizeDashboardRead('reminders',{owner,items:[original],extra:'omit'}),{items:[original]});
  assert.equal(sanitizeDashboardRead('reminders',{invalid:true}),null);
  const queue=directoryCache(),stale=queue('reminders','GET'),events=queue('calendar','GET');
  const snapshots=[];
  await queue('reminders','POST')(async()=>snapshots.push('new'));
  await stale(async()=>snapshots.push('old'));
  await events(async()=>snapshots.push('events'));
  await queue('reminders','GET')(async()=>snapshots.push('fresh'));
  assert.deepEqual(snapshots,['new','events','fresh']);
});
