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
