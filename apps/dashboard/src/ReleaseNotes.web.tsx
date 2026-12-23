import ReleaseSummary from './ReleaseSummary.web';
import { CalendarDays, MapPin, Compass, EyeOff, Monitor, LockKeyhole, BookOpen, Copy, HardDrive, KeyRound, Mail, ShieldCheck, Users, Sparkles, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import {announcementCoverage,currentRelease,releaseHistory,releaseId,releaseOverview,releaseStatus,releasesSince,type Release} from './release-info';
import technicalNotes from './release-commits.json';

const icons={calendar:CalendarDays,items:MapPin,desktop:Monitor,navigation:Compass,mail:Mail,people:Users,history:BookOpen,shield:ShieldCheck,key:KeyRound,storage:HardDrive,lock:LockKeyhole,hidden:EyeOff};
const notes=technicalNotes as Record<string,{revision:string;commits:{id:string;title:string;detail:string}[]}>;

function Rows({rows}:{rows:string[][]}){
  return <ul className="xc-release-rows">{rows.map(([category,title,description])=>{
    const Icon=icons[category as keyof typeof icons]??BookOpen;
    return <li key={title+description}><Icon size={19} aria-hidden="true"/><div><strong>{title}</strong><p>{description}</p></div></li>;
  })}</ul>;
}

export function ReleaseArchive({previous=null,changesOnly=false}:{previous?:string|null;changesOnly?:boolean}){
  const unseen=releasesSince(previous);

  return <div className="xc-stack">
    <h1>{changesOnly?(previous&&unseen.length?'Changes since '+previous:'What’s new in '+currentRelease.version):'Version history'}</h1>
    <ReleaseSummary key={previous??'current'} previous={previous} releases={unseen}/>
    {!changesOnly&&previous&&unseen.length>0&&<div>
      <a className="xc-button xc-secondary" href="/changelog?changes=1">Read all changes since {previous}</a>
    </div>}
    {changesOnly&&!unseen.length&&<p>You’re on the latest version. <a href="/changelog">View all versions</a></p>}
    {changesOnly?unseen.map(release=><FullRelease key={releaseId(release)} release={release} showArchiveLink={false}/>):releaseHistory.map(release=><article className="xc-card xc-pad xc-release-entry" key={releaseId(release)}>
    <h2>{release.version} · {release.title}</h2>
    <p>{releaseStatus(release)} · <time dateTime={release.date}>{release.date}</time></p>
    <Rows rows={releaseOverview(release)}/>
    <a href={'/changelog/'+releaseId(release)}>Full changelog</a>
  </article>)}</div>;
}

export function FullRelease({release,showArchiveLink=true}:{release:Release;showArchiveLink?:boolean}){
  return <article className="xc-card xc-pad xc-release-entry">
    {showArchiveLink&&<a href="/changelog?from=settings">Version history</a>}
    <h1>{release.version} · {release.title}</h1>
    <p>{releaseStatus(release)} · <time dateTime={release.date}>{release.date}</time></p>
    <Rows rows={release.features}/>
    {release.fixes.length>0&&<><h2>Fixes &amp; Improvements</h2><ul>{release.fixes.map(fix=><li key={fix}>{fix}</li>)}</ul></>}
  </article>;
}

export function DeveloperRelease({version}:{version:string}){
  const output=notes[version];
  const status=useRef<HTMLSpanElement>(null);
  if(!output)return null;
  async function copy(id:string){
    try{await navigator.clipboard.writeText(id);if(status.current)status.current.textContent='Copied commit ID';}
    catch{if(status.current)status.current.textContent='Could not copy commit ID';}
  }
  return <section className="xc-stack">
    <h3>Developer notes for {version}</h3>
    <p>Source commits, summaries and identifiers for this version.</p>
    <p>Recorded source revision <code>{output.revision}</code> <button className="xc-icon-link" aria-label="Copy source revision" onClick={()=>void copy(output.revision)}><Copy size={16}/></button></p>
    <span ref={status} role="status"/>
    {output.commits.map(commit=><article key={commit.id} className="xc-card xc-pad">
      <strong>{commit.title}</strong><p>{commit.detail}</p>
      <code>{commit.id}</code> <button className="xc-icon-link" aria-label={'Copy commit '+commit.id.slice(0,7)} onClick={()=>void copy(commit.id)}><Copy size={16}/></button>
    </article>)}
  </section>;
}

export default function ReleaseNotes({rows,previous,close,openFull}:{rows:string[][];previous:string|null;close:()=>void;openFull:()=>void}){
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{dialog.current?.showModal();},[]);
  const coverage=announcementCoverage(previous,rows);
  return <dialog ref={dialog} className="xc-intro xc-release-dialog" aria-labelledby="release-heading" onCancel={event=>{event.preventDefault();close();}}>
    <button type="button" className="xc-close" aria-label="Close release notes" onClick={close}><X size={20}/></button>
    <img className="xc-intro-logo" src="/authnjs-icon.svg" alt="X-Center ID"/>
    <h2 id="release-heading">What’s new in {currentRelease.version}</h2>
    <div className="xc-whats-new-layout">
      <section className="xc-whats-new-highlights" aria-labelledby="release-full-heading">
        <h3 id="release-full-heading">{coverage.complete?'Full changelog':'Highlights'}</h3>
        <Rows rows={rows}/>
        {!coverage.complete&&<p className="xc-release-more">{coverage.remaining===1?'1 more change is':coverage.remaining+' more changes are'} in the full changelog.</p>}
      </section>
      <aside className="xc-whats-new-summary" aria-label="Summary changelog">
        <h3><Sparkles size={17} aria-hidden="true"/> Summary changelog</h3>
        <ReleaseSummary compact previous={previous} releases={releasesSince(previous)}/>
      </aside>
    </div>
    <div className="xc-actions"><button type="button" className="xc-button xc-secondary" onClick={openFull}>Read all changes</button>
      <button type="button" className="xc-button xc-primary" onClick={close}>Done</button></div>
  </dialog>;
}
