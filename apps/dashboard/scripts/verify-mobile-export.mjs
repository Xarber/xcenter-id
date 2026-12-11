import assert from 'node:assert/strict';

import {
  readFile,
  writeFile,
  lstat,
  readdir
} from 'node:fs/promises';

import {createHash} from 'node:crypto';
import {join,resolve} from 'node:path';

const [exportRoot,receiptPath,destination]=
  process.argv.slice(2);

assert.ok(destination);

const root=resolve(exportRoot);

const receipt=JSON.parse(
  await readFile(receiptPath,'utf8')
);

assert.equal(receipt.runtimeVerified,true);

assert.equal(
  receipt.revision,process.env.GITHUB_SHA
);

assert.equal(
  String(receipt.workflowRun),
  process.env.GITHUB_RUN_ID
);

assert.equal(
  String(receipt.workflowAttempt),
  process.env.GITHUB_RUN_ATTEMPT
);

const metadata=JSON.parse(
  await readFile(
    join(root,'metadata.json'),'utf8'
  )
);

const selected=metadata.fileMetadata?.[
  receipt.platform
];

assert.ok(selected);

assert.equal(typeof selected.bundle,'string');
assert.ok(Array.isArray(selected.assets));

let total=0;

const files=[];

async function walk(directory,prefix=''){
  const names=await readdir(
    directory,{withFileTypes:true}
  );

  for(const entry of names){
    const name=prefix+entry.name;

    assert.ok(!entry.isSymbolicLink());

    assert.match(
      entry.name,/^[A-Za-z0-9._@-]+$/
    );

    const path=join(directory,entry.name);

    if(entry.isDirectory()){
      await walk(path,name+'/');
      continue;
    }

    assert.ok(entry.isFile());

    const info=await lstat(path);

    assert.ok(info.size<=128*1024*1024);

    total+=info.size;

    assert.ok(total<=512*1024*1024);

    assert.ok(files.length<4096);

    const data=await readFile(path);

    assert.equal(data.length,info.size);

    files.push({
      path:name,
      size:data.length,
      sha256:createHash('sha256')
        .update(data)
        .digest('hex')
    });
  }
}

await walk(root);

files.sort((a,b)=>
  a.path<b.path?-1:a.path>b.path?1:0
);

const paths=new Set(
  files.map(file=>file.path)
);

assert.ok(paths.has(selected.bundle));

for(const asset of selected.assets){
  assert.ok(paths.has(asset.path));
}

await writeFile(
  destination,
  JSON.stringify({
    ...receipt,
    exportFiles:files,
    exportBytes:total,
    publicationAuthorized:false
  },null,2)+'\n',
  {flag:'wx'}
);

console.log({
  platform:receipt.platform,
  runtimeVersion:receipt.runtimeVersion,
  files:files.length,
  bytes:total,
  revision:receipt.revision
});
