import {summarizeReleaseRange} from './release-summary';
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

export default function ReleaseSummary({previous,releases}:{previous:string|null;releases:Release[]}){
  const [summary,setSummary]=useState('');
  const [notice,setNotice]=useState('');
  const [busy,setBusy]=useState(false);
  const active=useRef<AbortController|null>(null);
  const engine=(globalThis as typeof globalThis & {Summarizer?:LocalSummarizer}).Summarizer;
  useEffect(()=>{
    return ()=>active.current?.abort();
  },[engine]);
  if(!releases.length)return null;

  async function summarize(){
    if(active.current)return;
    const fallback=summarizeReleaseRange(releases).map(item=>
      [item.version+' · '+item.title,...item.features,...item.fixes].join('\n')).join('\n\n');
    setSummary(fallback);
    setNotice('');
    if(!engine)return;
    const controller=new AbortController();
    active.current=controller;
    setBusy(true);
    setNotice('');
    let session:LocalSession|undefined;
    try{
      const sections=releases.map(release=>[
        release.version,...release.features.map(([,title,detail])=>title+': '+detail),...release.fixes,
      ].join('\n'));
      const input=sections.join('\n\n');
      const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(input));
      controller.signal.throwIfAborted();
      const key='xid.release-summary.v2.'+Array.from(new Uint8Array(hash),byte=>byte.toString(16).padStart(2,'0')).join('');
      let cached='';
      try{cached=localStorage.getItem(key)??'';}catch{}
      if(cached){setSummary(cached);return;}
      const options={type:'key-points',format:'plain-text',length:'medium',sharedContext:'Summarize only the supplied X-Center ID release notes.'};
      if(await engine.availability(options)==='unavailable'){
        setNotice('On-device summaries are unavailable in this browser.');
        return;
      }
      session=await engine.create({...options,signal:controller.signal});
      // Keep old upgrade ranges within the browser model's input budget.
      const batches:string[]=[];
      let batch='';
      for(const section of sections){
        if(batch&&batch.length+section.length>4500){batches.push(batch);batch='';}
        batch+=(batch?'\n\n':'')+section;
      }
      if(batch)batches.push(batch);
      const summaries:string[]=[];
      for(const notes of batches){
        const result=(await session.summarize(notes,{signal:controller.signal})).trim();
        if(!result)throw new Error('Empty summary');
        summaries.push(result);
      }
      const result=summaries.join('\n\n');
      controller.signal.throwIfAborted();
      try{localStorage.setItem(key,result);}catch{}
      setSummary(result);
    }catch{
      if(!controller.signal.aborted)setNotice('Showing a summary from the release notes. The browser model did not respond.');
    }finally{
      session?.destroy();
      active.current=null;
      if(!controller.signal.aborted)setBusy(false);
    }
  }

  return <section className="xc-card xc-pad xc-stack">
    <h2>{previous?'Summarize changes since '+previous:'Summarize '+currentRelease.version}</h2>
    <p>Includes {releases.length===1?'the release':'all '+releases.length+' releases'} between these versions. {engine?'Your browser may download its on-device model on first use.':''}</p>
    <div><button className="xc-button xc-secondary" disabled={busy} onClick={()=>void summarize()}>
      {busy?'Summarizing…':'Summarize on this device'}
    </button></div>
    {notice&&<p role="status">{notice}</p>}
    {summary&&<div><p><strong>Changelog summary</strong></p><p style={{whiteSpace:'pre-wrap'}}>{summary}</p></div>}
  </section>;
}
