import {accountMessage,localizedProblem} from './account-locale';
import Skeleton from './Skeleton.web';
import TrustBadges from './TrustBadges.web';
import { BadgeCheck, Code2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { developerApi, type DeveloperIdentity } from './developer-web';

export default function DeveloperIdentityPanel(){
  const [name,setName]=useState('');
  const [githubProfile,setGitHubProfile]=useState('');
  const [profile,setProfile]=useState<DeveloperIdentity|null>(null);
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
  useEffect(()=>{
    void developerApi('profile').then(result=>{setProfile(result);setName(result.name);setGitHubProfile(result.githubProfile??'');}).catch(error=>setNotice(localizedProblem(error.message)));
  },[]);
  const losesVerification=profile?.status==='verified'&&(profile.name!==name.trim()||(profile.githubProfile??'')!==githubProfile.trim().replace(/\/$/,'').toLowerCase());
  function save(requestVerification=false){
    setBusy(true);setNotice('');
    void developerApi('profile',{name,githubProfile,requestVerification}).then(result=>{
      setProfile(result);setName(result.name);setGitHubProfile(result.githubProfile??'');
      setNotice(requestVerification?accountMessage('dpVerificationRequested',"Verification request submitted."):losesVerification?accountMessage('uiDeveloperReverify',"Developer profile saved. Request verification again."):accountMessage('dpDeveloperSaved',"Developer profile saved."));
    }).catch(error=>setNotice(localizedProblem(error.message))).finally(()=>setBusy(false));
  }
  if(!profile&&!notice)return <Skeleton kind="detail" label={accountMessage('uiLoadingDeveloperProfile',"Loading developer profile")}/>;
  return <section className="xc-card xc-pad" id="developer-profile">
    <div className="xc-row-head"><span className="xc-symbol xc-lavender"><Code2 size={20}/></span>
      <div><h2>{accountMessage('dpDeveloperProfile',"Developer profile")}</h2><p>{accountMessage('uiDeveloperNameHint',"Your developer name appears on the linking screen for all your apps.")}</p></div>
    </div>
    <TrustBadges kind="developer" verified={profile?.status==='verified'}/>
    {profile?.status==='requested'&&<p className="xc-pill">{accountMessage('dpVerificationReview',"Verification in review")}</p>}
    {losesVerification&&<p role="status">{accountMessage('dpBadgeWarning',"Changing your developer name or GitHub profile removes the verified developer badge. You’ll need to request verification again.")}</p>}
    {profile?.githubProfile&&<p><a href={profile.githubProfile} target="_blank" rel="noreferrer">{accountMessage('dpViewGithub',"View GitHub profile")}</a></p>}
    <form className="xc-inline-form" onSubmit={event=>{event.preventDefault();save();}}>
      <label>{accountMessage('dpDisplayName',"Developer display name")}<input value={name} onChange={event=>setName(event.target.value)} maxLength={80} required/></label>
      <label>{accountMessage('dpGithubUrl',"GitHub profile URL")}<input type="url" value={githubProfile} onChange={event=>setGitHubProfile(event.target.value)} placeholder="https://github.com/username" maxLength={80}/></label>
      <button className="xc-button xc-primary" disabled={busy||!profile||!name.trim()}>{accountMessage('dpSaveDeveloper',"Save developer profile")}</button>
      {profile?.status==='unverified'&&<button type="button" className="xc-button xc-secondary" disabled={busy||!name.trim()}
        onClick={()=>save(true)}><BadgeCheck size={16}/> {accountMessage('dpRequestVerification',"Request verification")}</button>}
    </form>
    {notice&&<p role="status">{notice}</p>}
  </section>;
}
