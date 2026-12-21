// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {calendarMonth,localDay} from './calendar-month.ts';

const event=(rule,extra={})=>({id:'f',title:'Synthetic',start:'20261004',repeat:{rule,overrides:[],added:[],excluded:[]},...extra});
const keys=(item,year=2026,month=9)=>[...calendarMonth([item],year,month).days.keys()].sort();
test('a calendar projects local days, ordinal weekdays, count and month boundaries from one cached series',()=>{
  assert.deepEqual(keys(event('FREQ=WEEKLY;INTERVAL=2;BYDAY=SU')),['20261004','20261018']);
  assert.deepEqual(keys(event('FREQ=MONTHLY;BYDAY=-1FR',{start:'20240126'})),['20261030']);
  assert.deepEqual(keys(event('FREQ=DAILY;COUNT=3')),['20261004','20261005','20261006']);
  assert.deepEqual(keys(event('FREQ=DAILY;UNTIL=20261005')),['20261004','20261005']);
  assert.deepEqual(keys(event('FREQ=MONTHLY;BYMONTHDAY=31;COUNT=3',{start:'20260131'}),2026,1),[]);
  assert.deepEqual(keys(event('FREQ=YEARLY',{start:'20240229'}),2028,1),['20280229']);
  assert.deepEqual(keys({title:'Trip',id:'trip',start:'20260929',end:'20261003'}),['20261001','20261002']);
  assert.deepEqual(keys({id:'x',start:'20261022T233000',end:'20261023T000000'}),['20261022']);
  assert.deepEqual(keys({id:'x',start:'20261022T233000',end:'20261023T000001'}),['20261022','20261023']);
});

test('exclusions take precedence, additions do not duplicate, exceptions move to their new day without mutating the source',()=>{
  const series=event('FREQ=WEEKLY;COUNT=3');
  series.repeat.excluded=['20261004','20261011'];
  series.repeat.added=['20261018','20261024','20261004'];
  series.repeat.overrides=[{title:'Postponed',start:'20261012'}];
  const before=structuredClone(series);
  const {days}=calendarMonth([series],2026,9);
  assert.deepEqual([...days.keys()].sort(),['20261012','20261018','20261024']);
  assert.equal(days.get('20261018').length,1);
  assert.equal(days.get('20261012')[0].title,'Postponed');
  assert.deepEqual(series,before);
});

test('zoned recurrence keeps its local hour across daylight saving and UTC timestamps use the viewer day',()=>{
  const series=event('FREQ=WEEKLY;COUNT=2',{start:'20260322T093000',timeZone:'Europe/Rome'});
  const dates=[...calendarMonth([series],2026,2).days.values()].flat().map(i=>i.start);
  assert.deepEqual(dates,['20260322T083000Z','20260329T073000Z']);
  const day=localDay(new Date('2026-03-22T23:59:59Z'));
  assert.deepEqual(keys({id:'x',start:'20260322T235959Z'},2026,2),[day]);
});

test('rejects hostile expansion rules, invalid dates and unavailable zones without blocking other events',()=>{
  for(const rule of ['FREQ=SECONDLY','FREQ=DAILY;INTERVAL=0','FREQ=YEARLY;BYSECOND=0,30','FREQ=DAILY;COUNT=-1','FREQ=MONTHLY;BYMONTHDAY=0','FREQ=DAILY;UNTIL=20261342']){
    const {days,partial}=calendarMonth([event(rule),{id:'safe',start:'20261016'}],2026,9);
    assert.ok(partial.has('f'),rule);
    assert.equal(days.get('20261016')[0].id,'safe');
  }
  assert.ok(calendarMonth([event('FREQ=WEEKLY',{start:'20261004T090000',timeZone:'No/Zone'})],2026,9).partial.has('f'));
  assert.deepEqual(keys({id:'x',start:'20260230'},2026,1),[]);
});
