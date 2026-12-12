import {useEffect,useRef,useState} from 'react';
import {releaseHistory,releaseId} from './release-info';

type LocalSession={
  summarize(input:string,options:{signal:AbortSignal}):Promise<string>;
  destroy():void;
};
type LocalSummarizer={
  availability(options:object):Promise<'available'|'downloadable'|'downloading'|'unavailable'>;
  create(options:object):Promise<LocalSession>;
};

export default function ReleaseSummary(){
  const [start,setStart]=useState(1);
  const [summary,setSummary]=useState('');
  const [notice,setNotice]=useState('');
  const [busy,setBusy]=useState(false);
  const [supported,setSupported]=useState(false);
  const active=useRef<AbortController|null>(null);
  const engine=(globalThis as typeof globalThis & {Summarizer?:LocalSummarizer}).Summarizer;
  useEffect(()=>{
    setSupported(Boolean(engine));
    return ()=>active.current?.abort();
  },[engine]);
  if(!supported||!engine||releaseHistory.length<2)return null;

  async function summarize(){
    if(!engine||active.current)return;
    const controller=new AbortController();
    active.current=controller;
    setBusy(true);
    setNotice('');
    let session:LocalSession|undefined;
    try{
      const releases=releaseHistory.slice(0,start);
      const input=releases.map(release=>[
        release.version,...release.features.map(([,title,detail])=>title+': '+detail),...release.fixes,
      ].join('\n')).join('\n\n');
      const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(input));
      controller.signal.throwIfAborted();
      const key='xid.release-summary.v1.'+Array.from(new Uint8Array(hash),byte=>byte.toString(16).padStart(2,'0')).join('');
      let cached='';
      try{cached=localStorage.getItem(key)??'';}catch{}
      if(cached){setSummary(cached);return;}
      const options={type:'key-points',format:'plain-text',length:'medium',sharedContext:'Summarize only the supplied X-Center ID release notes.'};
      if(await engine.availability(options)==='unavailable'){
        setNotice('On-device summaries are unavailable in this browser.');
        return;
      }
      session=await engine.create({...options,signal:controller.signal});
      const result=(await session.summarize(input,{signal:controller.signal})).trim().slice(0,4000);
      if(!result)throw new Error('Empty summary');
      controller.signal.throwIfAborted();
      try{localStorage.setItem(key,result);}catch{}
      setSummary(result);
    }catch{
      if(!controller.signal.aborted)setNotice('Could not generate a local summary. Full changelogs are below.');
    }finally{
      session?.destroy();
      active.current=null;
      if(!controller.signal.aborted)setBusy(false);
    }
  }

  return <section className="xc-card xc-pad xc-stack">
    <h2>Summarize recent changes</h2>
    <p>Your browser may download its on-device model on first use.</p>
    <label>Changes since <select value={start} disabled={busy} onChange={event=>{
      setStart(Number(event.currentTarget.value));setSummary('');setNotice('');
    }}>{releaseHistory.slice(1,6).map((release,index)=>
      <option key={releaseId(release)} value={index+1}>{release.version}</option>)}</select></label>
    <div><button className="xc-button xc-secondary" disabled={busy} onClick={()=>void summarize()}>
      {busy?'Summarizing…':'Summarize on this device'}
    </button></div>
    {notice&&<p role="status">{notice}</p>}
    {summary&&<div><p><strong>Generated summary</strong></p><p style={{whiteSpace:'pre-wrap'}}>{summary}</p></div>}
  </section>;
}
