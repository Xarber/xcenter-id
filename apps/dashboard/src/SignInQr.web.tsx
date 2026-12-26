import {accountMessage,formatAccountMessage} from './account-locale';
import {ArrowLeft, QrCode} from 'lucide-react';
import {useEffect, useRef, useState} from 'react';
import {nativeSessionCancellation} from './native-callback';

export type SignInApp = {name:string;icon:string|null;canApproveRemotely:boolean};
export const isDesktopDashboard = /\bXCenterIDDesktop\//.test(navigator.userAgent);
type Approval = {image:string;code:string;expires:number;path?:string};
type BrowserSignIn = {username?:string;signup?:boolean};

export default function SignInQr({continuation,back,browser}:{continuation:string|null;back:()=>void;browser?:BrowserSignIn}){
  const [attempt,setAttempt]=useState(0);
  const [approval,setApproval]=useState<Approval|null>(null);
  const [message,setMessage]=useState('');
  const heading=useRef<HTMLHeadingElement>(null);
  const finish=useRef<HTMLFormElement>(null);
  const app=continuation?.startsWith('/interaction/')?continuation:null;
  const params=new URLSearchParams();
  if(continuation)params.set('continue',continuation);
  if(browser){
    params.set('browser','1');
    if(browser.username)params.set('username',browser.username);
    if(browser.signup)params.set('signup','1');
  }
  const start=app?app+'?qr=start':'/account-approval/start'+(params.size?'?'+params:'');
  const browserMode=!!browser;
  const status=app?app+'?qr=status':'/account-approval/status';
  useEffect(()=>{heading.current?.focus();},[]);
  useEffect(()=>{
    const request=new AbortController();
    let timer:ReturnType<typeof setTimeout>;
    async function poll(expires:number){
      if(request.signal.aborted)return;
      if(Date.now()>=expires){setMessage(accountMessage('uiSignInCodeExpired',"This code expired. Start a new request to try again."));return;}
      try{
        const response=await fetch(status,{cache:'no-store',signal:request.signal});
        const state=response.ok?(await response.json()).state:response.status===400?'expired':null;
        if(request.signal.aborted)return;
        if(state==='ready'){finish.current?.requestSubmit();return;}
        if(state==='denied'){
          const target=nativeSessionCancellation(continuation);
          if(target)window.location.replace(target);
          else if(browserMode)back();
          else setMessage(accountMessage('uiSignInWasDeclinedOnTheOtherDevice',"Sign-in was declined on the other device."));
          return;
        }
        if(state==='expired'){setMessage(accountMessage('uiSignInRequestExpired',"This request expired. Start a new request to try again."));return;}
      }catch{if(request.signal.aborted)return;}
      timer=setTimeout(()=>void poll(expires),1800);
    }
    async function begin(){
      try{
        const response=await fetch(start,{method:'POST',cache:'no-store',signal:request.signal});
        if(!response.ok)throw new Error();
        const result:Approval=await response.json();
        if(request.signal.aborted)return;
        if(browserMode){
          if(!result.path||!/^\/account-approval\/[a-zA-Z0-9_-]{43}(?:\?create=1)?$/.test(result.path))throw new Error();
          window.open(result.path,'_blank','noopener,noreferrer');
        }
        setApproval(result);
        void poll(result.expires);
      }catch{
        if(!request.signal.aborted)setMessage(browserMode?accountMessage('uiCouldNotStartBrowserSignInTryAgain',"Could not start browser sign-in. Try again."):accountMessage('uiQrDisplayFailed',"Could not show a QR code. Try again or sign in on this device."));
      }
    }
    void begin();
    return ()=>{request.abort();clearTimeout(timer);};
  },[attempt,start,status,browserMode]);
  return <div className="xc-auth-qr">
    <span className="xc-symbol xc-lavender"><QrCode size={24}/></span>
    <h1 ref={heading} tabIndex={-1}>{browser?.signup?accountMessage('uiCreateYourAccountInYourBrowser',"Create your account in your browser"):browserMode?accountMessage('uiSignInWithYourBrowser',"Sign in with your browser"):accountMessage('shOtherDevice',"Sign in on another device")}</h1>
    <p>{browserMode?accountMessage('uiBrowserPasskeyHint',"Use your passkey in your browser and approve sign-in. The desktop app will continue automatically."):accountMessage('uiDeviceScanHint',"Scan with X-Center ID or enter the code in Devices on a device where you’re already signed in.")}</p>
    {approval&&!message&&browserMode&&<a className="xc-button xc-secondary xc-full" href={approval.path}
        target="_blank" rel="noopener noreferrer">{accountMessage('uiOpenBrowser',"Open browser")}</a>}
    {approval&&!message&&!browserMode&&<><img className="xc-auth-qr-image" src={approval.image} width={220} height={220} alt={accountMessage('uiQRCodeForThisSignInRequest',"QR code for this sign-in request")}/>
      <p className="xc-auth-qr-code" aria-label={formatAccountMessage('uiDeviceAccessibleCode',{code:approval.code.split('').join(' ')})}>{approval.code}</p>
      {isDesktopDashboard&&<a className="xc-button xc-secondary xc-full" href={'/device?code='+encodeURIComponent(approval.code)}
        target="_blank" rel="noopener noreferrer">{accountMessage('uiOpenApprovalInYourBrowser',"Open approval in your browser")}</a>}</>}
    <p role="status">{message||(approval?accountMessage('uiWaitingForApproval',"Waiting for approval…"):browserMode?accountMessage('uiOpeningYourBrowser',"Opening your browser…"):accountMessage('uiCreatingYourCode',"Creating your code…"))}</p>
    <form ref={finish} action={app?app+'?qr=finish':'/account-approval/finish'} method="post"/>
    {message&&<button type="button" className="xc-button xc-primary xc-full" onClick={()=>{setMessage('');setApproval(null);setAttempt(attempt+1);}}>{browserMode?accountMessage('tryAgain',"Try again"):accountMessage('uiGenerateANewCode',"Generate a new code")}</button>}
    <button type="button" className="xc-button xc-secondary xc-full" onClick={back}><ArrowLeft size={17}/> {accountMessage('uiBackToSignIn',"Back to sign-in")}</button>
  </div>;
}
