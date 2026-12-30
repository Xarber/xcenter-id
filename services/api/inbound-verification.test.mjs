import {test} from 'node:test';
import assert from 'node:assert/strict';
import {emailDirectory} from './email-directory.mjs';
import {generateKeyPairSync} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from './fixtures/database.mjs';
import {dkimSign} from 'mailauth/lib/dkim/sign';
import nodemailer from 'nodemailer';
import {once} from 'node:events';
import {createInboundServer} from './smtp-inbound.mjs';
import {createAccounts} from './accounts.mjs';
import {openMailSenderTrust} from './mail-sender-trust.mjs';
import {openInboundVerification} from './inbound-verification.mjs';
import {openEmailSignIn} from './email-signin.mjs';
import {randomBytes} from 'node:crypto';

for(const protectedAddresses of [false,true])test('inbound verification authenticates signed sender, code, full body and single use (sealed='+protectedAddresses+')',async()=>{
  const directoryKey=protectedAddresses?randomBytes(32):undefined;
  const directory=mkdtempSync(join(tmpdir(),'xcenter-inbound-'));
  const path=join(directory,'accounts.sqlite');
  createAccounts({profileKey:Buffer.alloc(32,71),directoryKey,database:path,origin:'https://id.example.test'});
  const db=new DatabaseSync(path);
  const addresses=emailDirectory(db,directoryKey);
  const ownerOf=address=>db.prepare('SELECT owner FROM verified_emails WHERE address=?').get(addresses.lookup(address)).owner;
  db.exec("INSERT INTO accounts VALUES('owner','Fixture',0),('other','Other',0),('third','Third',0)");
  const {publicKey,privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});
  const key=publicKey.export({type:'spki',format:'der'}).toString('base64');
  let dmarcPublished=true;
  const resolve=async(name,type)=>{
    if(type==='TXT'&&name==='fixture._domainkey.example.net')return [['v=DKIM1; k=rsa; p='+key]];
    if(dmarcPublished&&type==='TXT'&&name==='_dmarc.example.net')return [['v=DMARC1; p=reject']];
    if(type==='TXT'&&name==='example.net')return [['v=spf1 ip4:203.0.113.10 -all']];
    throw Object.assign(new Error('No record'),{code:'ENOTFOUND'});
  };
  const inbox=openInboundVerification(path,{enabled:true,resolver:resolve,directoryKey});
  const disabled=openInboundVerification(path,{directoryKey});
  const transport=nodemailer.createTransport({streamTransport:true,buffer:true});
  const peer={ip:'203.0.113.10',helo:'smtp.example.net',sender:'sender@example.net'};
  try{
    assert.equal(disabled.start('owner','sender@example.net').status,503);
    const proposal=inbox.start('owner','sender@example.net');
    assert.equal(proposal.ok,true);
    const draft=new URL(proposal.mailto);
    assert.equal(draft.pathname,'verify@mail.xcenter.it');
    const {message}=await transport.sendMail({from:'sender@example.net',to:draft.pathname,
      subject:draft.searchParams.get('subject'),text:draft.searchParams.get('body')});
    const signed=async(raw,options={})=>{
      const {signatures}=await dkimSign(raw,{signatureData:[{signingDomain:'example.net',selector:'fixture',
        privateKey:privateKey.export({type:'pkcs8',format:'pem'}),...options}]});
      return Buffer.concat([Buffer.from(signatures),raw]);
    };
    assert.equal(await inbox.receive(message,peer),false);
    assert.equal(await inbox.receive(Buffer.concat([Buffer.from('Authentication-Results: mail.xcenter.it; dmarc=pass; dkim=pass\r\n'),message]),peer),false);
    const good=await signed(message);
    addresses.write('owner','sender@example.net',value=>db.prepare('INSERT INTO verified_emails VALUES(?,?,?)').run('owner',value,Date.now()));
    db.prepare('INSERT INTO account_flags(owner,verified,admin) VALUES(?,?,?)').run('owner',1,1);
    const trust=openMailSenderTrust(path,{resolver:resolve,directoryKey});
    assert.deepEqual(await trust(message,peer),{verified:false,admin:false});
    assert.deepEqual(await trust(Buffer.concat([Buffer.from('Authentication-Results: mail.xcenter.it; dmarc=pass; dkim=pass\r\n'),message]),peer),{verified:false,admin:false});
    assert.deepEqual(await trust(good,peer),{verified:true,admin:true});
    db.prepare('DELETE FROM verified_emails').run();
    assert.equal(await inbox.receive(Buffer.from(good.toString().replace('sender@example.net','other@example.net')),peer),false);
    assert.equal(await inbox.receive(Buffer.from(good.toString().replace('Verification code:','Tampered code:')),peer),false);
    const expiration=db.prepare('SELECT expires FROM inbound_verifications WHERE owner=?').get('owner').expires;
    db.prepare('UPDATE inbound_verifications SET expires=0 WHERE owner=?').run('owner');
    assert.equal(await inbox.receive(good,peer),false);
    db.prepare('UPDATE inbound_verifications SET expires=? WHERE owner=?').run(expiration,'owner');
    assert.equal(db.prepare('SELECT count(*) AS n FROM verified_emails').get().n,0);
    assert.equal(await inbox.receive(good,peer),true);
    assert.equal(ownerOf('sender@example.net'),'owner');
    assert.equal(await inbox.receive(good,peer),false);
    assert.equal(inbox.pending('owner'),null);
    // Incoming sign-in has a distinct secret from the polling ticket and requires the selected, signed sender.
    const login=openEmailSignIn(db,{incoming:true,secret:randomBytes(32),directory:addresses});
    login.configure('owner','sender@example.net','incoming');
    const pending=await login.start('owner','sender@example.net','web','incoming');
    const loginDraft=new URL(pending.mailto);
    const {message:loginRaw}=await transport.sendMail({from:'sender@example.net',to:loginDraft.pathname,subject:loginDraft.searchParams.get('subject'),text:loginDraft.searchParams.get('body')});
    const {message:wrongSender}=await transport.sendMail({from:'other@example.net',to:loginDraft.pathname,subject:loginDraft.searchParams.get('subject'),text:loginDraft.searchParams.get('body')});
    assert.equal(await inbox.receive(loginRaw,peer),false);
    assert.equal(await inbox.receive(await signed(wrongSender),peer),false);
    assert.equal(login.finishIncoming(pending.ticket,'native').status,401);
    assert.deepEqual(login.finishIncoming(pending.ticket,'web'),{pending:true});
    const signedLogin=await signed(loginRaw);
    dmarcPublished=false;
    assert.equal(await inbox.receive(signedLogin,peer),true);
    assert.equal(await inbox.receive(signedLogin,peer),false);
    assert.equal(login.finishIncoming(loginDraft.searchParams.get('subject').split(' ').at(-1),'web').status,401);
    assert.equal(login.finishIncoming(pending.ticket,'web').owner,'owner');
    assert.equal(login.finishIncoming(pending.ticket,'web').status,401);
    dmarcPublished=true;
    // Changing the enrolled address invalidates the outstanding challenge.
    db.prepare('UPDATE email_signin_limits SET last_request=0 WHERE owner=?').run('owner');
    const another=await login.start('owner','sender@example.net','web','incoming');
    const anotherDraft=new URL(another.mailto);
    const {message:anotherRaw}=await transport.sendMail({from:'sender@example.net',to:anotherDraft.pathname,subject:anotherDraft.searchParams.get('subject'),text:anotherDraft.searchParams.get('body')});
    login.configure('owner',null,'incoming');
    assert.equal(await inbox.receive(await signed(anotherRaw),peer),false);
    assert.equal(login.finishIncoming(another.ticket,'web').status,401);
    // A fresh signed proof may transfer a verified address; requesting a code alone cannot.
    const transfer=inbox.start('other','sender@example.net');assert.equal(transfer.ok,true);
    assert.equal(ownerOf('sender@example.net'),'owner');
    const competing=inbox.start('third','sender@example.net');assert.equal(competing.ok,true);
    const transferUrl=new URL(transfer.mailto);
    const {message:transferMessage}=await transport.sendMail({from:'sender@example.net',to:transferUrl.pathname,
      subject:transferUrl.searchParams.get('subject'),text:transferUrl.searchParams.get('body')});
    assert.equal(await inbox.receive(await signed(transferMessage),peer),true);
    assert.equal(ownerOf('sender@example.net'),'other');
    assert.equal(await inbox.receive(good,peer),false);
    assert.equal(inbox.pending('third'),null);assert.equal(inbox.result('third').status,'superseded');
    assert.equal(inbox.result('third').address,'sender@example.net');
    assert.equal(login.selected('owner'),undefined);
    db.prepare('UPDATE inbound_verification_rates SET created=0 WHERE owner=?').run('other');
    const second=new URL(inbox.start('other','other@example.net').mailto);
    const {message:raw}=await transport.sendMail({from:'other@example.net',to:second.pathname,
      subject:second.searchParams.get('subject'),text:second.searchParams.get('body')});
    const server=createInboundServer({name:'fixture.test',store:{resolveRecipient:()=>null,receive:()=>false},
      verification:inbox,tls:{disabledCommands:['STARTTLS','AUTH']}});
    server.listen(0,'127.0.0.1');await once(server.server,'listening');
    try{
      const smtp=nodemailer.createTransport({host:'127.0.0.1',port:server.server.address().port,ignoreTLS:true});
      await smtp.sendMail({envelope:{from:'other@example.net',to:['verify@mail.xcenter.it']},raw:await signed(raw)});
      assert.equal(ownerOf('other@example.net'),'other');
    }finally{await new Promise(resolve=>server.close(resolve));}
  }finally{inbox.close();disabled.close();db.close();rmSync(directory,{recursive:true,force:true});}
});

