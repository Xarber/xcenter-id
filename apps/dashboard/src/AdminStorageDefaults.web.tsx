import {accountMessage,formatAccountMessage,localizedProblem} from './account-locale';
import Skeleton from './Skeleton.web';
import {useEffect,useState} from 'react';
import {Database} from 'lucide-react';
import {api} from './web-account';
import {formatBytes} from './storage-summary';

const limits=()=>[['admin/storage-defaults',accountMessage('fiAccountStorage',"Account storage")],['admin/service-storage-defaults',accountMessage('uiAppServiceStorageLabel',"App service storage")]] as const;
function DefaultEditor({route,label}:{route:string;label:string}){
  const [current,setCurrent]=useState<number|null>(null);
  const [amount,setAmount]=useState('');
  const [unit,setUnit]=useState(2);
  const [scope,setScope]=useState('');
  const [status,setStatus]=useState('');
  const [busy,setBusy]=useState(false);
  useEffect(()=>{void api(route).then(value=>{setCurrent(value.capacity);setAmount(String(value.capacity/1024**2));}).catch(error=>setStatus(localizedProblem(error.message)));},[route]);
  return <form className="xc-stack" onSubmit={event=>{
    event.preventDefault();setBusy(true);
    void api(route,{capacity:Math.round(Number(amount)*1024**unit),scope}).then(value=>{setCurrent(value.capacity);setScope('');setStatus(accountMessage('uiDefaultSaved',"Default saved."));})
      .catch(error=>setStatus(localizedProblem(error.message))).finally(()=>setBusy(false));
  }}>
    <h3>{label}</h3>
    {current===null&&!status&&<Skeleton card={false} count={2} label={formatAccountMessage('uiLoadingName',{name:label})}/>}
    {current!==null&&<><p>{accountMessage('uiCurrentDefault',"Current default:")} {formatBytes(current)}</p>
    <div className="xc-actions"><label>{accountMessage('uiNewDefault',"New default")}<input type="number" step="any" min="0.001" required value={amount} onChange={event=>setAmount(event.target.value)}/></label>
    <label>{accountMessage('auUnit',"Unit")}<select value={unit} onChange={event=>setUnit(Number(event.target.value))}>{['MB','GB','TB'].map((value,index)=><option key={value} value={index+2}>{value}</option>)}</select></label></div>
    <label>{accountMessage('uiApplyTo',"Apply to")}<select required value={scope} onChange={event=>setScope(event.target.value)}>
      <option value="">{accountMessage('uiChooseWhoReceivesThisDefault',"Choose who receives this default")}</option><option value="new">{accountMessage('uiNewOnly',"New only")}</option><option value="inherited">{accountMessage('uiNewAndExistingWithoutACustomLimit',"New and existing without a custom limit")}</option>
    </select></label>
    <button className="xc-button xc-primary xc-self-start" disabled={busy||!scope}>{accountMessage('uiSaveDefault',"Save default")}</button></>}
    {status&&<p role="status">{status}</p>}
  </form>;
}
export default function AdminStorageDefaults(){
  return <section className="xc-card xc-pad xc-stack"><div className="xc-row-head"><Database size={21}/><h2>{accountMessage('uiStorageDefaults',"Storage defaults")}</h2></div>
    <p>{accountMessage('uiPreserveCustomLimits',"Custom limits stay in effect until you reset the account or app to the default. Lowering a limit keeps existing data and limits future growth.")}</p>
    {limits().map(([route,label])=><DefaultEditor key={route} route={route} label={label}/>)}
  </section>;
}
