import {languages,type Preferences} from './preferences';
import {accountMessage} from './account-locale';
export default function PreferenceControls({value,change}:{value:Preferences;change:(value:Preferences)=>void}){
 return <section className="xc-card xc-pad xc-stack"><h2>{accountMessage('naAppearance','Appearance and language')}</h2>
 <label>{accountMessage('naLanguage','Language')}<select aria-label={accountMessage('naLanguage','Language')} value={value.language} onChange={e=>change({...value,language:e.target.value})}>{languages.map(([id,name])=><option key={id} value={id}>{id==='system'?accountMessage('naSystemLanguage','System language'):name}</option>)}</select></label>
 <label>{accountMessage('naTheme','Theme')}<select aria-label={accountMessage('naTheme','Theme')} value={value.theme} onChange={e=>change({...value,theme:e.target.value as Preferences['theme']})}><option value="system">{accountMessage('naFollowDevice','Follow device')}</option><option value="light">{accountMessage('naLight','Light')}</option><option value="dark">{accountMessage('naDark','Dark')}</option></select></label>
 <p>{accountMessage('naPrefsSaved','These preferences are saved on this device.')}</p></section>;
}
