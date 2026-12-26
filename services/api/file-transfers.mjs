import {createCipheriv,createDecipheriv,randomBytes} from 'node:crypto';

export const uploadChunkSize=512*1024;
export const uploadIdleMs=60*60*1000;

export function openFileTransfers(db,key) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS file_transfers(
      id TEXT PRIMARY KEY,owner TEXT NOT NULL,folder TEXT,updated INTEGER NOT NULL,
      size INTEGER NOT NULL,received INTEGER NOT NULL DEFAULT 0,metadata BLOB NOT NULL,
      committed INTEGER NOT NULL DEFAULT 0
    ) STRICT;
    CREATE INDEX IF NOT EXISTS file_transfers_owner ON file_transfers(owner,committed);
    CREATE INDEX IF NOT EXISTS file_transfers_idle ON file_transfers(updated) WHERE committed=0;
    CREATE TABLE IF NOT EXISTS file_transfer_chunks(
      id TEXT NOT NULL REFERENCES file_transfers(id) ON DELETE CASCADE,
      position INTEGER NOT NULL,content BLOB NOT NULL,PRIMARY KEY(id,position)
    ) STRICT;
  `);
  if(!db.prepare("PRAGMA table_info(file_transfers)").all().some(column=>column.name==='client')){
    db.exec('ALTER TABLE file_transfers ADD COLUMN client TEXT');
  }
  if(!db.prepare("PRAGMA table_info(file_transfers)").all().some(column=>column.name==='binding_id')){
    db.exec('ALTER TABLE file_transfers ADD COLUMN binding_id TEXT');
  }
  const begin=db.prepare('INSERT INTO file_transfers(id,owner,folder,updated,size,metadata,client) VALUES(?,?,?,?,?,?,?)');
  const byId=db.prepare('SELECT * FROM file_transfers WHERE owner=? AND id=?');
  const pending=db.prepare('SELECT total(max(1,size)) AS bytes FROM file_transfers WHERE owner=? AND committed=0 AND updated>=?');
  const purge=db.prepare('DELETE FROM file_transfers WHERE committed=0 AND updated<?');
  const save=db.prepare('INSERT INTO file_transfer_chunks VALUES(?,?,?)');
  const load=db.prepare('SELECT content FROM file_transfer_chunks WHERE id=? AND position=?');
  const advance=db.prepare('UPDATE file_transfers SET received=?,updated=? WHERE id=?');
  const complete=db.prepare('UPDATE file_transfers SET committed=1 WHERE id=?');
  const cancel=db.prepare('DELETE FROM file_transfers WHERE owner=? AND id=? AND committed=0');
  const remove=db.prepare('DELETE FROM file_transfers WHERE owner=? AND id=?');
  const removeOwner=db.prepare('DELETE FROM file_transfers WHERE owner=?');
  function binding(row,position) {
    return Buffer.from(JSON.stringify(['authnjs.file.chunk.v1',row.owner,row.binding_id??row.id,row.size,position]));
  }
  function encrypt(row,position,bytes) {
    const nonce=randomBytes(12);
    const cipher=createCipheriv('aes-256-gcm',key,nonce);
    cipher.setAAD(binding(row,position));
    const body=Buffer.concat([cipher.update(bytes),cipher.final()]);
    return Buffer.concat([nonce,cipher.getAuthTag(),body]);
  }
  function decrypt(row,position) {
    const payload=load.get(row.id,position);
    if(!payload)throw new Error('File content unavailable.');
    const bytes=Buffer.from(payload.content);
    const cipher=createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12));
    cipher.setAAD(binding(row,position));
    cipher.setAuthTag(bytes.subarray(12,28));
    return Buffer.concat([cipher.update(bytes.subarray(28)),cipher.final()]);
  }
  return {
    begin,byId,complete,cancel,remove,removeOwner,
    bind:db.prepare('UPDATE file_transfers SET binding_id=? WHERE id=?'),
    replace(row,target,metadata){
      if(row.binding_id!==target)throw new Error('Replacement binding mismatch.');
      remove.run(row.owner,target);
      db.prepare(`INSERT INTO file_transfers(id,owner,folder,updated,size,received,metadata,committed,client,binding_id)
        VALUES(?,?,?,?,?,?,?,1,?,NULL)`).run(target,row.owner,row.folder,row.updated,row.size,row.received,metadata,row.client);
      db.prepare('INSERT INTO file_transfer_chunks SELECT ?,position,content FROM file_transfer_chunks WHERE id=?').run(target,row.id);
      remove.run(row.owner,row.id);
    },
    isExpired:row=>!row.committed&&row.updated<Date.now()-uploadIdleMs,
    purge:()=>purge.run(Date.now()-uploadIdleMs),
    reserved:owner=>pending.get(owner,Date.now()-uploadIdleMs).bytes,
    decrypt,
    append(row,position,bytes){
      save.run(row.id,position,encrypt(row,position,bytes));
      advance.run(position+bytes.length,Date.now(),row.id);
    },
    *read(row){
      for(let position=0;position<row.size;position+=uploadChunkSize){
        const current=byId.get(row.owner,row.id);
        if(!current||!Buffer.from(current.metadata).equals(Buffer.from(row.metadata)))throw new Error('File changed while reading.');
        yield decrypt(row,position);
      }
    },
    // Bytes [offset, offset+length) of a committed file, decrypting only the
    // chunks that hold them (for metadata stored deep inside large files).
    readRange(row,offset,length){
      if(!Number.isSafeInteger(offset)||!Number.isSafeInteger(length)||offset<0||length<0||offset+length>row.size)return null;
      const parts=[];
      const first=Math.floor(offset/uploadChunkSize)*uploadChunkSize;
      for(let position=first;position<offset+length;position+=uploadChunkSize){
        const current=byId.get(row.owner,row.id);
        if(!current||!Buffer.from(current.metadata).equals(Buffer.from(row.metadata)))throw new Error('File changed while reading.');
        parts.push(decrypt(row,position));
      }
      const joined=Buffer.concat(parts);
      return joined.subarray(offset-first,offset-first+length);
    },
  };
}

export function appendTransferChunk(transfers,row,input,hasDiskRoom) {
  const position=input?.position, content=input?.content;
  const bytes=Buffer.from(typeof content==='string'?content:'','base64');
  if(row.committed||!Number.isSafeInteger(position)||position<0||position>=row.size||
    position%uploadChunkSize!==0||bytes.length!==Math.min(row.size-position,uploadChunkSize)||bytes.toString('base64')!==content){
    return [422,{error:'Invalid upload chunk.'}];
  }
  if(position<row.received&&transfers.decrypt(row,position).equals(bytes))return [200,{received:position+bytes.length}];
  if(position!==row.received)return [409,{error:'Upload chunk is out of order.'}];
  if(!hasDiskRoom())return [503,{error:'File storage is temporarily unavailable.'}];
  transfers.append(row,position,bytes);
  return [200,{received:position+bytes.length}];
}
