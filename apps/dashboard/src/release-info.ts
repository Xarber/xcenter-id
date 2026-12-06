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

export function releaseAnnouncement(previous:string|null){
  if(previous===currentRelease.version)return [];
  const previousIndex=releaseHistory.findIndex(release=>release.version===previous);
  if(previousIndex<1)return releaseOverview(currentRelease);
  const unseen=releaseHistory.slice(0,previousIndex);
  const features=unseen.flatMap(release=>release.features);
  return features.length ? features.slice(0,3) : releaseOverview(currentRelease);
}
