// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {downloadObserver} from './download-observer.ts';

test('previews follow the originating folder and lose actions when it closes',()=>{
  const home=downloadObserver(),other=downloadObserver();
  const updates=[];
  const unsubscribe=home.subscribe(()=>updates.push(home.snapshot()));
  const progress={received:8};
  other.publish({received:1});
  home.publish(progress);
  home.publish(progress);
  home.publish('saved');
  home.publish(undefined);
  assert.equal(home.snapshot(),undefined);
  assert.deepEqual(other.snapshot(),{received:1});
  unsubscribe();
  home.publish('new');
  assert.deepEqual(updates,[progress,'saved',undefined]);
});
