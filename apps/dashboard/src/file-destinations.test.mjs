import {test} from 'node:test';
import assert from 'node:assert/strict';
import {eligibleDestinations,sharedFileKinds} from './file-destinations.ts';

const folders=[
  {id:'docs',name:'Documents',parent:null,kind:'regular'},
  {id:'sheets',name:'Sheets',parent:null,kind:'spreadsheets'},
  {id:'notes',name:'Notes',parent:null,kind:'notes'},
  {id:'zips',name:'Archives',parent:null,kind:'zip'},
  {id:'models',name:'Models',parent:null,kind:'models'},
  {id:'vector',name:'Drawings',parent:null,kind:'vector'},
  {id:'code',name:'Code',parent:null,kind:'code'},
  {id:'apps',name:'Apps',parent:null,kind:'apps'},
  {id:'generic',name:'Library',parent:null,kind:'library'},
  {id:'secret',name:'Secret',parent:null,kind:'spreadsheets',secure:true},
];
const shared=(name,mime='')=>{
  const [primary,...alternatives]=sharedFileKinds(name,mime);
  return eligibleDestinations(folders,[{libraryKind:primary??null,alternativeKinds:alternatives}],true).map(folder=>folder.id).sort();
};

test('Files shared from other apps can go into every library the server accepts',()=>{
  assert.deepEqual(shared('budget.xlsx'),['docs','generic','sheets','zips']);
  assert.deepEqual(shared('people.csv'),['docs','generic','notes','sheets']);
  assert.deepEqual(shared('logo.svg'),['code','docs','generic','vector']);
  assert.deepEqual(shared('part.stl'),['docs','generic','models']);
  assert.deepEqual(shared('app.apk'),['apps','docs','generic','zips']);
  assert.deepEqual(shared('setup.exe'),['apps','docs','generic']);
  assert.deepEqual(shared('deck.slides.md'),['docs','generic']);
  assert.deepEqual(shared('notes.md'),['docs','generic','notes']);
  assert.deepEqual(shared('unknown.bin'),['docs']);
  assert.deepEqual(sharedFileKinds('photo.jpg','image/jpeg'),['photos']);
  assert.deepEqual(sharedFileKinds('photo.jpg','application/octet-stream'),[]);
});

test('Generic libraries keep their single-kind rule and secure folders stay hidden',()=>{
  const items=[{libraryKind:'spreadsheets',alternativeKinds:['zip']},{libraryKind:'zip'}];
  const ids=eligibleDestinations(folders,items,true).map(folder=>folder.id).sort();
  assert.deepEqual(ids,['docs','zips']);
  assert.ok(!eligibleDestinations(folders,[{libraryKind:'spreadsheets'}],true).some(folder=>folder.id==='secret'));
  assert.ok(eligibleDestinations(folders,[{libraryKind:'spreadsheets'}],false).some(folder=>folder.id==='secret'));
});

test('shared legacy Office, Keynote and glTF files reach their viewers',()=>{
  assert.deepEqual(sharedFileKinds('sheet.XLS'),['spreadsheets']);
  for(const name of ['file.ppt','file.PPS'])assert.deepEqual(sharedFileKinds(name),['presentations']);
  assert.deepEqual(sharedFileKinds('slides.key'),['presentations','zip']);
  assert.deepEqual(sharedFileKinds('scene.gltf'),['models']);
});
