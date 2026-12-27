import {accountLocale,accountMessage,releaseText} from './account-locale.ts';

type SummaryRelease={
  version:string;
  title:string;
  features:readonly (readonly string[])[];
  fixes:readonly string[];
};

// Use authored release notes as the source on every platform, including
// devices without an installed model. Retain the full notes separately.
export function summarizeReleaseRange(releases:readonly SummaryRelease[]){
  return releases.flatMap(release=>{
    const features=[...new Set(release.features.map(([,title])=>title?.trim()).filter(Boolean))];
    const fixes=[...new Set(release.fixes.map(fix=>fix.trim()).filter(Boolean))];
    if(!features.length&&!fixes.length)return [];
    return [{version:release.version,title:release.title,
      features,fixes:fixes.map(fix=>fix.replace(/\.\s+.+$/s,'.'))}];
  });
}

export function summaryInput(releases:readonly SummaryRelease[],locale=accountLocale()){
  const local=(text:string)=>releaseText(text,locale);
  return releases.map(r=>[r.version,...r.features.map(([,title,detail])=>[title,detail].filter(Boolean).map(local).join(' — ')),...r.fixes.map(local)].join('\n')).join('\n\n');
}
export function oneLine(value:string){
  const line=value.replace(/^[\s*•-]+/,'').replace(/\s+/g,' ').trim();
  return line.length<=180?line:line.slice(0,177).replace(/\s+\S*$/,'')+'…';
}
export function releaseHighlight(releases:readonly SummaryRelease[],locale=accountLocale()){
  const rows=summarizeReleaseRange(releases);
  // A single short sentence also covers the intermediate build when users
  // jump from the last production version. Model input still spans every release.
  if(rows[0]?.version==='1.15.2')return accountMessage(rows.length>1?'uiRelease152Both':'uiRelease152Short','',locale);
  if(rows[0]?.version==='1.15.1')return accountMessage(rows.some(row=>row.version==='1.15.0')?'uiRelease151Both':'uiRelease151Short','',locale);
  if(rows[0]?.version==='1.15.0'){
    const key=rows.some(row=>row.version==='1.14.0')?'uiRelease15Both':'uiRelease15Short';
    return accountMessage(key,'',locale);
  }
  if(rows[0]?.version==='1.14.0'){
    const key=rows.some(row=>row.version==='1.13.0')?'uiRelease14Both':'uiRelease14Short';
    return accountMessage(key,'',locale);
  }
  if(rows[0]?.version==='1.13.0')return accountMessage('uiRelease13Short','',locale);
  const titles=[...new Set(rows.flatMap(r=>r.features.slice(0,1)).concat(rows.flatMap(r=>r.features.slice(1))))];
  const phrasing:Record<string,string>={
    'All your items on one map':'see your items on one map',
    'Plan your calendar':'schedule repeating events',
    'Keep contacts together':'link contacts to friends',
    'Internet Accounts':'use one app password for mail, calendars and contacts',
    'Open your dashboard offline':'browse saved data offline',
    'Read a summary of your updates':'catch up on skipped updates with summaries',
    'Files offline':'keep files on your device',
    'Share several files from iOS':'share several files at once from iOS',
    'Summaries across updates':'catch up on skipped updates',
  };
  if(!titles.length)return oneLine(rows[0]?.fixes[0]||'');
  const phrases=titles.slice(0,3).map(title=>phrasing[title]??'explore '+title);
  const last=phrases.pop()!;
  const sentence=phrases.length?phrases.join(', ')+(phrases.length>1?', and ':' and ')+last:last;
  return oneLine('You can now '+sentence.replace(/[.!?]+$/,'')+'.');
}

export function summaryBatches(input:string){
  const batches:string[]=[];
  let rest=input;
  while(rest.length>4500){
    let split=rest.lastIndexOf('\n',4499)+1;
    if(split<1)split=rest.lastIndexOf(' ',4499)+1;
    if(split<1)split=/[\uD800-\uDBFF]/.test(rest[4499])?4499:4500;
    batches.push(rest.slice(0,split));
    rest=rest.slice(split);
  }
  if(rest)batches.push(rest);
  return batches;
}
