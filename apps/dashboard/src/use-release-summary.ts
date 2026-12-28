// SPDX-License-Identifier: AGPL-3.0-only
import {useEffect,useMemo,useState} from 'react';
import {accountLocale} from './account-locale';
import {generateSummary,summaryPlan,type SummaryOutcome,type SummaryCache,type OpenSummarySession} from './release-summary';
import type {Release} from './release-info';

type Result = SummaryOutcome|{status:'busy';done:number}|{status:'idle'};

export function useReleaseSummary(releases:Release[],enabled:boolean,open:OpenSummarySession,cache:SummaryCache){
  const locale=accountLocale();
  const key=releases.map(r=>r.version).join(',');
  // The release archive is an immutable build input. Slice operations in
  // parents return fresh arrays even when the same releases are visible.
  const plan=useMemo(()=>summaryPlan(releases,locale),[locale,key]);
  const [attempt,setAttempt]=useState(0);
  const [state,setState]=useState<{plan:typeof plan;value:Result}|null>(null);
  useEffect(()=>{
    if(!enabled||!plan.parts.length){setState(null);return;}
    const task=new AbortController();
    const update=(value:Result)=>{if(!task.signal.aborted)setState({plan,value});};
    update({status:'busy',done:0});
    void generateSummary(plan,open,cache,task.signal,done=>update({status:'busy',done})).then(update);
    return ()=>task.abort();
  },[enabled,plan,attempt,open,cache]);
  const result:Result=state?.plan===plan?state.value:enabled?{status:'busy',done:0}:{status:'idle'};
  return {result,total:plan.parts.length,retry:()=>setAttempt(value=>value+1)};
}
