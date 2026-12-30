import {accountMessage,formatAccountMessage,releaseText} from './account-locale';
import ReleaseSummary from './ReleaseSummary.web';
import { CalendarDays, MapPin, Compass, EyeOff, Monitor, LockKeyhole, BookOpen, Copy, HardDrive, KeyRound, Mail, ShieldCheck, Users, Sparkles, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import {announcementCoverage,currentRelease,releaseHistory,releaseId,releaseOverview,releaseStatus,releasesSince,type Release} from './release-info';
import technicalNotes from './release-commits.json';

const icons={permissions:ShieldCheck,calendar:CalendarDays,items:MapPin,desktop:Monitor,navigation:Compass,mail:Mail,people:Users,history:BookOpen,shield:ShieldCheck,key:KeyRound,storage:HardDrive,lock:LockKeyhole,hidden:EyeOff};
const notes=technicalNotes as Record<string,{revision:string;commits:{id:string;title:string;detail:string}[]}>;

function Rows({rows}:{rows:string[][]}){
  return <ul className="xc-release-rows">{rows.map(([category,title,description])=>{
    const Icon=icons[category as keyof typeof icons]??BookOpen;
    return <li key={title+description}><Icon size={19} aria-hidden="true"/><div><strong>{releaseText(title)}</strong><p>{releaseText(description)}</p></div></li>;
  })}</ul>;
}

export function ReleaseArchive({previous=null,changesOnly=false}:{previous?:string|null;changesOnly?:boolean}){
  const unseen=releasesSince(previous);

  return <div className="xc-stack">
    <h1>{changesOnly?(previous&&unseen.length?formatAccountMessage('uiChangesSincePrevious',{version:previous}):formatAccountMessage('uiWhatsNewVersion',{version:currentRelease.version})):accountMessage('shVersionHistory',"Version history")}</h1>
    <ReleaseSummary key={previous??'current'} previous={unseen.length?previous:null} releases={unseen.length?unseen:[currentRelease]}/>
    {!changesOnly&&previous&&unseen.length>0&&<div>
      <a className="xc-button xc-secondary" href="/changelog?changes=1">{accountMessage('uiReadAllChangesSince',"Read all changes since")} {previous}</a>
    </div>}
    {changesOnly&&!unseen.length&&<p>{accountMessage('uiYouReOnTheLatestVersion',"You’re on the latest version.")} <a href="/changelog">{accountMessage('uiViewAllVersions',"View all versions")}</a></p>}
    {changesOnly?unseen.map(release=><FullRelease key={releaseId(release)} release={release} showArchiveLink={false}/>):releaseHistory.map(release=><article className="xc-card xc-pad xc-release-entry" key={releaseId(release)}>
    <h2>{release.version} · {releaseText(release.title)}</h2>
    <p>{releaseText(releaseStatus(release))} · <time dateTime={release.date}>{release.date}</time></p>
    <Rows rows={releaseOverview(release)}/>
    <a href={'/changelog/'+releaseId(release)}>{accountMessage('uiFullChangelog',"Full changelog")}</a>
  </article>)}</div>;
}

export function FullRelease({release,showArchiveLink=true}:{release:Release;showArchiveLink?:boolean}){
  return <article className="xc-card xc-pad xc-release-entry">
    {showArchiveLink&&<a href="/changelog?from=settings">{accountMessage('shVersionHistory',"Version history")}</a>}
    <h1>{release.version} · {releaseText(release.title)}</h1>
    <p>{releaseText(releaseStatus(release))} · <time dateTime={release.date}>{release.date}</time></p>
    <Rows rows={release.features}/>
    {release.fixes.length>0&&<><h2>{accountMessage('uiFixesImprovements',"Fixes & Improvements")}</h2><ul>{release.fixes.map(fix=><li key={fix}>{releaseText(fix)}</li>)}</ul></>}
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
    <h3>{accountMessage('uiDeveloperNotesFor',"Developer notes for")} {version}</h3>
    <p>{accountMessage('uiDeveloperHistoryHint',"Source commits, summaries and identifiers for this version.")}</p>
    <p>{accountMessage('uiRecordedSourceRevision',"Recorded source revision")} <code>{output.revision}</code> <button className="xc-icon-link" aria-label={accountMessage('uiCopySourceRevision',"Copy source revision")} onClick={()=>void copy(output.revision)}><Copy size={16}/></button></p>
    <span ref={status} role="status"/>
    {output.commits.map(commit=><article key={commit.id} className="xc-card xc-pad">
      <strong>{commit.title}</strong><p>{commit.detail}</p>
      <code>{commit.id}</code> <button className="xc-icon-link" aria-label={formatAccountMessage('uiCopyCommitHash',{id:commit.id.slice(0,7)})} onClick={()=>void copy(commit.id)}><Copy size={16}/></button>
    </article>)}
  </section>;
}

export default function ReleaseNotes({rows,previous,close,openFull}:{rows:string[][];previous:string|null;close:()=>void;openFull:()=>void}){
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{dialog.current?.showModal();},[]);
  const coverage=announcementCoverage(previous,rows);
  return <dialog ref={dialog} className="xc-intro xc-release-dialog" aria-labelledby="release-heading" onCancel={event=>{event.preventDefault();close();}}>
    <header className="xc-release-header">
      <img className="xc-intro-logo" src="/assets/branding/xcenter-id-icon.svg" alt=""/>
      <h2 id="release-heading">{accountMessage('uiWhatSNewIn',"What’s new in")} {currentRelease.version}</h2>
      <button type="button" className="xc-close" aria-label={accountMessage('uiCloseReleaseNotes',"Close release notes")} onClick={close}><X size={20}/></button>
    </header>
    <div className="xc-whats-new-layout" role="region" aria-labelledby="release-heading" tabIndex={0}>
      <section className="xc-whats-new-highlights" aria-labelledby="release-full-heading">
        <h3 id="release-full-heading">{coverage.complete?accountMessage('uiFullChangelog',"Full changelog"):accountMessage('uiHighlights',"Highlights")}</h3>
        <Rows rows={rows}/>
        {!coverage.complete&&<p className="xc-release-more">{coverage.remaining===1?accountMessage('uiOneReleaseChange',"1 more change is in the full changelog."):formatAccountMessage('uiMoreReleaseChanges',{count:coverage.remaining})}</p>}
      </section>
      <aside className="xc-whats-new-summary" aria-label={accountMessage('uiSummaryChangelog',"On-device summary")}>
        <h3><Sparkles size={17} aria-hidden="true"/> {accountMessage('uiSummaryChangelog',"On-device summary")}</h3>
        <ReleaseSummary compact previous={previous} releases={releasesSince(previous)}/>
      </aside>
    </div>
    <div className="xc-actions"><button type="button" className="xc-button xc-secondary" onClick={openFull}>{accountMessage('uiReadAllChanges',"Read all changes")}</button>
      <button type="button" className="xc-button xc-primary" onClick={close}>{accountMessage('naDone',"Done")}</button></div>
  </dialog>;
}
