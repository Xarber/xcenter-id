// SPDX-License-Identifier: AGPL-3.0-only
// A retry after losing the HTTP reply must not create another resource or
// overwrite a more recent DAV change. Store no personal fields in the log.
import {createHmac,hkdfSync} from 'node:crypto';

export function directoryReceipts(db,key){
  const secret=hkdfSync('sha256',key,'','xcenter.dav.replay.v1',32);
  db.exec('CREATE TABLE IF NOT EXISTS hosted_dav_receipts ('+
    'owner TEXT NOT NULL, op BLOB NOT NULL, body BLOB NOT NULL, created INTEGER NOT NULL, PRIMARY KEY(owner,op)) STRICT;'+
    'CREATE INDEX IF NOT EXISTS dav_receipt_time ON hosted_dav_receipts(owner,created);');
  const select=db.prepare('SELECT body FROM hosted_dav_receipts WHERE owner=? AND op=?');
  const insert=db.prepare('INSERT INTO hosted_dav_receipts VALUES (?,?,?,?)');
  const expire=db.prepare('DELETE FROM hosted_dav_receipts WHERE owner=? AND created<?');
  const count=db.prepare('SELECT count(*) n FROM hosted_dav_receipts WHERE owner=?');
  const purge=db.prepare('DELETE FROM hosted_dav_receipts WHERE owner=?');
  const hash=value=>createHmac('sha256',secret).update(JSON.stringify(value)).digest();
  return {purge,forRequest(owner,kind,input){
    if(input.owner!==owner||!Object.hasOwn(input,'operation')||typeof input.operation!=='string'||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(input.operation))return;
    const id=hash([owner,kind,input.operation]),signature=hash([owner,kind,input]);
    return {
      status(){
        const entry=select.get(owner,id);
        return entry?(signature.equals(entry.body)?204:412):0;
      },
      record(){
        const now=Date.now();
        expire.run(owner,now-90*86400000);
        // Keep retry protection throughout the offline session lifetime.
        // Never evict a valid receipt just to admit one more mutation.
        if(count.get(owner).n>=8192)return false;
        insert.run(owner,id,signature,now);
        return true;
      }
    };
  }};
}
