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
