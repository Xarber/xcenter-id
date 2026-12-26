import {accountMessage,accountLocale,accountLanguage} from './account-locale';
import {oneLine,releaseHighlight,summaryInput,summaryBatches} from './release-summary';
import {useEffect,useRef,useState} from 'react';
import {currentRelease,type Release} from './release-info';

type LocalSession={
  summarize(input:string,options:{signal:AbortSignal}):Promise<string>;
  destroy():void;
};
type LocalSummarizer={
  availability(options:object):Promise<'available'|'downloadable'|'downloading'|'unavailable'>;
  create(options:object):Promise<LocalSession>;
};

// Some browsers never answer the availability check. Treat silence as unavailable.
const availabilityTimeout=10000;
function settleWithin<T>(work:Promise<T>,ms:number,signal:AbortSignal,fallback:T){
  return new Promise<T>((resolve,reject)=>{
    const timer=setTimeout(()=>resolve(fallback),ms);
    const finish=()=>clearTimeout(timer);
    signal.addEventListener('abort',()=>{finish();reject(signal.reason);},{once:true});
    work.then(value=>{finish();resolve(value);},error=>{finish();reject(error);});
  });
}

export default function ReleaseSummary({previous,releases,compact=false}:{compact?:boolean;previous:string|null;releases:Release[]}){
  const [summary,setSummary]=useState('');
  const [notice,setNotice]=useState('');
  const [busy,setBusy]=useState(false);
  const active=useRef<AbortController|null>(null);
  const engine=(globalThis as typeof globalThis & {Summarizer?:LocalSummarizer}).Summarizer;
  useEffect(()=>{
    return ()=>active.current?.abort();
  },[engine]);
  const fallback=releaseHighlight(releases);
  const language=accountLanguage(accountLocale());
  const input=summaryInput(releases);
  useEffect(()=>{
    setSummary('');setBusy(false);setNotice('');
    if(compact&&engine&&releases.length)void summarize();
    return ()=>{active.current?.abort();active.current=null;};
  },[compact,engine,previous,input,language]);
  if(!releases.length)return null;

  async function summarize(){
    if(active.current)return;
    setSummary(fallback);
    setNotice('');
    if(!engine)return;
    const controller=new AbortController();
    active.current=controller;
    setBusy(true);
    setNotice('');
    let session:LocalSession|undefined;
    try{
      const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(input));
      controller.signal.throwIfAborted();
      const key='xid.release-summary.v6.'+language+'.'+Array.from(new Uint8Array(hash),byte=>byte.toString(16).padStart(2,'0')).join('');
      let cached='';
      try{cached=localStorage.getItem(key)??'';}catch{}
      if(cached){setSummary(cached);return;}
      const options={outputLanguage:language,type:'tldr',format:'plain-text',length:'short',sharedContext:'Write one short complete sentence addressed to the user highlighting the most important user-facing features across all supplied X-Center ID releases.'};
      const availability=await settleWithin(engine.availability(options),availabilityTimeout,controller.signal,'unavailable' as const);
      controller.signal.throwIfAborted();
      if(availability==='unavailable'||compact&&availability!=='available'){
        setNotice('');
        return;
      }
      session=await engine.create({...options,signal:controller.signal});
      // Keep old upgrade ranges within the browser model's input budget.
      const batches=summaryBatches(input);
      const summaries:string[]=[];
      for(const notes of batches){
        const result=(await session.summarize(notes,{signal:controller.signal})).trim();
        if(!result)throw new Error('Empty summary');
        summaries.push(result);
      }
      const result=oneLine(summaries.length===1?summaries[0]:await session.summarize(summaries.join('\n'),{signal:controller.signal}))||fallback;
      controller.signal.throwIfAborted();
      try{localStorage.setItem(key,result);}catch{}
      setSummary(result);
    }catch{
      if(!controller.signal.aborted)setNotice(accountMessage('uiSummaryFallbackHint',"Showing a summary from the release notes. The browser model did not respond."));
    }finally{
      session?.destroy();
      if(active.current===controller)active.current=null;
      if(!controller.signal.aborted)setBusy(false);
    }
  }

  if(compact)return <p>{summary||fallback}</p>;
  return <section className="xc-card xc-pad xc-stack">
    <h2>{previous
      ?accountMessage('uiSummarizeChangesSinceVersion','Summarize changes since {version}').replace('{version}',previous)
      :accountMessage('uiSummarizeVersion','Summarize {version}').replace('{version}',currentRelease.version)}</h2>
    <p>{releases.length===1
      ?accountMessage('uiIncludesOneRelease','Includes one release.')
      :accountMessage('uiIncludedReleaseCount','Includes all {count} releases between these versions.').replace('{count}',String(releases.length))}
      {engine&&' '+accountMessage('uiModelDownloadHint','Your browser may download its on-device model on first use.')}</p>
    <div><button className="xc-button xc-secondary" disabled={busy} onClick={()=>void summarize()}>
      {busy?accountMessage('uiSummarizing',"Summarizing…"):accountMessage('uiSummarizeOnThisDevice',"Summarize on this device")}
    </button></div>
    {!summary&&notice&&<p role="status">{notice}</p>}
    {summary&&<div><p><strong>{accountMessage('uiChangelogSummary',"Changelog summary")}</strong></p><p style={{whiteSpace:'pre-wrap'}}>{summary}</p></div>}
  </section>;
}
