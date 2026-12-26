import {accountMessage,localizedProblem} from './account-locale';
import {useEffect,useState} from 'react';import {api} from './web-account';
export default function PublicProfile(){
 const [fields,setFields]=useState<string[]>([]),[status,setStatus]=useState('');
 useEffect(()=>{void api('profile/visibility').then(result=>setFields(result.fields)).catch(e=>setStatus(localizedProblem(e.message)));},[]);
 return <section className="xc-card xc-pad xc-stack"><h2>{accountMessage('uiPublicProfile',"Public profile")}</h2><p>{accountMessage('uiPublicPrivacyHint',"Choose what anyone can read without signing in. Email addresses and birthday always remain private.")}</p>
 {['username','givenName','surname','picture'].map(field=><label key={field}><input type="checkbox" checked={fields.includes(field)} onChange={e=>setFields(old=>field==='username'?(e.target.checked?['username']:[]):e.target.checked?[...new Set(['username',...old,field])]:old.filter(x=>x!==field))}/>{field==='givenName'?accountMessage('nfGivenName',"Given name"):field==='surname'?accountMessage('nfSurname',"Surname"):field==='picture'?accountMessage('uiProfilePicture',"Profile picture"):accountMessage('uiEnablePublicProfileUsername',"Enable public profile (username)")}</label>)}
 <button className="xc-button xc-primary" onClick={()=>void api('profile/visibility',{fields:fields.length?[...new Set(['username',...fields])]:[]}).then(()=>setStatus(accountMessage('uiPublicProfileUpdated',"Public profile updated."))).catch(e=>setStatus(localizedProblem(e.message)))}>{accountMessage('uiSaveVisibility',"Save visibility")}</button>{status&&<p role="status">{status}</p>}</section>;
}
