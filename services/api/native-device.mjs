import {
  isNativeCallbackScheme,
  legacyCallbackScheme
} from './native-callback.mjs';
import {approvalTarget} from './account-approval.mjs';
import {html} from './oidc.mjs';
import {createHash,randomBytes} from 'node:crypto';

const secretPattern=/^[A-Za-z0-9_-]{43}$/;
export const deviceCodePattern=/^[A-Z0-9]{6}$/;
export const deviceCookie='__Host-authnjs-device';
const secret=()=>randomBytes(32).toString('base64url');
const hash=value=>createHash('sha256').update(value).digest('hex');
const ticketLifetime=60_000;
const browserLifetime=5*60_000;

export function openNativeDeviceHandoff(db,metadata,now=Date.now){
  db.exec(`CREATE TABLE IF NOT EXISTS native_device_handoffs(
    hash TEXT PRIMARY KEY,session TEXT NOT NULL REFERENCES account_sessions(hash) ON DELETE CASCADE,
    code TEXT NOT NULL,expires INTEGER NOT NULL
  ) STRICT; CREATE TABLE IF NOT EXISTS native_device_browsers(
    hash TEXT PRIMARY KEY,session TEXT NOT NULL REFERENCES account_sessions(hash) ON DELETE CASCADE,
    expires INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS handoffs_by_session ON native_device_handoffs(session);
  CREATE INDEX IF NOT EXISTS handoffs_by_expiry ON native_device_handoffs(expires);
  CREATE INDEX IF NOT EXISTS browsers_by_session ON native_device_browsers(session);
  CREATE INDEX IF NOT EXISTS browsers_by_expiry ON native_device_browsers(expires);`);
  if(!db.prepare('PRAGMA table_info(native_device_browsers)').all().some(field=>field.name==='target')){
    db.exec('ALTER TABLE native_device_browsers ADD COLUMN target TEXT');
  }
  db.exec(`CREATE TABLE IF NOT EXISTS native_device_handoff_callbacks(
    hash TEXT PRIMARY KEY
      REFERENCES native_device_handoffs(hash) ON DELETE CASCADE,
    scheme TEXT NOT NULL
      CHECK(scheme IN ('authnjs-dashboard','xcenter-id'))
  ) STRICT;

  CREATE TABLE IF NOT EXISTS native_device_browser_callbacks(
    hash TEXT PRIMARY KEY
      REFERENCES native_device_browsers(hash) ON DELETE CASCADE,
    scheme TEXT NOT NULL
      CHECK(scheme IN ('authnjs-dashboard','xcenter-id'))
  ) STRICT;`);

  const putTicketCallback=db.prepare(
    'INSERT INTO native_device_handoff_callbacks VALUES(?,?)'
  );

  const getTicketCallback=db.prepare(
    'SELECT scheme FROM native_device_handoff_callbacks WHERE hash=?'
  );

  const putBrowserCallback=db.prepare(
    'INSERT INTO native_device_browser_callbacks VALUES(?,?)'
  );

  const putTicket=db.prepare('INSERT INTO native_device_handoffs VALUES(?,?,?,?)');
  const takeTicket=db.prepare('DELETE FROM native_device_handoffs WHERE hash=? AND expires>? RETURNING session,code');
  const putBrowser=db.prepare('INSERT INTO native_device_browsers VALUES(?,?,?,?)');
  const findBrowser=db.prepare(`SELECT b.session,b.target,
    COALESCE(c.scheme,'authnjs-dashboard') AS callbackScheme
    FROM native_device_browsers b
    LEFT JOIN native_device_browser_callbacks c ON c.hash=b.hash
    WHERE b.hash=? AND b.expires>?`);
  const cleanTickets=db.prepare('DELETE FROM native_device_handoffs WHERE session=?');
  const purge=table=>db.prepare(`DELETE FROM ${table} WHERE rowid IN
    (SELECT rowid FROM ${table} WHERE expires<=? ORDER BY expires LIMIT 128)`);
  const expireTickets=purge('native_device_handoffs');
  const expireBrowsers=purge('native_device_browsers');
  function browserContext(key,target=null){
    if(typeof key!=='string'||!secretPattern.test(key)||(target!==null&&
      (typeof target!=='string'||!approvalTarget(target))))return null;
    const id=hash(key);
    const record=findBrowser.get(id,now());
    if(!record)return null;
    const {session,callbackScheme}=record;
    // Legacy device-only browser entries had a NULL target. A protected
    // target must match this exact session, cookie digest and approval path.
    let saved;
    try{saved=record.target===null?null:metadata.readLabel('device-browser',session,id,record.target);}
    catch{return null;}
    return target===saved?{session,callbackScheme}:null;
  }
  return {
    issue(session,code,callbackScheme=legacyCallbackScheme){
      if(!isNativeCallbackScheme(callbackScheme)||
         !deviceCodePattern.test(code)&&!approvalTarget(code))
        return null;
      const key=secret(), time=now();
      expireTickets.run(time);
      cleanTickets.run(session);
      const ticketHash=hash(key);

      putTicket.run(ticketHash,session,metadata.label('device-handoff',session,ticketHash,code),time+ticketLifetime);

      if(callbackScheme!==legacyCallbackScheme)
        putTicketCallback.run(ticketHash,callbackScheme);

      return key;
    },
    exchange(ticket,validSession){
      if(typeof ticket!=='string'||!secretPattern.test(ticket))return null;
      const time=now();
      const ticketHash=hash(ticket);

      // Read before consuming the ticket because deleting it
      // also removes its callback preference.
      const callbackScheme=
        getTicketCallback.get(ticketHash)?.scheme??legacyCallbackScheme;

      const record=takeTicket.get(ticketHash,time);
      if(!record||!validSession(record.session))return null;
      let code;
      try{code=metadata.readLabel('device-handoff',record.session,ticketHash,record.code);}
      catch{return null;}
      if(typeof code!=='string'||(!deviceCodePattern.test(code)&&!approvalTarget(code)))return null;
      const key=secret();
      expireBrowsers.run(time);
      const browserHash=hash(key);

      putBrowser.run(
        browserHash,
        record.session,
        time+browserLifetime,
        metadata.label('device-browser',record.session,browserHash,approvalTarget(code)?code:null)
      );

      if(callbackScheme!==legacyCallbackScheme)
        putBrowserCallback.run(browserHash,callbackScheme);

      return {code,key,maxAge:browserLifetime/1000};
    },
    browserSession:(key,target=null)=>browserContext(key,target)?.session??null,
    browserContext,
  };
}

export function nativeDeviceEntry(res){
  const nonce=randomBytes(18).toString('base64');
  html(res,`<h1>Review device sign-in</h1><p id="status" role="status">Opening your request…</p>
  <a href="/device">Enter a code manually</a>
  <script nonce="${nonce}">
    const key=location.hash.slice(1);
    history.replaceState(null,'',location.pathname);
    const fail=()=>{document.querySelector('#status').textContent='This request expired. Close this sheet and try again from the app.';};
    if(!/^[A-Za-z0-9_-]{43}$/.test(key))fail();
    else fetch('/account/device/browser/exchange',{method:'POST',headers:{'Content-Type':'application/json','X-AuthNJS-Request':'device-review'},
      body:JSON.stringify({key}),credentials:'same-origin',redirect:'error'}).then(async response=>{
        const data=await response.json();
        if(!response.ok)throw new Error('Unavailable');
        if(/^\\/(?:account-approval|app-approval)\\/[A-Za-z0-9_-]{43}$/.test(data.code))location.replace(data.code);
        else if(/^[A-Z0-9]{6}$/.test(data.code))location.replace('/device?code='+data.code);
        else throw new Error('Unavailable');
      }).catch(fail);
  </script>`,200,'',true,nonce);
}
