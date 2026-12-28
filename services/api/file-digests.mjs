import {createCipheriv,createDecipheriv,createHash,randomBytes} from 'node:crypto';
import {setImmediate} from 'node:timers/promises';

export function openFileDigests(db,key,parent,mayPersist=()=>true) {
  if(!['user_files','file_transfers'].includes(parent))throw Error('Unknown file digest owner.');
  const source=parent==='user_files'?'envelope':'metadata';
  db.exec(`CREATE TABLE IF NOT EXISTS file_content_digests(
    id TEXT PRIMARY KEY REFERENCES ${parent}(id) ON DELETE CASCADE,
    envelope BLOB NOT NULL
  ) STRICT`);
  const read=db.prepare('SELECT envelope FROM file_content_digests WHERE id=?');
  const save=db.prepare(`INSERT OR IGNORE INTO file_content_digests
    SELECT id,? FROM ${parent} WHERE id=? AND ${source}=?`);
  const remove=db.prepare('DELETE FROM file_content_digests WHERE id=?');
  const pending=new Map();

  async function calculate(row,chunks,isCurrent) {
    const hash=createHash('sha256');
    let batch=0;
    for(const bytes of chunks()){
      hash.update(bytes);
      batch+=bytes.length;
      if(batch>=8*1024*1024){
        batch=0;
        await setImmediate();
        if(!isCurrent())return null;
      }
    }
    if(!isCurrent())return null;
    const digest=hash.digest();
    return mayPersist()?store(row,digest,isCurrent):digest.toString('hex');
  }

  function store(row,digest,isCurrent) {
    const nonce=randomBytes(12);
    const cipher=createCipheriv('aes-256-gcm',key,nonce);
    cipher.setAAD(context(row));
    const ciphertext=Buffer.concat([cipher.update(digest),cipher.final()]);
    // A replacement may commit in another process after the last in-memory
    // check. Publish the digest only if the encrypted source is still current.
    const written=save.run(Buffer.concat([nonce,cipher.getAuthTag(),ciphertext]),row.id,row[source]);
    if(!written.changes&&!isCurrent())return null;
    return digest.toString('hex');
  }

  function context(row){
    return Buffer.from(JSON.stringify(['xcenter.file.sha256.v1',parent,row.owner,row.client??null,row.id,row.size]));
  }

  // Read only a digest already bound to this owner and file. Background
  // checks must never stream an entire payload on a cache miss.
  function peek(row){
    const cached=read.get(row.id);
    if(!cached)return null;
    const envelope=Buffer.from(cached.envelope);
    const decipher=createDecipheriv('aes-256-gcm',key,envelope.subarray(0,12));
    decipher.setAAD(context(row));
    decipher.setAuthTag(envelope.subarray(12,28));
    return Buffer.concat([decipher.update(envelope.subarray(28)),decipher.final()]).toString('hex');
  }

  return {
    remove:id=>remove.run(id),peek,
    // Called only for inline bytes read and authenticated inside the
    // caller's short write transaction, after its disk budget check. Never
    // suspend with that lock held. Streaming reads check again after yields.
    inline(row,bytes){
      if(!db.isTransaction||bytes.length!==row.size||bytes.length>1024*1024)
        throw Error('Expected a bounded inline file transaction.');
      return peek(row)??store(row,createHash('sha256').update(bytes).digest(),()=>false);
    },
    async get(row,chunks,isCurrent){
      const cached=peek(row);
      if(cached)return cached;
      const pendingKey=row.id+':'+createHash('sha256').update(row.envelope??row.metadata??Buffer.alloc(0)).digest('hex');
      if(pending.has(pendingKey))return pending.get(pendingKey);
      const result=calculate(row,chunks,isCurrent);
      pending.set(pendingKey,result);
      try{return await result;}
      finally{pending.delete(pendingKey);}
    },
  };
}
