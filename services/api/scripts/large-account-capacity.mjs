// SPDX-License-Identifier: AGPL-3.0-only
// Only imported by the isolated loopback capacity harness.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';

export const largeRoutes={
  treeRoot:'/account/files',treeLeaf:'/account/files',treeAlbum:'/account/files',
  mailPage:'/mailbox',mailSearch:'/mailbox?q=receipt',mailSort:'/mailbox?sort=subject'
};

// Freshly seeded synthetic accounts only. While mail searches run, another
// connection changes flags and an unrelated mailbox receives messages.
export function burstFixture({users,mail,maildb,dimensions}){
  const targets=users.slice(0,dimensions.large.owners).map(u=>mail.imapList(u.owner,'INBOX')[0].id);
  const set=maildb.prepare("UPDATE mail_items SET flags=? WHERE id=?");
  return ()=>{
    let edits=0;
    const change=()=>{
      const flags=Math.floor(edits/targets.length)%2?[]:['\\Seen'];
      assert.equal(set.run(JSON.stringify(flags),targets[edits%targets.length]).changes,1);
      assert.ok(mail.notice(users.at(-2).owner,Buffer.from('Subject: Burst '+edits+'\r\n\r\nExample')));
      edits++;
    };
    change();
    const timer=setInterval(change,30);
    return ()=>{clearInterval(timer);return edits;};
  };
}

export async function fillLargeAccounts({database,users,mail,dimensions,small,upload,cold}){
  const large=dimensions.large={owners:small?2:4,folders:small?2:20,perFolder:small?5:400,
    leaf:small?2:8,album:small?8:256,letters:small?10:432,attachments:small?4:48,
    attachmentBytes:small?1536:49152};
  const attachment=Buffer.alloc(large.attachmentBytes,65).toString('base64').match(/.{1,76}/g).join('\r\n');
  const {DatabaseSync}=await import('../fixtures/database.mjs');
  const db=new DatabaseSync(database);
  const append=db.prepare('INSERT INTO user_files VALUES(?,?,?,?,zeroblob(32))');
  const attach=db.prepare('INSERT INTO user_file_folders VALUES(?,?)');
  try{
    for(const [n,u] of users.slice(0,large.owners).entries()){
      const create=(name,folder)=>upload(n,'/folders',{name:u.username+'-'+name,folder});
      const archive=await create('archive');
      u.leaf=await create('work');
      u.album=await create('album');
      for(const field of ['leaf','album'])for(let i=0;i<large[field];i++){
        await upload(n,'',{name:u.username+'-'+field+'-'+i+'.txt',content:'ZmlsZQ==',folder:u[field]});
      }
      const folders=[];
      for(let j=0;j<large.folders;j++)folders.push(await create('old-'+j,archive));
      // Scale only the rows needed for recursive byte counts. These index-only
      // objects are never opened. Every requested file goes through real HTTP.
      db.exec('BEGIN');
      for(const folder of folders)for(let i=0;i<large.perFolder;i++){
        const id=randomUUID();
        append.run(id,u.owner,i,128);
        attach.run(id,folder);
      }
      db.exec('COMMIT');
      for(let i=0;i<large.letters+large.attachments;i++){
        const header='From: A <sender@example.invalid>\r\nTo: '+u.username+'@example.invalid\r\nSubject: '+u.username+' receipt '+i+'\r\n';
        const text='Receipt '+i+' for '+u.username;
        const mime=i<large.letters?'Content-Type: text/plain\r\n\r\n'+text:
          'MIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary="fixture"\r\n\r\n--fixture\r\nContent-Type: text/plain\r\n\r\n'+text+
          '\r\n--fixture\r\nContent-Type: application/octet-stream\r\nContent-Disposition: attachment; filename="example.bin"'+
          '\r\nContent-Transfer-Encoding: base64\r\n\r\n'+attachment+'\r\n--fixture--\r\n';
        assert.ok(mail.notice(u.owner,Buffer.from(header+mime),{verified:true}));
      }
    }
    // Include a first listing with no derived metadata after an upgrade.
    if(cold)db.exec('DELETE FROM user_file_index');
  }finally{db.close();}
}

export function checkLargeResponse(type,user,data,dimensions){
  const d=dimensions.large;
  if(type.startsWith('tree')){
    const field=type==='treeLeaf'?'leaf':type==='treeAlbum'?'album':null;
    const count=field?d[field]:dimensions.files;
    const total=d.folders*d.perFolder;
    assert.equal(data.total,total+d.leaf+d.album+dimensions.files);
    assert.equal(data.categories.files,total*128+4*(d.leaf+d.album)+dimensions.files*dimensions.fileBytes);
    assert.equal(data.files.length,count);
    assert.equal(new Set(data.files.map(f=>f.id)).size,count);
    assert.ok(data.files.every(f=>f.name.startsWith(user.username+'-'+(field??'file')+'-')&&f.sha256?.length===64));
    if(field)assert.equal(data.breadcrumbs.at(-1).id,user[field]);
    else{
      assert.equal(data.folders.length,3);
      assert.equal(data.folders.find(f=>f.name===user.username+'-archive').size,total*128);
    }
    return;
  }
  const total=d.letters+d.attachments+(type==='mailSearch'?0:dimensions.messages);
  assert.equal(data.total,total);
  assert.equal(data.messages.length,Math.min(50,total));
  assert.equal(data.nextOffset,total>50?50:null);
  assert.ok(data.messages.every(m=>m.subject.startsWith(user.username+' ')&&m.badges.verified&&!Object.hasOwn(m,'text')));
  if(type==='mailSearch')assert.ok(data.messages.every(m=>m.subject.includes(' receipt ')));
  if(type==='mailPage')assert.ok(data.messages.some(m=>m.hasAttachments));
  if(type==='mailSort')assert.ok(data.messages.every((m,i,items)=>!i||items[i-1].subject.localeCompare(m.subject)<=0));
}
