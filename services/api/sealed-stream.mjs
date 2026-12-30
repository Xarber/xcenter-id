// SPDX-License-Identifier: AGPL-3.0-only
// Interoperable age v1 streams. Each call creates a fresh file key. Only the
// operator tool may write an identity, scoped to a single purpose and client.
import {hkdfSync} from 'node:crypto';
import {Readable} from 'node:stream';

export async function exportIdentity(key,kind,client){
  if(!(key instanceof Uint8Array)||key.byteLength!==32||
    !(kind==='service'&&/^[A-Za-z0-9_-]{1,100}$/.test(client)&&typeof client==='string'||
      kind==='archive'&&client==='state'))
    throw new Error('Invalid export identity.');
  const {bech32}=await import('@scure/base');
  const bytes=new Uint8Array(hkdfSync('sha256',key,'','xcenter.age.v1/'+kind+'/'+client,32));
  try{return bech32.encodeFromBytes('AGE-SECRET-KEY-',bytes).toUpperCase();}
  finally{bytes.fill(0);}
}

export async function encryptedStream(identity,chunks){
  const {Encrypter,identityToRecipient}=await import('age-encryption');
  const writer=new Encrypter();
  writer.addRecipient(await identityToRecipient(identity));
  const source=Readable.from(chunks,{objectMode:false,highWaterMark:65536});
  try{
    // Do not let a byte high-water mark be interpreted as a count of chunks.
    return await writer.encrypt(Readable.toWeb(source,{strategy:{highWaterMark:1}}));
  }catch(error){source.destroy();throw error;}
}
