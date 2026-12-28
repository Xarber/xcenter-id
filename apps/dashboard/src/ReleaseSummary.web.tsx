// SPDX-License-Identifier: AGPL-3.0-only
import {accountMessage,formatAccountMessage} from './account-locale';
import {ChevronDown,LoaderCircle,RotateCcw,Sparkles} from 'lucide-react';
import {useState} from 'react';
import {currentRelease,type Release} from './release-info';
import {openSummarySession,summaryCache} from './local-release-model.web';
import {useReleaseSummary} from './use-release-summary';

export default function ReleaseSummary({previous,releases,compact=false}:{compact?:boolean;previous:string|null;releases:Release[]}){
  const [manual,setManual]=useState(false);
  const [expanded,setExpanded]=useState(false);
  const {result,total,retry}=useReleaseSummary(releases,compact||manual,openSummarySession,summaryCache);
  if(!total)return null;
  const content=<div className="xc-local-summary" data-state={result.status}>
    <div role="status" aria-atomic="true">
      {result.status==='busy'&&<p className="xc-summary-progress">
        <LoaderCircle aria-hidden="true" size={16}/>
        {total>1?formatAccountMessage('uiLocalSummaryProgress',{done:Math.min(result.done+1,total),total}):accountMessage('uiSummarizing','Summarizing…')}
      </p>}
      {result.status==='unavailable'&&<p>{accountMessage('uiLocalSummaryUnavailable','On-device AI isn’t available here. You can still read every change.')}</p>}
      {result.status==='failed'&&<p>{accountMessage('uiLocalSummaryFailed','Couldn’t finish the summary. Your full notes are still available.')}</p>}
      {result.status==='ready'&&<div className="xc-summary-result">
        {!compact&&<h3><Sparkles size={17} aria-hidden="true"/>{accountMessage('uiSummaryChangelog','On-device summary')}</h3>}
        {result.paragraphs.slice(0,compact&&!expanded?1:undefined).map((text,index)=><p key={index}>{text}</p>)}
      </div>}
    </div>
    {result.status==='ready'&&<small className="xc-summary-note">{accountMessage('uiLocalSummaryCaveat','AI summaries can miss details.')}</small>}
    {result.status==='ready'&&compact&&result.paragraphs.length>1&&
      <button type="button" className="xc-summary-action" aria-expanded={expanded} onClick={()=>setExpanded(value=>!value)}>
        {expanded?accountMessage('uiLocalSummaryLess','Show less'):accountMessage('uiLocalSummaryMore','Read the rest')}
        <ChevronDown size={16} aria-hidden="true"/>
      </button>}
    {(result.status==='unavailable'||result.status==='failed')&&
      <button type="button" className="xc-summary-action" onClick={retry}><RotateCcw size={15} aria-hidden="true"/>{accountMessage('uiLocalSummaryRetry','Try again')}</button>}
  </div>;
  if(compact)return content;
  return <section className="xc-card xc-pad xc-stack">
    <h2>{previous?formatAccountMessage('uiSummarizeChangesSinceVersion',{version:previous}):formatAccountMessage('uiSummarizeVersion',{version:currentRelease.version})}</h2>
    <p>{releases.length===1?accountMessage('uiIncludesOneRelease','Includes one release.'):formatAccountMessage('uiIncludedReleaseCount',{count:releases.length})}
      {' '}{accountMessage('uiLocalSummaryPrivacy','Uses AI on this device. Release notes stay here.')}</p>
    {!manual&&<div><button type="button" className="xc-button xc-secondary" onClick={()=>setManual(true)}>
      <Sparkles aria-hidden="true" size={17}/>{accountMessage('uiSummarizeOnThisDevice','Summarize on this device')}
    </button></div>}
    {manual&&content}
  </section>;
}
