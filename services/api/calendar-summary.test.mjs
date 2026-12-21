// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {calendarSummary} from './calendar-summary.mjs';

const event=lines=>['BEGIN:VEVENT','UID:example',...lines,'END:VEVENT'].join('\r\n')+'\r\n';
test('the calendar projection strips alarms and attendees, handles moved and cancelled instances and selects the master',()=>{
  const input=event(['RECURRENCE-ID:20260511T120000','DTSTART:20260512T120000','SUMMARY:Later'])+
    event(['SUMMARY:One\\, two','DTSTART;TZID=Europe/Rome:20260504T120000','DURATION:PT1H',
      'RRULE:FREQ=WEEKLY;COUNT=4','EXDATE:20260525T120000','RDATE:20260601T120000',
      'ATTENDEE:mailto:private@example.test','BEGIN:VALARM','SUMMARY:private','LOCATION:private','END:VALARM'])+
    event(['RECURRENCE-ID:20260518T120000','STATUS:CANCELLED']);
  const card=calendarSummary(input);
  assert.equal(card.title,'One, two');
  assert.equal(card.timeZone,'Europe/Rome');
  assert.equal(card.duration,'PT1H');
  assert.equal(card.location,'');
  assert.equal(card.repeat.rule,'FREQ=WEEKLY;COUNT=4');
  assert.deepEqual(card.repeat.added,['20260601T120000']);
  assert.deepEqual(card.repeat.excluded,['20260525T120000','20260511T120000','20260518T120000']);
  assert.equal(card.repeat.overrides[0].title,'Later');
  assert.equal(card.repeat.readOnly,true);
  assert.doesNotMatch(JSON.stringify(card),/private/);
});

test('ordinary events stay compact, cancelled events disappear and unsupported constructs signal partial results',()=>{
  assert.equal(calendarSummary(event(['STATUS:CANCELLED'])),null);
  assert.deepEqual(calendarSummary(event(['DTSTART;VALUE=DATE:20260310'])),{title:'',location:'',start:'20260310',end:''});
  const large=event(['DTSTART:20260310','EXDATE:'+Array(300).fill('20260311').join(',')]);
  const summary=calendarSummary(large);
  assert.equal(summary.repeat.excluded.length,256);
  assert.equal(summary.repeat.incomplete,true);
  assert.equal(calendarSummary(event(['RRULE:FREQ=WEEKLY','RRULE:FREQ=MONTHLY'])).repeat.incomplete,true);
});
