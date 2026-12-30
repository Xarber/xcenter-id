// SPDX-License-Identifier: AGPL-3.0-only
// Offline operator action. Never return an export identity from an HTTP route.
import {hkdfSync} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {configuredProfileKey} from './account-metadata.mjs';
import {exportIdentity} from './sealed-stream.mjs';

const [client,path,...extra]=process.argv.slice(2);
if(!client||!path||extra.length||!process.env.AUTHNJS_OIDC_CONFIG)
  throw new Error('Usage: recover-service-key.mjs <client id> <new identity file> with the private identity configuration');
process.umask(0o077);
const profile=configuredProfileKey(JSON.parse(readFileSync(process.env.AUTHNJS_OIDC_CONFIG,'utf8')));
const key=Buffer.from(hkdfSync('sha256',profile,'','xcenter.appdata.v1',32));
profile.fill(0);
try{
  const identity=await exportIdentity(key,'service',client);
  writeFileSync(path,identity+'\n',{mode:0o600,flag:'wx'});
}finally{key.fill(0);}
