// SPDX-License-Identifier: AGPL-3.0-only
export type QrDisplay={code:string;image:string;expires:number};
type Proof={request:string;verifier:string};
export type QrInput={action:'start';challenge:string}|({action:'check'|'finish'|'cancel'}&Proof);
export type SignInQrState='starting'|'waiting'|'finishing'|'expired'|'denied'|'failed';
type QrTransport=(data:QrInput,signal?:AbortSignal)=>Promise<unknown>;

const isKey=(s:unknown):s is string=>typeof s==='string'&&/^[a-zA-Z0-9_-]{43}$/.test(s);

// One request at a time. The UI receives only the short-lived display, never
// the verifier or session token. Nothing from this request goes into a cache.
export function nativeQrFlow(options:{
  proof:()=>Promise<{verifier:string;challenge:string}>;
  send:QrTransport;
  update:(state:SignInQrState,display?:QrDisplay)=>void;
  apply:(token:string)=>Promise<void>;
  now?:()=>number;
  schedule?:(callback:()=>void,delay:number)=>()=>void;
}){
  const now=options.now??Date.now;
  const schedule=options.schedule??((callback,ms)=>{const task=setTimeout(callback,ms);return ()=>clearTimeout(task);});
  let proof:Proof|undefined,display:QrDisplay|undefined;
  let closed=false,active=true,inFlight=false,finishing=false;
  let clear:undefined|(()=>void),deadline:undefined|(()=>void);
  const controller=new AbortController();
  function end(state?:SignInQrState){
    if(closed)return;
    closed=true;
    controller.abort();clear?.();deadline?.();
    if(proof&&!finishing)void options.send({...proof,action:'cancel'}).catch(()=>{});
    proof=undefined;display=undefined;
    if(state)options.update(state);
  }
  async function send(input:QrInput){
    const value=await options.send(input,controller.signal);
    if(!value||typeof value!=='object'||!('state' in value))throw Error('Invalid response');
    return value as Record<string,unknown>;
  }
  async function poll(){
    clear?.();
    if(closed||!proof||!display||!active||inFlight)return;
    if(display.expires<=now()){end('expired');return;}
    inFlight=true;
    let delay=2200;
    try{
      const answer=await send({...proof,action:'check'});
      if(closed||!active)return;
      if(answer.state==='ready'){
        finishing=true;
        deadline?.();
        deadline=schedule(()=>end('failed'),15000);
        options.update('finishing');
        const result=await send({...proof,action:'finish'});
        if(closed)return;
        deadline();
        if(result.state==='complete'&&isKey(result.token)){
          await options.apply(result.token);
          end();
        }else end(result.state==='denied'?'denied':'expired');
      }else if(answer.state==='denied'||answer.state==='expired')end(answer.state);
      else if(answer.state!=='waiting')end('failed');
    }catch(error){
      if(!finishing&&error instanceof TypeError)delay=4200;
      else end('failed');
    }finally{
      inFlight=false;
      if(!closed&&active)clear=schedule(()=>void poll(),delay);
    }
  }
  async function start(){
    try{
      deadline=schedule(()=>end('failed'),15000);
      const {verifier,challenge}=await options.proof();
      if(closed)return;
      const response=await send({action:'start',challenge});
      if(closed)return;
      deadline();
      const {code,image,expires,request}=response;
      if(response.state!=='waiting'||!isKey(request)||typeof code!=='string'||!/^\d{6}$/.test(code)||
        typeof image!=='string'||image.length>131072||!/^data:image\/png;base64,[a-zA-Z0-9+/]+=*$/.test(image)||
        typeof expires!=='number'||!Number.isSafeInteger(expires))return end('failed');
      proof={request,verifier};
      if(expires<=now())return end('expired');
      display={code,image,expires};
      options.update('waiting',display);
      deadline=schedule(()=>end('expired'),Math.min(expires-now(),180000));
      if(active)clear=schedule(()=>void poll(),1700);
    }catch{end('failed');}
  }
  void start();
  return {
    foreground(value:boolean){active=value;if(!active)clear?.();else void poll();},
    close(){end();}
  };
}
