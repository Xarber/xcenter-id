// SPDX-License-Identifier: AGPL-3.0-only
// A document becomes visible only after a trusted device signs its encrypted
// index. Identifiers, block counts and ciphertext lengths are routing metadata.
const header=/^doc_([0-9a-f]{32})_(0|[1-9][0-9]{0,5})$/;
const piece=/^blk_([0-9a-f]{32})_([1-9][0-9]{0,5})_(0|[1-9][0-9]{0,5})$/;
const valid=(pattern,id)=>typeof id==='string'&&id.length<=64&&pattern.exec(id);
const account='private';
const series=match=>match[1]+'_'+match[2];
const prefix='xcenter-protected-v1';
const pageSize=8;

export function protectedDocuments({db,query,now,issuer,transaction,vault,signer,matchesSignature,validEnvelope,remaining,envelopeSize}){
  db.exec(`
    CREATE TABLE IF NOT EXISTS protected_parts(owner TEXT NOT NULL,document TEXT NOT NULL,
      part INTEGER NOT NULL,session TEXT NOT NULL,device TEXT NOT NULL,envelope TEXT NOT NULL,
      expires INTEGER NOT NULL,PRIMARY KEY(owner,document,part),
      FOREIGN KEY(owner,device) REFERENCES protected_devices(owner,signer) ON DELETE CASCADE) STRICT;
    CREATE INDEX IF NOT EXISTS protected_parts_expiry ON protected_parts(expires);
    CREATE TABLE IF NOT EXISTS protected_retired(owner TEXT NOT NULL REFERENCES protected_vaults(owner) ON DELETE CASCADE,
      document TEXT NOT NULL, PRIMARY KEY(owner,document)) STRICT;
  `);
  const prune=query('DELETE FROM protected_parts WHERE expires<=?');
  prune.run(now());
  const row=query("SELECT revision,envelope FROM protected_objects WHERE owner=? AND namespace='private' AND id=?");
  const present=query("SELECT 1 FROM protected_objects WHERE owner=? AND namespace='private' AND id=?");
  const retired=query('SELECT 1 FROM protected_retired WHERE owner=? AND document=?');
  const reserved=query('SELECT coalesce(sum(length(envelope)+512),0) AS bytes FROM protected_parts WHERE owner=? AND expires>?');
  const parsed=r=>({revision:r.revision,envelope:JSON.parse(r.envelope)});
  function run(owner,session,action,input){
    if(!session||!input||typeof input!=='object'||Array.isArray(input)||typeof input.device!=='string')return null;
    const {device,signature,id,envelope}=input;
    const key=signer(owner,device),current=vault(owner)?.vault;
    if(!key||!current)return null;
    const signed=(purpose,...fields)=>matchesSignature(key,signature,[prefix,purpose,issuer,current,account,...fields]);
    if(action==='list-documents'){
      const after=input.after??'';
      if((after!==''&&!valid(header,after))||!signed('document list',after||'first'))return null;
      const rows=query(`SELECT id,revision,envelope FROM protected_objects
        WHERE owner=? AND namespace='private' AND id GLOB 'doc_*' AND id>? ORDER BY id LIMIT ?`)
        .all(owner,after,pageSize+1);
      const documents=rows.slice(0,pageSize).map(item=>({id:item.id,...parsed(item)}));
      return {documents,more:rows.length>pageSize};
    }
    const head=valid(header,id),part=valid(piece,id);
    if(!head&&(!part||Number(part[3])>=Number(part[2])))return null;
    const document=head?id:'doc_'+series(part);
    if(action==='read-object'){
      if(!signed('document read',id))return null;
      const saved=row.get(owner,id);
      return saved?parsed(saved):null;
    }
    if(action==='remove-document'){
      if(!head)return null;
      const saved=row.get(owner,id);
      if(!saved)return null;
      const previous=parsed(saved);
      if(!signed('document remove',id,String(previous.revision),previous.envelope.iv,previous.envelope.data))return null;
      // Refuse replay of a previously valid upload after deletion.
      query('INSERT INTO protected_retired VALUES(?,?)').run(owner,id);
      query("DELETE FROM protected_objects WHERE owner=? AND namespace='private' AND (id=? OR id GLOB ?)")
        .run(owner,id,'blk_'+series(head)+'_*');
      return {ok:true};
    }
    if(action!=='object'||input.namespace!==account||input.revision!==1||
      !validEnvelope(envelope,head?1024:envelopeSize)||!signed('object write',id,'1',envelope.iv,envelope.data)||
      present.get(owner,document)||retired.get(owner,document))return null;
    prune.run(now());
    const sealed=JSON.stringify(envelope);
    if(sealed.length+512>remaining(owner))return null;
    if(part){
      const size=Buffer.byteLength(envelope.data,'base64url');
      if(size<=16||(Number(part[3])+1<Number(part[2])&&size!==envelopeSize))return null;
      const result=query(`INSERT OR IGNORE INTO protected_parts VALUES(?,?,?,?,?,?,?)`)
        .run(owner,document,Number(part[3]),session,device,sealed,now()+240_000);
      return result.changes===1?{revision:1}:null;
    }
    const expected=Number(head[2]);
    const staged=query('SELECT count(*) AS n FROM protected_parts WHERE owner=? AND document=? AND session=? AND device=?');
    if(staged.get(owner,id,session,device).n!==expected)return null;
    if(expected){
      query(`INSERT INTO protected_objects(owner,namespace,id,revision,envelope)
        SELECT owner,'private',?||part,1,envelope FROM protected_parts
        WHERE owner=? AND document=? AND session=? AND device=?`).run('blk_'+series(head)+'_',owner,id,session,device);
      query('DELETE FROM protected_parts WHERE owner=? AND document=?').run(owner,id);
    }
    query("INSERT INTO protected_objects VALUES(?,'private',?,1,?)").run(owner,id,sealed);
    return {revision:1};
  }
  return {
    access:(owner,session,action,input)=>transaction(()=>run(owner,session,action,input)),
    reserved:owner=>reserved.get(owner,now()).bytes,
    clear:(owner,session)=>query('DELETE FROM protected_parts WHERE owner=? AND session=?').run(owner,session),
  };
}
