// SPDX-License-Identifier: AGPL-3.0-only

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  selectLocalBundle,
  evaluateHostedBundle
} from './web-bundle-selection.mjs';

const runtime={
  desktopProtocol:1,
  apiProtocol:1
};

function candidate(
  source,
  version,
  digest='a',
  compatibility=runtime,
  sequence=1
){
  return {
    source,
    digest:digest.repeat(64),
    manifest:{
      version,
      sequence,
      compatibility
    }
  };
}

function evaluate(hosted,local,highWater=null){
  return evaluateHostedBundle({
    hosted,
    local,
    runtime,
    highWater
  });
}

test('newest compatible local bundle wins',()=>{
  const packaged=candidate('packaged','1.9.12');
  const cached=candidate('cached','1.9.13','b');

  const result=selectLocalBundle(
    [packaged,cached],
    runtime
  );

  assert.equal(result.selected,cached);
  assert.equal(result.conflict,false);
});

test('newer incompatible cached bundle is ignored',()=>{
  const packaged=candidate('packaged','1.9.12');

  const cached=candidate(
    'cached',
    '2.0.0',
    'b',
    {desktopProtocol:2,apiProtocol:1}
  );

  assert.equal(
    selectLocalBundle([packaged,cached],runtime).selected,
    packaged
  );
});

test('identical releases retain active bundle',()=>{
  const packaged=candidate('packaged','1.9.12');
  const active=candidate('active','1.9.12');

  const result=selectLocalBundle(
    [packaged,active],
    runtime
  );

  assert.equal(result.selected,active);
  assert.equal(result.conflict,false);
});

test('conflicting same-version cache retains packaged baseline',()=>{
  const packaged=candidate('packaged','1.9.12');
  const cached=candidate('cached','1.9.12','b');

  const result=selectLocalBundle(
    [cached,packaged],
    runtime
  );

  assert.equal(result.selected,packaged);
  assert.equal(result.conflict,true);
});

test('conflicting caches without baseline are not selected',()=>{
  const first=candidate('cached','1.9.12');
  const second=candidate('cached','1.9.12','b');

  const result=selectLocalBundle(
    [first,second],
    runtime
  );

  assert.equal(result.selected,null);
  assert.equal(result.conflict,true);
});

test('offline startup retains verified local bundle',()=>{
  const local=candidate('packaged','1.9.12');

  assert.deepEqual(evaluate(null,local),{
    action:'keep-local',
    reason:'unavailable'
  });
});

test('newer packaged bundle takes precedence over hosted',()=>{
  assert.deepEqual(
    evaluate(
      candidate('hosted','1.9.12'),
      candidate('packaged','1.9.13','b')
    ),
    {
      action:'keep-local',
      reason:'local-newer'
    }
  );
});

test('newer compatible hosted bundle is staged not activated',()=>{
  assert.deepEqual(
    evaluate(
      candidate('hosted','1.9.13','b'),
      candidate('packaged','1.9.12')
    ),
    {
      action:'download',
      reason:'hosted-newer'
    }
  );
});

test('identical hosted bundle needs no download',()=>{
  assert.deepEqual(
    evaluate(
      candidate('hosted','1.9.12'),
      candidate('packaged','1.9.12')
    ),
    {
      action:'keep-local',
      reason:'current'
    }
  );
});

test('different same-version hosted manifest is not activated',()=>{
  assert.deepEqual(
    evaluate(
      candidate('hosted','1.9.12','b'),
      candidate('active','1.9.12')
    ),
    {
      action:'keep-local',
      reason:'version-conflict'
    }
  );
});

test('incompatible hosted update is refused',()=>{
  assert.deepEqual(
    evaluate(
      candidate(
        'hosted','9.0.0','b',
        {desktopProtocol:1,apiProtocol:2}
      ),
      candidate('active','1.9.12')
    ),
    {
      action:'keep-local',
      reason:'incompatible'
    }
  );
});

test('high-water version prevents remote downgrade after recovery',()=>{
  assert.deepEqual(
    evaluate(
      candidate('hosted','1.9.13','b'),
      candidate('packaged','1.9.12'),
      {
        version:'1.9.14',
        sequence:1,
        digest:'c'.repeat(64)
      }
    ),
    {
      action:'keep-local',
      reason:'downgrade'
    }
  );
});

