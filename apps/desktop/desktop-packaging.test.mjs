import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync,existsSync} from 'node:fs';
import {dirname,resolve,relative} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=dirname(fileURLToPath(import.meta.url));

const config=JSON.parse(
  readFileSync(
    resolve(root,'package.json'),
    'utf8'
  )
);

test(
  'all local runtime module imports are included in desktop packaging',
  ()=>{
    const included=new Set(config.build.files);

    assert.ok(included.has(config.main));
    assert.ok(included.has('finder-timing.mjs'));

    for(const entry of included){
      if(typeof entry!=='string')continue;
      if(!/\.(?:mjs|cjs|js)$/.test(entry))continue;

      const absolute=resolve(root,entry);

      assert.ok(
        existsSync(absolute),
        'Missing runtime source: '+entry
      );

      const source=readFileSync(
        absolute,
        'utf8'
      );

      const imports=source.matchAll(
        /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+|\brequire\s*\(\s*)['"](\.[^'"]+)['"]/g
      );

      for(const match of imports){
        const dependency=relative(
          root,
          resolve(dirname(absolute),match[1])
        ).replace(/\\/g,'/');

        assert.ok(
          included.has(dependency),
          entry+' imports unpackaged module '+dependency
        );

        assert.ok(
          existsSync(resolve(root,dependency)),
          'Missing module source: '+dependency
        );
      }
    }

    assert.equal(
      config.build.afterPack,
      './verify-packaged.cjs'
    );

    assert.ok(
      existsSync(resolve(root,config.build.afterPack))
    );
  }
);
