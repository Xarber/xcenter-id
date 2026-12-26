// SPDX-License-Identifier: AGPL-3.0-only
// One bounded shadow copy per owner. The active vault remains the only source
// for reads until a transaction rechecks the full manifest and promotes it.
export function stagedRotation({db,query,now,issuer,transaction,activate,signer,vault,usage,namespaceAllowed,validAuthority,
  publicKey,validEnvelope,bytes,matchesSignature,requestId,envelopeSize}){
  db.exec(`
    CREATE TABLE IF NOT EXISTS protected_stages(
      owner TEXT PRIMARY KEY REFERENCES protected_vaults(owner) ON DELETE CASCADE,
      nonce TEXT NOT NULL, session TEXT NOT NULL, signer TEXT NOT NULL, expires INTEGER NOT NULL,
      replacement TEXT NOT NULL, total INTEGER NOT NULL, processed INTEGER NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS protected_stages_expiry ON protected_stages(expires);
    CREATE TABLE IF NOT EXISTS protected_stage_objects(
      owner TEXT NOT NULL REFERENCES protected_stages(owner) ON DELETE CASCADE,
      ordinal INTEGER NOT NULL, namespace TEXT NOT NULL, id TEXT NOT NULL,
      revision INTEGER NOT NULL, envelope TEXT,
      PRIMARY KEY(owner,ordinal), UNIQUE(owner,namespace,id)
    ) STRICT;
  `);
  const pageSize=8;
  const count=query('SELECT count(*) AS total FROM protected_objects WHERE owner=?');
  const page=query(`SELECT o.namespace,o.id,o.revision,o.envelope FROM protected_stage_objects s
    JOIN protected_objects o USING(owner,namespace,id,revision)
    WHERE s.owner=? AND s.ordinal>=? AND s.ordinal<? ORDER BY s.ordinal`);
  const write=query('UPDATE protected_stage_objects SET envelope=? WHERE owner=? AND ordinal=?');
  const allowed=owner=>query('SELECT DISTINCT namespace FROM protected_objects WHERE owner=?')
    .all(owner).every(row=>namespaceAllowed(owner,row.namespace));
  return (owner,session,action,input)=>transaction(()=>{
    const {device,id,signature,nonce,offset,objects}=input;
    const key=typeof device==='string'&&signer(owner,device);
    if(!key||!session||vault(owner)?.vault!==id)return null;
    const verify=(...fields)=>matchesSignature(key,signature,['xcenter-protected-v1',action,issuer,id,device,...fields]);
    query('DELETE FROM protected_stages WHERE expires<=?').run(now());
    if(action==='rotation-begin'){
      const {id:next,recovery,device:target,authority}=input.replacement??{};
      if(next===id||bytes(next,32)?.length!==32||!publicKey(target)||signer(owner,target)||
        !validEnvelope(recovery,48)||bytes(recovery.data,48)?.length!==48||
        !validAuthority(authority)||!verify(next,target,recovery.iv,recovery.data,authority.signer,authority.wrapped.iv,authority.wrapped.data))return null;
      const total=count.get(owner).total;
      if(total>65536||usage.get(owner).bytes>256*1024*1024||!allowed(owner))return null;
      const nonce=requestId(),expires=now()+1800000;
      query('DELETE FROM protected_stages WHERE owner=?').run(owner);
      query('INSERT INTO protected_stages VALUES(?,?,?,?,?,?,?,0)').run(owner,nonce,session,device,expires,
        JSON.stringify({id:next,recovery,device:target,authority}),total);
      query(`INSERT INTO protected_stage_objects
        SELECT owner,row_number() OVER(ORDER BY namespace,id)-1,namespace,id,revision,NULL
        FROM protected_objects WHERE owner=?`).run(owner);
      return {nonce,total,expires};
    }
    if(bytes(nonce,32)?.length!==32)return null;
    const stage=query('SELECT * FROM protected_stages WHERE owner=? AND nonce=? AND session=? AND signer=?')
      .get(owner,nonce,session,device);
    if(!stage||offset!==stage.processed)return null;
    const next=JSON.parse(stage.replacement);
    if(action==='rotation-commit'){
      if(offset!==stage.total||!verify(nonce,next.id,offset)||count.get(owner).total!==offset||!allowed(owner))return null;
      const matched=query(`SELECT count(*) AS total FROM protected_stage_objects s
        JOIN protected_objects o USING(owner,namespace,id,revision)
        WHERE s.owner=? AND s.envelope IS NOT NULL`).get(owner).total;
      if(matched!==offset)return null;
      query(`UPDATE protected_objects AS o SET envelope=s.envelope FROM protected_stage_objects AS s
        WHERE o.owner=? AND o.owner=s.owner AND o.namespace=s.namespace AND o.id=s.id AND o.revision=s.revision`).run(owner);
      activate(owner,next.id,next.recovery,next.device,next.authority);
      return {id:next.id};
    }
    const rows=page.all(owner,offset,offset+pageSize);
    if(!rows.length||rows.length!==Math.min(pageSize,stage.total-offset)||rows.some(o=>!namespaceAllowed(owner,o.namespace)))return null;
    if(action==='rotation-read')return verify(nonce,next.id,offset)?
      {objects:rows.map(row=>({...row,envelope:JSON.parse(row.envelope)}))}:null;
    if(action!=='rotation-write'||!Array.isArray(objects)||objects.length!==rows.length)return null;
    const entries=[];
    for(const [index,row] of rows.entries()){
      const candidate=objects[index],previous=JSON.parse(row.envelope);
      if(!candidate||candidate.namespace!==row.namespace||candidate.id!==row.id||candidate.revision!==row.revision||
        !validEnvelope(candidate.envelope,envelopeSize)||candidate.envelope.data.length!==previous.data.length||
        candidate.envelope.data===previous.data)return null;
      entries.push([row.namespace,row.id,row.revision,candidate.envelope.iv,candidate.envelope.data]);
    }
    if(!verify(nonce,next.id,offset,entries))return null;
    for(const [index,row] of objects.entries())write.run(JSON.stringify(row.envelope),owner,offset+index);
    const processed=offset+rows.length;
    query('UPDATE protected_stages SET processed=? WHERE owner=?').run(processed,owner);
    return {processed};
  });
}
