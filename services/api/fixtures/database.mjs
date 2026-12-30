// SPDX-License-Identifier: AGPL-3.0-only
// Isolated tests and synthetic capacity tools use the real encrypted adapter.
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {randomBytes} from 'node:crypto';
const dir=mkdtempSync(join(tmpdir(),'xid-fixture-key-'));
process.env.XID_STORAGE_KEY_FILE=join(dir,'key');
writeFileSync(process.env.XID_STORAGE_KEY_FILE,randomBytes(32),{mode:0o600,flag:'wx'});
process.once('exit',()=>rmSync(dir,{recursive:true,force:true}));
export {DatabaseSync,backup} from '../secure-database.mjs';