test('authenticated local mail approval verifies the sender mailbox and the selected address',async()=>{
  const {createOutboundMail}=await import('./outbound-mail.mjs');
  const directory=mkdtempSync(join(tmpdir(),'xcenter-local-login-'));
  const path=join(directory,'accounts.sqlite');
  const origin='https://id.example.test';
  const accounts=createAccounts({profileKey:Buffer.alloc(32,71),database:path,origin,inboundVerification:true});
  const db=new DatabaseSync(path);
  try{
    db.exec("INSERT INTO accounts VALUES('target','Target',0),('sender','Sender',0),('other','Other',0); INSERT INTO identity_profiles VALUES('target','target','Target','User','adult'),('sender','sender','Sender','User','adult'),('other','other','Other','User','adult'); INSERT INTO verified_emails VALUES('target','sender@mail.xcenter.it',1);");
    const login=openEmailSignIn(db,{incoming:true,secret:randomBytes(32)});
    login.configure('target','sender@mail.xcenter.it','incoming');
    const pending=await login.start('target','sender@mail.xcenter.it','native','incoming');
    const draft=new URL(pending.mailto);
    const message={to:draft.pathname,subject:draft.searchParams.get('subject'),text:draft.searchParams.get('body')};
    const outbound=createOutboundMail({inboundDomains:['mail.xcenter.it'],localDelivery:{host:'127.0.0.1'}},{
      allowSender:(owner,from)=>accounts.mailboxSender(owner,from),
      receiveSignIn:(owner,from,subject,text)=>accounts.receiveLocalSignIn(owner,from,subject,text)
    });
    assert.equal((await outbound.send('other','other',{...message,from:'sender@mail.xcenter.it'})).status,403);
    assert.equal((await outbound.send('other','other',message)).status,503);
    assert.deepEqual(login.finishIncoming(pending.ticket,'native'),{pending:true});
    assert.equal((await outbound.send('sender','sender',message)).ok,true);
    assert.equal(login.finishIncoming(pending.ticket,'native').owner,'target');
    assert.equal((await outbound.send('sender','sender',message)).status,503);
  }finally{db.close();rmSync(directory,{recursive:true,force:true});}
});
