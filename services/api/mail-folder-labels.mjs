// SPDX-License-Identifier: AGPL-3.0-only
import {createHmac,hkdfSync} from 'node:crypto';
import {accountMetadata} from './account-metadata.mjs';

const standard=new Set(['INBOX','Sent','Trash','Archive','Drafts','Junk']);
// ':' is outside the public IMAP and dashboard mailbox name grammar.
const prefix='xid:folder:1:';
export function mailFolderLabels(db,storageKey,enableWrites){
  const metadata=accountMetadata(storageKey);
  const blindKey=hkdfSync('sha256',storageKey,'','xid.mail.folder.index.v1',32);
  db.exec(`CREATE TABLE IF NOT EXISTS mail_folder_labels(
    owner TEXT NOT NULL,token TEXT NOT NULL,envelope TEXT NOT NULL,PRIMARY KEY(owner,token)
  ) STRICT`);
  const lookup=db.prepare('SELECT envelope FROM mail_folder_labels WHERE owner=? AND token=?');
  const label=db.prepare('INSERT OR IGNORE INTO mail_folder_labels VALUES(?,?,?)');
  const remove=db.prepare('DELETE FROM mail_folder_labels WHERE owner=? AND token=?');
  const list=db.prepare('SELECT name FROM mail_folders WHERE owner=?');
  const folder=db.prepare('SELECT 1 FROM mail_folders WHERE owner=? AND name=?');
  const token=(owner,name)=>prefix+createHmac('sha256',blindKey).update(JSON.stringify([owner,name])).digest('base64url');

  function display(owner,value){
    if(!value.startsWith(prefix))return value;
    const row=lookup.get(owner,value);
    if(row){
      const name=metadata.readLabel('mail-folder',owner,value,row.envelope);
      if(typeof name==='string'&&token(owner,name)===value)return name;
    }
    throw Error('Mail folder label could not be verified.');
  }
  function stored(owner,name){
    if(standard.has(name))return name;
    if(typeof name!=='string'||name.startsWith(prefix))throw Error('Invalid mail folder name.');
    const id=token(owner,name);
    return folder.get(owner,id)?id:name;
  }
  // Deploy the dual reader to *all* processes before opting in to new writes.
  function create(owner,name,prior){
    if((!enableWrites&&!prior?.startsWith(prefix))||standard.has(name))return name;
    const id=token(owner,name);
    label.run(owner,id,metadata.label('mail-folder',owner,id,name));
    if(display(owner,id)!==name)throw Error('Unable to verify mail folder.');
    return id;
  }
  return {
    entries:owner=>list.all(owner).map(({name})=>({value:name,name:display(owner,name)})),
    drop:(owner,id)=>remove.run(owner,id),stored,display,create,
    exists:(owner,name)=>!!folder.get(owner,stored(owner,name))
  };
}
