import {api} from './web-account';
export const isDesktop=/\bXCenterIDDesktop\//.test(navigator.userAgent);
async function awaitApproval(path:string,ticket:string){
  const until=Date.now()+120000;
  while(Date.now()<until){
    const result=await api(path,{ticket});
    if(result.approved)return result;
    await new Promise(resolve=>setTimeout(resolve,1000));
  }
  throw new Error('Confirmation expired. Try again.');
}
export async function desktopConfirmIdentity(){
  const {ticket,url}=await api('reauth/desktop',{});
  if(!url.startsWith(location.origin+'/reauth?request='))throw new Error('Invalid confirmation URL.');
  window.open(url,'_blank','noopener,noreferrer');
  return awaitApproval('reauth/desktop/status',ticket);
}
export async function desktopFolderApproval(action:'desktop-enroll'|'desktop-request',folder?:string){
  const {ticket}=await api('files/finder',{action,folder:folder??null});
  const proof=await api('reauth/desktop',{folder:ticket});
  window.open('/reauth#desktop-folder-approval='+encodeURIComponent(ticket)+'&proof='+encodeURIComponent(proof.ticket),'_blank','noopener,noreferrer');
  try{
    const until=Date.now()+120000;
    while(Date.now()<until){
      const result=await api('files/finder',{action:'desktop-status',ticket});
      if(result.approved)return result;
      await new Promise(resolve=>setTimeout(resolve,1000));
    }
    throw new Error('Folder confirmation expired.');
  }finally{await api('files/finder',{action:'desktop-cancel',ticket}).catch(()=>{});}
}
export async function desktopAddPasskey(){
  const {ticket}=await api('reauth/desktop',{enroll:true});
  window.open('/reauth#desktop-enroll='+encodeURIComponent(ticket),'_blank','noopener,noreferrer');
  const result=await awaitApproval('reauth/desktop/status',ticket);
  if(!result.passkey)throw new Error('Passkey enrollment incomplete.');
  return result.passkey;
}
