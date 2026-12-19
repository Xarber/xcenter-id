// SPDX-License-Identifier: AGPL-3.0-only
import {createECDH,createHash,hkdfSync,createCipheriv,createDecipheriv,randomBytes} from 'node:crypto';
import {SignJWT,importJWK} from 'jose';

const endpoints=new Set(['fcm.googleapis.com','updates.push.services.mozilla.com','web.push.apple.com','wns2-bl2p.notify.windows.com']);
export function itemPush(db,key){
  const pair=createECDH('prime256v1');
  const signingKey=Buffer.from(hkdfSync('sha256',key,'','xid.webpush.sign.v1',32));
  pair.setPrivateKey(signingKey);
  const pub=pair.getPublicKey();
  const signing=importJWK({kty:'EC',crv:'P-256',x:pub.subarray(1,33).toString('base64url'),y:pub.subarray(33).toString('base64url'),d:signingKey.toString('base64url')},'ES256');
  const secret=hkdfSync('sha256',key,'','xid.webpush.endpoints.v1',32);
  db.exec('CREATE TABLE IF NOT EXISTS item_push(id TEXT PRIMARY KEY,owner TEXT,session TEXT,endpoint BLOB) STRICT');
  const remove=id=>db.prepare('DELETE FROM item_push WHERE id=?').run(id);
  const sessions=owner=>db.prepare('SELECT * FROM item_push WHERE owner=? LIMIT 12').all(owner);
  return {
    publicKey:pub.toString('base64url'),
    remove:owner=>db.prepare('DELETE FROM item_push WHERE owner=?').run(owner),
    subscribe(owner,session,endpoint){
      if(typeof session!=='string'||typeof endpoint!=='string'||endpoint.length>4096)return false;
      const url=URL.parse(endpoint);
      if(!url||url.protocol!=='https:'||url.port||url.username||url.password||url.hash||
          !(endpoints.has(url.hostname)||url.hostname.endsWith('.notify.windows.com')))return false;
      const id=createHash('sha256').update(endpoint).digest('hex');
      if(sessions(owner).length>=12&&!sessions(owner).some(row=>row.id===id))return false;
      const nonce=randomBytes(12),cipher=createCipheriv('aes-256-gcm',secret,nonce);
      cipher.setAAD(Buffer.from(JSON.stringify([id,owner,session])));
      const payload=Buffer.concat([cipher.update(endpoint),cipher.final()]);
      db.prepare('INSERT OR REPLACE INTO item_push VALUES(?,?,?,?)').run(id,owner,session,Buffer.concat([nonce,cipher.getAuthTag(),payload]));
      return true;
    },
    async send(owner,valid){
      const results=await Promise.allSettled(sessions(owner).map(async row=>{
        if(!valid(row.session)){remove(row.id);return false;}
        const buf=Buffer.from(row.endpoint),cipher=createDecipheriv('aes-256-gcm',secret,buf.subarray(0,12));
        cipher.setAAD(Buffer.from(JSON.stringify([row.id,owner,row.session])));
        cipher.setAuthTag(buf.subarray(12,28));
        const url=new URL(Buffer.concat([cipher.update(buf.subarray(28)),cipher.final()]).toString());
        const token=await new SignJWT({sub:process.env.AUTHNJS_ACCOUNT_ORIGIN}).setProtectedHeader({typ:'JWT',alg:'ES256'}).setAudience(url.origin).setExpirationTime('10m').sign(await signing);
        const result=await fetch(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),headers:{
          TTL:'3600',Authorization:'vapid t='+token+', k='+pub.toString('base64url')}});
        await result.body?.cancel();
        if([404,410].includes(result.status))remove(row.id);
        return result.ok;
      }));
      return results.some(r=>r.status==='fulfilled'&&r.value);
    }
  };
}
