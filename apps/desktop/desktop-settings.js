// SPDX-License-Identifier: AGPL-3.0-only
const background=document.querySelector('#background'),startup=document.querySelector('#startup'),status=document.querySelector('#status'),message=document.querySelector('#message');
const version=document.querySelector('#version');
const finder=document.querySelector('#finder');
let busy=false;
function showMessage(text){
  message.textContent=text;message.hidden=!text;
}
async function refresh(){
  if(busy)return;
  try{
    const model=await window.desktopSettings.get();
    background.checked=model.runInBackground;startup.checked=model.openAtLogin;finder.checked=model.finderEnabled;
    status.textContent=model.finderStatus;
    version.textContent='Desktop app version '+model.desktopVersion;
    showMessage(model.loginStatus==='requires-approval'?'Allow X-Center ID in System Settings → General → Login Items & Extensions.':'');
    background.disabled=false;startup.disabled=false;finder.disabled=false;
  }catch{showMessage('Desktop settings are unavailable.');}
}
async function change(key,value){
  busy=true;background.disabled=true;startup.disabled=true;finder.disabled=true;
  let failure=false;
  try{await window.desktopSettings.set({[key]:value});}
  catch{failure=true;}
  finally{busy=false;await refresh();if(failure)showMessage(key==='finderEnabled'?'Close any open account files in Finder and try again.':'Could not change this setting. Check your Mac’s Login Items settings.');}
}
background.addEventListener('change',()=>void change('runInBackground',background.checked));
startup.addEventListener('change',()=>void change('openAtLogin',startup.checked));
finder.addEventListener('change',()=>void change('finderEnabled',finder.checked));
void refresh();
setInterval(()=>void refresh(),3000);

// Hidden read-only diagnostics. Use textContent for
// all returned metadata; never insert dynamic HTML.

const otaPanel=document.querySelector('#otaDiagnostics');
const otaCards=document.querySelector('#otaCards');
const otaStatus=document.querySelector('#otaStatus');
const otaRefresh=document.querySelector('#otaRefresh');
const otaCopy=document.querySelector('#otaCopy');

let versionClicks=0;
let lastVersionClick=0;
let diagnosticsBusy=false;
let diagnosticReceipt=null;

function element(tag,className,text){
  const node=document.createElement(tag);

  if(className)node.className=className;
  if(text!==undefined)node.textContent=String(text);

  return node;
}

function diagnosticRow(card,label,value,mono=false){
  const row=element('div','ota-row');

  row.append(
    element('span','',label),
    element(
      'span',
      'ota-value'+(mono?' ota-mono':''),
      value??'Unavailable'
    )
  );

  card.append(row);
}

function bundleCard(title,description,bundle){
  const card=element('div','ota-card');
  const heading=element('div','ota-title');

  heading.append(element('span','',title));

  if(bundle?.verified){
    heading.append(
      element('span','ota-verified','Verified')
    );
  }

  card.append(
    heading,
    element('p','ota-description',description)
  );

  if(!bundle){
    card.append(element('p','','None available'));
  }else if(!bundle.verified){
    card.append(
      element('p','','Could not verify this local bundle.')
    );
    diagnosticRow(card,'Digest',bundle.digest,true);
  }else{
    diagnosticRow(card,'Revision',bundle.revision,true);
    diagnosticRow(card,'Version',bundle.version);
    diagnosticRow(card,'Sequence',bundle.sequence,true);
    diagnosticRow(card,'Source',bundle.source);
    diagnosticRow(card,'Digest',bundle.digest,true);
  }

  otaCards.append(card);
}

async function refreshDiagnostics(){
  if(diagnosticsBusy||otaPanel.hidden)return;

  diagnosticsBusy=true;
  otaRefresh.disabled=true;
  otaStatus.textContent='Verifying local bundle metadata…';

  try{
    const model=await window.desktopSettings.diagnostics();

    diagnosticReceipt=model;
    otaCards.replaceChildren();

    const local=model.local;
    const cache=local?.cached;

    bundleCard(
      'Active dashboard',
      model.active
        ?'Currently serving the local dashboard'
        :'No verified local dashboard is currently identified',
      model.active
    );

    bundleCard(
      'Downloaded bundle',
      'Latest staged or previously attempted candidate',
      cache?.downloaded
    );

    bundleCard(
      'Rollback bundle',
      'Previous locally retained working bundle',
      cache?.rollback
    );

    bundleCard(
      'Embedded fallback',
      'Bundle included with the installed desktop application',
      local?.embedded
    );

    bundleCard(
      'Pending trial',
      'Candidate awaiting activation confirmation',
      cache?.trial
    );

    const state=element('div','ota-card');

    state.append(
      element('div','ota-title','Activation state')
    );

    diagnosticRow(
      state,'Highest attempted sequence',
      cache?.highWater?.sequence,true
    );

    diagnosticRow(
      state,'Highest attempted digest',
      cache?.highWater?.digest,true
    );

    diagnosticRow(
      state,'Persistent active digest',
      cache?.active?.digest,true
    );

    diagnosticRow(
      state,'Startup result',
      local?.lastReason
    );

    diagnosticRow(
      state,'Last renderer event',
      model.lastEvent
        ?model.lastEvent.stage+' / '+model.lastEvent.event
        :null
    );

    diagnosticRow(
      state,'Desktop version',
      model.desktopVersion
    );

    diagnosticRow(
      state,'Desktop shell revision',
      model.shellRevision,true
    );

    otaCards.append(state);

    otaStatus.textContent=local?.cacheUnavailable
      ?'Persistent bundle state could not be verified.'
      :'Read-only diagnostics. No update state was changed.';

  }catch{
    diagnosticReceipt=null;
    otaStatus.textContent='Update diagnostics unavailable.';
  }finally{
    diagnosticsBusy=false;
    otaRefresh.disabled=false;
  }
}

version.addEventListener('click',()=>{
  const now=Date.now();

  if(now-lastVersionClick>2500)versionClicks=0;

  lastVersionClick=now;

  if(++versionClicks<3)return;

  versionClicks=0;

  otaPanel.hidden=!otaPanel.hidden;


  version.setAttribute(
    'aria-expanded',
    String(!otaPanel.hidden)
  );

  if(!otaPanel.hidden){
    void refreshDiagnostics();

    otaPanel.scrollIntoView({
      behavior:'smooth',
      block:'start'
    });
  }
});

otaRefresh.addEventListener(
  'click',
  ()=>void refreshDiagnostics()
);

otaCopy.addEventListener('click',async()=>{
  try{
    await window.desktopSettings.copyDiagnostics();
    otaStatus.textContent='Diagnostics copied.';
  }catch{
    otaStatus.textContent='Could not copy diagnostics.';
  }
});
