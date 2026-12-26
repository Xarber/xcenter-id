// SPDX-License-Identifier: AGPL-3.0-only
// The built-in clients consume a cancellation only for their own pending
// browser attempt. An error is never a successful sign-in or a return URL.
export function appSignInResult(query,flow,issuer){
  if(!flow||flow.expires<=Date.now()||query.getAll('state').length!==1||
      query.get('state')!==flow.state||query.getAll('iss').length>1||
      (query.has('iss')&&query.get('iss')!==issuer))return 'invalid';
  if(!query.has('error'))return 'continue';
  if(query.getAll('error').length!==1||query.getAll('error_description').length>1||query.has('code')||query.has('id_token')||
      query.has('access_token'))return 'invalid';
  return query.get('error')==='access_denied'&&
    (!query.has('error_description')||query.get('error_description')==='The user declined.')?'canceled':'failed';
}
