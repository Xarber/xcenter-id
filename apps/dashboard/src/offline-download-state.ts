type Download = {sha256:string;size:number;leaseExpiresAt:number};
type CurrentFile = {sha256?:string;size:number};

export function offlineDownloadState(download:Download|undefined,file:CurrentFile,now=Date.now()){
  if(!download)return 'missing';
  if(download.leaseExpiresAt<=now)return 'expired';
  if(download.size!==file.size||file.sha256&&download.sha256!==file.sha256)return 'stale';
  return 'downloaded';
}
