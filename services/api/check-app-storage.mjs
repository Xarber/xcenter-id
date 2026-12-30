// SPDX-License-Identifier: AGPL-3.0-only
// Run against the staged app-data.sqlite copy after the candidate has opened it.
import {DatabaseSync} from './secure-database.mjs';
import {checkAppContainerUsage} from './app-container-usage.mjs';
import {checkReaderPages} from './app-record-pages.mjs';

if(process.argv.length!==3)throw Error('Provide a staged app-data.sqlite file.');
const db=new DatabaseSync(process.argv[2],{readOnly:true});
try{
  db.exec('PRAGMA temp_store=MEMORY; BEGIN');
  checkAppContainerUsage(db);
  checkReaderPages(db);
  db.exec('COMMIT');
  console.log('Verified record quotas, file quotas, tracked history and ordered sharing against source rows.');
}finally{db.close();}
