// SPDX-License-Identifier: AGPL-3.0-only
// The service wrapper verifies inventory again and publishes atomically.
import {backup,DatabaseSync} from './secure-database.mjs';
import {databaseNames} from './encrypt-state.mjs';
import {mkdirSync,realpathSync} from 'node:fs';
import {dirname,join,resolve,sep} from 'node:path';

const [input,target,...extra]=process.argv.slice(2);
if(!input||!target||extra.length)throw Error('Usage: backup.mjs <state-directory> <new-output-directory>');
process.umask(0o077);
const source=realpathSync(input),parent=realpathSync(dirname(resolve(target)));
if(parent===source||parent.startsWith(source+sep))throw Error('Use an independent output directory.');
const files=databaseNames(source);
mkdirSync(target,{mode:0o700});
for(const file of files){
  const db=new DatabaseSync(join(source,file),{readOnly:true});
  try{await backup(db,join(target,file));}
  finally{db.close();}
}
if(databaseNames(source).join()!==files.join()||databaseNames(target).join()!==files.join())
  throw Error('Snapshot inventory changed.');
