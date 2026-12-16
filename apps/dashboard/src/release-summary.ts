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

export function summaryInput(releases:readonly SummaryRelease[]){
  return summarizeReleaseRange(releases).map(r=>[r.version,...r.features,...r.fixes].join(' · ')).join('\n');
}
export function oneLine(value:string){
  const line=value.replace(/^[\s*•-]+/,'').replace(/\s+/g,' ').trim();
  return line.length<=180?line:line.slice(0,177).replace(/\s+\S*$/,'')+'…';
}
export function releaseHighlight(releases:readonly SummaryRelease[]){
  const rows=summarizeReleaseRange(releases);
  const titles=[...new Set(rows.flatMap(r=>r.features.slice(0,1)).concat(rows.flatMap(r=>r.features.slice(1))))];
  return oneLine(titles.slice(0,3).join(' · ')||rows[0]?.fixes[0]||'');
}
