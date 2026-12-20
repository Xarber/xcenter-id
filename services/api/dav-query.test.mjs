import assert from 'node:assert/strict';
import {test} from 'node:test';
import {matchesFilter,parseContent,UnsupportedFilter} from './dav-query.mjs';

// Minimal element tree matching what hosted-dav's requestXML builds.
const C='urn:ietf:params:xml:ns:caldav',K='urn:ietf:params:xml:ns:carddav';
const el=(uri,local,attributes={},...children)=>({uri,local,attributes,
  children:children.filter(child=>typeof child==='object'),text:children.filter(child=>typeof child==='string').join('')});
const c=(local,attributes,...kids)=>el(C,local,attributes,...kids);
const k=(local,attributes,...kids)=>el(K,local,attributes,...kids);
const calendar=(...events)=>'BEGIN:VCALENDAR\r\nVERSION:2.0\r\n'+events.map(e=>'BEGIN:VEVENT\r\nUID:u\r\n'+e+'\r\nEND:VEVENT\r\n').join('')+'END:VCALENDAR\r\n';
const window=(start,end)=>c('filter',{},c('comp-filter',{name:'VCALENDAR'},c('comp-filter',{name:'VEVENT'},
  c('time-range',{...(start&&{start}),...(end&&{end})}))));
const december=window('20261201T000000Z','20270101T000000Z');
const inDecember=body=>matchesFilter('calendar',december,body);

test('calendar time ranges keep every event that may overlap',()=>{
  assert.ok(inDecember(calendar('DTSTART:20261221T090000Z\r\nDTEND:20261221T100000Z')));
  assert.ok(!inDecember(calendar('DTSTART:20261121T090000Z\r\nDTEND:20261121T100000Z')));
  assert.ok(inDecember(calendar('DTSTART:20261130T230000Z\r\nDURATION:PT2H')),'duration crosses into the window');
  assert.ok(!inDecember(calendar('DTSTART:20261130T220000Z\r\nDURATION:PT1H')),'ends exactly at the window start');
  assert.ok(inDecember(calendar('DTSTART;VALUE=DATE:20261201')),'all-day on the first day');
  assert.ok(!inDecember(calendar('DTSTART;VALUE=DATE:20261128\r\nDTEND;VALUE=DATE:20261129')));
  // Floating and TZID times have no fixed offset, so the edges are widened.
  assert.ok(inDecember(calendar('DTSTART;TZID=Pacific/Kiritimati:20270101T080000\r\nDTEND;TZID=Pacific/Kiritimati:20270101T090000')));
  assert.ok(inDecember(calendar('DTSTART:20261130T200000\r\nDTEND:20261130T210000')));
  assert.ok(!inDecember(calendar('DTSTART:20261110T200000')));
  // Recurring events: kept unless they start after the window.
  assert.ok(inDecember(calendar('DTSTART:20200106T083000Z\r\nDURATION:PT30M\r\nRRULE:FREQ=WEEKLY')));
  assert.ok(!inDecember(calendar('DTSTART:20270106T083000Z\r\nRRULE:FREQ=WEEKLY')));
  // An override matching is enough.
  assert.ok(inDecember(calendar('DTSTART:20261001T090000Z','RECURRENCE-ID:20261001T090000Z\r\nDTSTART:20261215T090000Z')));
  assert.ok(inDecember(calendar('SUMMARY:No start')));
  assert.ok(matchesFilter('calendar',window(undefined,'20260101T000000Z'),calendar('DTSTART:20251231T090000Z')));
  assert.throws(()=>matchesFilter('calendar',window('20261201','20270101T000000Z'),calendar('DTSTART:20261221T090000Z')),UnsupportedFilter);
});