test('previous verified release can be downloaded again',()=>{
  assert.deepEqual(
    evaluate(
      candidate('hosted','1.9.14','c'),
      candidate('packaged','1.9.12'),
      {
        version:'1.9.14',
        sequence:1,
        digest:'c'.repeat(64)
      }
    ),
    {
      action:'download',
      reason:'hosted-newer'
    }
  );
});

test('high-water digest prevents same-version substitution',()=>{
  assert.deepEqual(
    evaluate(
      candidate('hosted','1.9.14','d'),
      null,
      {
        version:'1.9.14',
        sequence:1,
        digest:'c'.repeat(64)
      }
    ),
    {
      action:'keep-local',
      reason:'version-conflict'
    }
  );
});

test('reject invalid candidate provenance and digest',()=>{
  assert.throws(
    ()=>selectLocalBundle([
      candidate('hosted','1.9.12')
    ],runtime),
    /Invalid verified bundle candidate/
  );

  assert.throws(
    ()=>selectLocalBundle([{
      ...candidate('cached','1.9.12'),
      digest:'invalid'
    }],runtime),
    /Invalid verified bundle candidate/
  );
});

test('higher sequence wins within the same marketing version',()=>{
  const packaged=candidate(
    'packaged','1.9.13','a',runtime,1
  );

  const cached=candidate(
    'cached','1.9.13','b',runtime,2
  );

  const result=selectLocalBundle(
    [packaged,cached],runtime
  );

  assert.equal(result.selected,cached);
  assert.equal(result.conflict,false);

  assert.deepEqual(
    evaluate(
      candidate(
        'hosted','1.9.13','b',runtime,2
      ),
      packaged
    ),
    {
      action:'download',
      reason:'hosted-newer'
    }
  );
});

test('older same-version hosted revision cannot replace local',()=>{
  assert.deepEqual(
    evaluate(
      candidate(
        'hosted','1.9.13','a',runtime,1
      ),
      candidate(
        'active','1.9.13','b',runtime,2
      )
    ),
    {
      action:'keep-local',
      reason:'local-newer'
    }
  );
});

test('equal version and sequence with different hashes conflict',()=>{
  const local=candidate(
    'active','1.9.13','a',runtime,7
  );

  assert.equal(
    evaluate(
      candidate(
        'hosted','1.9.13','b',runtime,7
      ),
      local
    ).reason,
    'version-conflict'
  );

  const result=selectLocalBundle([
    local,
    candidate(
      'cached','1.9.13','b',runtime,7
    )
  ],runtime);

  assert.equal(result.conflict,true);
  assert.equal(result.selected,local);
});

test('high-water sequence prevents same-version rollback attacks',()=>{
  const highWater={
    version:'1.9.13',
    sequence:5,
    digest:'c'.repeat(64)
  };

  const local=candidate(
    'active','1.9.13','a',runtime,1
  );

  assert.equal(
    evaluate(
      candidate(
        'hosted','1.9.13','b',runtime,4
      ),
      local,highWater
    ).reason,
    'downgrade'
  );

  assert.equal(
    evaluate(
      candidate(
        'hosted','1.9.13','d',runtime,5
      ),
      local,highWater
    ).reason,
    'version-conflict'
  );

  assert.equal(
    evaluate(
      candidate(
        'hosted','1.9.13','c',runtime,5
      ),
      local,highWater
    ).action,
    'download'
  );
});

test('new marketing version may start at sequence one',()=>{
  const previous=candidate(
    'active','1.9.13','a',runtime,100
  );

  const next=candidate(
    'hosted','1.9.14','b',runtime,1
  );

  assert.equal(
    evaluate(
      next,previous,
      {
        version:'1.9.13',
        sequence:100,
        digest:previous.digest
      }
    ).action,
    'download'
  );

  assert.equal(
    evaluate(
      candidate(
        'hosted','1.9.13','c',runtime,101
      ),
      candidate(
        'active','1.9.14','b',runtime,1
      )
    ).reason,
    'local-newer'
  );
});
