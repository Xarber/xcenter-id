// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {localDay} from './calendar-month.ts';
import {canSchedule,eventDates,lastDay,parseDate,stamp,toggleAllDay} from './directory-event.ts';

const timed=(from,to)=>({start:stamp(from),end:stamp(to)});
const event={title:'Synthetic',id:'time',...timed(new Date(2028,1,29,14,30),new Date(2028,1,29,16))};

test('dates stay local, and an exclusive boundary never introduces an extra day',()=>{
  const leap={id:'leap',start:'20280229'};
  assert.ok(canSchedule(leap));
  assert.equal(localDay(lastDay(leap)),'20280229');
  assert.equal(parseDate(leap.start).getHours(),12);
  assert.deepEqual(eventDates(leap,'end',parseDate('20280229')),{end:'20280301'});
  assert.deepEqual(toggleAllDay(leap),timed(new Date(2028,1,29,9),new Date(2028,1,29,10)));
  assert.deepEqual(toggleAllDay(event),{start:'20280229',end:'20280301'});
  assert.deepEqual(toggleAllDay(toggleAllDay(event),event),{start:event.start,end:event.end});
  const midnight=timed(new Date(2028,1,29,18),new Date(2028,2,1,0));
  assert.deepEqual(toggleAllDay(midnight),{start:'20280229',end:'20280301'});
  assert.deepEqual(toggleAllDay(toggleAllDay(midnight),midnight),midnight);
});

test('moving an all-day or timed event retains its span across local clock changes',()=>{
  for(const [start,end] of [['20260328','20260331'],['20260307','20260310'],['20261024','20261027'],['20261031','20261103']]){
    assert.deepEqual(eventDates({start,end},'start',parseDate('20261231')),{start:'20261231',end:'20270103'});
    const next=eventDates(event,'start',parseDate(start));
    assert.equal(+parseDate(next.end)-+parseDate(next.start),90*60000);
  }
  assert.deepEqual(eventDates(event,'end',parseDate(event.start)),{end:event.start});
  assert.equal(canSchedule({...event,end:event.start}),true,'an invalid end must still be correctable');
});

test('simple calendar schedules can be changed without rewriting advanced client rules',()=>{
  assert.equal(canSchedule(event),true);
  const weekly={rule:'FREQ=WEEKLY',added:[],excluded:[],overrides:[],incomplete:false};
  for(const rule of ['DAILY','WEEKLY','MONTHLY','YEARLY']){
    assert.ok(canSchedule({...event,repeat:{...weekly,rule:'FREQ='+rule}}));
  }
  for(const extra of [{readOnly:true},{incomplete:true},{rule:'FREQ=DAILY;COUNT=2'},{rule:'FREQ=HOURLY'},
    {excluded:['20280229']},{added:['20280229']},{overrides:[{}]}]){
    assert.equal(canSchedule({...event,repeat:{...weekly,...extra}}),false);
  }
  for(const extra of [{duration:'P1D'},{timeZone:'Europe/Rome'},{start:''},{end:'20260202'},{start:'20261215T010001'}]){
    assert.equal(canSchedule({...event,...extra}),false);
  }
});