test('calendar component and property filters',()=>{
  const uid=(text,attributes={})=>c('filter',{},c('comp-filter',{name:'VCALENDAR'},c('comp-filter',{name:'VEVENT'},
    c('prop-filter',{name:'UID'},c('text-match',attributes,text)))));
  const body=calendar('DTSTART:20261221T090000Z\r\nSUMMARY:Standup');
  assert.ok(matchesFilter('calendar',uid('u'),body));
  assert.ok(matchesFilter('calendar',uid('U'),body),'i;ascii-casemap by default');
  assert.ok(!matchesFilter('calendar',uid('U',{collation:'i;octet'}),body));
  assert.ok(!matchesFilter('calendar',uid('u',{'negate-condition':'yes'}),body));
  assert.throws(()=>matchesFilter('calendar',uid('u',{collation:'x-unknown'}),body),UnsupportedFilter);
  const todo=c('filter',{},c('comp-filter',{name:'VCALENDAR'},c('comp-filter',{name:'VTODO'})));
  assert.ok(!matchesFilter('calendar',todo,body));
  const noAlarm=c('filter',{},c('comp-filter',{name:'VCALENDAR'},c('comp-filter',{name:'VEVENT'},c('comp-filter',{name:'VALARM'},c('is-not-defined',{})))));
  assert.ok(matchesFilter('calendar',noAlarm,body));
  assert.ok(!matchesFilter('calendar',noAlarm,calendar('DTSTART:20261221T090000Z\r\nBEGIN:VALARM\r\nTRIGGER:-PT5M\r\nEND:VALARM')));
  const stamped=c('filter',{},c('comp-filter',{name:'VCALENDAR'},c('comp-filter',{name:'VEVENT'},
    c('prop-filter',{name:'DTSTART'},c('time-range',{start:'20261221T000000Z',end:'20261222T000000Z'})))));
  assert.ok(matchesFilter('calendar',stamped,body));
  assert.ok(matchesFilter('calendar',c('filter',{}),body),'empty filter keeps everything');
  assert.throws(()=>matchesFilter('calendar',c('filter',{},c('comp-filter',{name:'VCALENDAR'},c('bogus',{}))),body),UnsupportedFilter);
});

test('address book filters, including grouped and parameter matches',()=>{
  const card='BEGIN:VCARD\r\nVERSION:3.0\r\nUID:x\r\nFN:Zoë Müller\r\nitem1.EMAIL;type=INTERNET;type=pref:zoe@example.com\r\nitem1.X-ABLabel:_$!<Work>!$_\r\nTEL;TYPE=CELL:+39 333\r\nEND:VCARD\r\n';
  const prop=(name,attributes,...tests)=>k('prop-filter',{name,...attributes},...tests);
  const filter=(attributes,...props)=>k('filter',attributes,...props);
  const match=(text,attributes={})=>k('text-match',attributes,text);
  assert.ok(matchesFilter('contacts',filter({},prop('FN',{},match('zoë'))),card),'unicode casemap by default');
  assert.ok(matchesFilter('contacts',filter({},prop('EMAIL',{},match('zoe@',{'match-type':'starts-with'}))),card),'grouped property');
  assert.ok(!matchesFilter('contacts',filter({},prop('EMAIL',{},match('zoe',{'match-type':'equals'}))),card));
  assert.ok(matchesFilter('contacts',filter({},prop('TEL',{},k('param-filter',{name:'TYPE'},match('cell',{'match-type':'equals'})))),card));
  assert.ok(matchesFilter('contacts',filter({},prop('NICKNAME',{},k('is-not-defined',{}))),card));
  assert.ok(matchesFilter('contacts',filter({},prop('NICKNAME',{}),prop('FN',{})),card),'anyof by default');
  assert.ok(!matchesFilter('contacts',filter({test:'allof'},prop('NICKNAME',{}),prop('FN',{})),card));
  assert.ok(!matchesFilter('contacts',filter({},prop('FN',{test:'allof'},match('Zoë'),match('Smith'))),card));
  assert.ok(matchesFilter('contacts',filter({}),card));
});

test('content lines unfold and keep quoted colons and parameter lists',()=>{
  const [event]=parseContent('BEGIN:VEVENT\r\nORGANIZER;CN="Doe: Jane";ROLE=CHAIR,X:mailto:j@example.com\r\nDESCRIPTION:one\r\n  two\r\nEND:VEVENT\r\n').comps;
  assert.deepEqual(event.props[0],{name:'ORGANIZER',params:{CN:['Doe: Jane'],ROLE:['CHAIR','X']},value:'mailto:j@example.com'});
  assert.equal(event.props[1].value,'one two');
});
