// SPDX-License-Identifier: AGPL-3.0-only
import {useMemo,useState} from 'react';
import {type Friend,searchFriends} from './friends-model';
import {useListPage} from './list-page';

export function useFriendList(friends:Friend[]){
  const [query,change]=useState('');
  // A refresh may shrink the list below the search threshold. In that case
  // keep search available until cleared, so its filter can never be hidden.
  const searchable=friends.length>10||!!query;
  const matches=useMemo(()=>searchFriends(friends,query),[friends,query]);
  const pages=useListPage(matches.length,query);
  return {query,change,pages,searchable,visible:matches.slice(pages.start,pages.end)};
}
