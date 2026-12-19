export type ActivityEvent = {
  id:number;
  kind:'sign-in'|'email-signin-lock'|'email-signin-unlock'|'linked'|'permissions'|'unlinked'|'app-sign-out';
  subject:string|null;
  created:number;
  detail:null|{added?:string[];removed?:string[];sharedData?:boolean};
};

export const activityTitle:Record<ActivityEvent['kind'],string>={
  'sign-in':'Signed in',
  'email-signin-lock':'Account locked after incorrect email codes',
  'email-signin-unlock':'Account unlocked with a passkey',
  linked:'App linked',
  permissions:'App permissions changed',
  unlinked:'App unlinked',
  'app-sign-out':'Signed out of connected apps',
};

const permissions:Record<string,string>={
  openid:'Account ID',profile:'Profile',email:'Email address',age_range:'Age range',
  friends:'Friends list',offline_access:'Stay signed in',app_data:'App storage',
  tracked_own:'Manage this app’s tracked items',tracked_read:'Read selected apps’ tracked items',
  tracked_write:'Update selected apps’ tracked items',tracked_read_all:'Read all tracked items',tracked_write_all:'Update all tracked items',
  files_read:'Read files',files_write:'Read and write files',shared_files_read:'Read shared files',
  account_overview:'Account overview',account_manage:'Account settings',
};

export function activitySummary({detail}:ActivityEvent){
  if(!detail)return '';
  const names=(scopes:string[])=>scopes.map(scope=>permissions[scope]??scope).join(', ');
  const added=detail.added??[], removed=detail.removed??[];
  return [
    added.length?'Granted '+names(added):'',
    removed.length?'Removed '+names(removed):'',
    detail.sharedData?'Cross-app data access changed':'',
  ].filter(Boolean).join(' · ');
}
