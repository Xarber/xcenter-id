// SPDX-License-Identifier: AGPL-3.0-only
const background=document.querySelector('#background'),startup=document.querySelector('#startup'),status=document.querySelector('#status'),message=document.querySelector('#message');
let busy=false;
async function refresh(){
  if(busy)return;
  try{
    const model=await window.desktopSettings.get();
    background.checked=model.runInBackground;startup.checked=model.openAtLogin;
    status.textContent=model.finderStatus;message.textContent=model.loginStatus==='requires-approval'?'Allow X-Center ID in System Settings → General → Login Items & Extensions.':'';
    background.disabled=false;startup.disabled=false;
  }catch{message.textContent='Desktop settings are unavailable.';}
}
async function change(key,value){
  busy=true;background.disabled=true;startup.disabled=true;
  let failure=false;
  try{await window.desktopSettings.set({[key]:value});}
  catch{failure=true;}
  finally{busy=false;await refresh();if(failure)message.textContent='Could not change this setting. Check your Mac’s Login Items settings.';}
}
background.addEventListener('change',()=>void change('runInBackground',background.checked));
startup.addEventListener('change',()=>void change('openAtLogin',startup.checked));
void refresh();
setInterval(()=>void refresh(),3000);
