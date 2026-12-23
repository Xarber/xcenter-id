// SPDX-License-Identifier: AGPL-3.0-only
export default function EventTime({label,value,change,ink,dateOnly=false}:{dateOnly?:boolean;label:string;value:Date;change:(next:Date)=>void;ink:string}){
  const local=new Date(+value-value.getTimezoneOffset()*60000).toISOString().slice(0,dateOnly?10:16);
  return <label style={{display:'flex',flexWrap:'wrap',alignItems:'center',justifyContent:'space-between',gap:8,color:ink}}>
    {label}
    <input aria-label={label} type={dateOnly?'date':'datetime-local'} value={local} style={{width:'auto',maxWidth:'100%'}} onChange={event=>{
      const next=new Date(event.target.value+(dateOnly?'T12:00:00':''));
      if(Number.isFinite(+next))change(next);
    }}/>
  </label>;
}
