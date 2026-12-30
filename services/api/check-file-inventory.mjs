// SPDX-License-Identifier: AGPL-3.0-only
// Run only on an isolated restore after opening it with the candidate API.
import {DatabaseSync} from './secure-database.mjs';
import {checkFileInventory} from './user-file-inventory.mjs';
if(process.argv.length!==3)throw Error('Provide the staged user-files database.');
const db=new DatabaseSync(process.argv[2],{readOnly:true});
try{
  db.exec('BEGIN');
  checkFileInventory(db);
  db.exec('COMMIT');
  console.log('Verified loose file membership, folder sizes and charged storage against original rows.');
}finally{db.close();}
