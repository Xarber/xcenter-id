import releases from './release-history.json';
import {Platform} from 'react-native';

export const releaseHistory=releases.filter(release=>Platform.OS==='web'?!release.nativeOnly:!release.webOnly);
export const currentRelease=releaseHistory[0];
export const seenReleaseKey='authnjs.dashboard.lastRelease';
export const onboardingKey='authnjs.dashboard.onboarding.v1';
export const enteredKey='authnjs.dashboard.entered';
export type Release=typeof currentRelease;

export function releaseId(release:Release){
  return release.legacy?'authnjs-'+release.version:release.version;
}

export function releaseByVersion(version:string){
  return releaseHistory.find(release=>releaseId(release)===version);
}

export function releaseStatus(release:Release){
  return release.status;
}

export function releaseOverview(release:Release){
  const features=release.features.slice(0,3);
  if(features.length<3&&release.fixes.length){
    features.push(['shield','Fixes & Improvements',release.fixes[0]]);
  }
  return features;
}

export const releaseBaselineKey='authnjs.dashboard.releaseBaseline';

export function savedReleaseBaseline(seen:string|null,snapshot:string|null){
  if(seen!==currentRelease.version)return seen;
  try{
    const value=JSON.parse(snapshot??'null');
    if(value?.version===currentRelease.version&&
      (value.previous===null||typeof value.previous==='string'))return value.previous as string|null;
  }catch{}
  return seen;
}

export function releaseBaselineSnapshot(previous:string|null){
  return JSON.stringify({version:currentRelease.version,previous});
}

export function releasesSince(previous:string|null){
  if(previous===currentRelease.version)return [];
  const current=releases.indexOf(currentRelease);
  const baseline=releases.findIndex(release=>!release.legacy&&release.version===previous);
  if(baseline<=current)return [currentRelease];
  return releases.slice(current,baseline).filter(release=>releaseHistory.includes(release));
}

// Each overview row represents one feature or one fix. Count everything
// visible in the full notes, including releases containing only fixes.
export function announcementCoverage(previous:string|null,rows:readonly (readonly string[])[]){
  const total=releasesSince(previous).reduce((sum,release)=>sum+release.features.length+release.fixes.length,0);
  const remaining=Math.max(0,total-rows.length);
  return {complete:remaining===0,remaining};
}

export function releaseAnnouncement(previous:string|null){
  const unseen=releasesSince(previous);
  if(unseen.length<=1)return unseen.flatMap(releaseOverview);
  // Give skipped versions a chance to appear even when the most recent
  // release has three new features of its own.
  const highlights=unseen.flatMap(release=>release.features.slice(0,1));
  if(!highlights.length)return releaseOverview(currentRelease);
  return highlights.concat(unseen.flatMap(release=>release.features.slice(1))).slice(0,3);
}
