// SPDX-License-Identifier: AGPL-3.0-only
// React diagnostics can print reconciliation keys. Only the local generation
// belongs in a key. The tab host owns all of its account-specific descendants.
type SessionView = {token:string|null;generation:number};
export const initialSessionView:SessionView={token:null,generation:0};

export function nextSessionView(current:SessionView,token:string|null):SessionView{
  return token===current.token?current:{token,generation:current.generation+1};
}
