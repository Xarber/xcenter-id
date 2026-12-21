/**
 * The server-authorized listing defines the available
 * tracks. The opening library filter defines the queue.
 *
 * Never broaden a favorites-only queue automatically.
 */
export function authorizedPlaybackQueue<
  T extends {id:string;favorite?:boolean}
>(
  files:readonly T[],
  favoritesOnly:boolean
):T[]{
  return files.filter(
    item=>!favoritesOnly||item.favorite===true
  );
}

export type PlaybackRepeat = 'none' | 'all' | 'single';

export function shufflePlaybackQueue<T extends {id:string}>(
  tracks:readonly T[], currentId:string, random=Math.random
):T[]{
  const current=tracks.find(track=>track.id===currentId);
  const remaining=tracks.filter(track=>track!==current);
  for(let index=remaining.length-1;index>0;index--){
    const swap=Math.floor(random()*(index+1));
    [remaining[index],remaining[swap]]=[remaining[swap],remaining[index]];
  }
  return current?[current,...remaining]:remaining;
}

export function playbackStep(index:number,length:number,delta:number,
  repeat:PlaybackRepeat,automatic:boolean
):number|null{
  if(index<0||index>=length)return null;
  if(automatic&&repeat==='single')return index;
  const next=index+delta;
  if(next>=0&&next<length)return next;
  return repeat==='all'?((next%length)+length)%length:null;
}

export function reconcilePlaybackOrder<T extends {id:string}>(
  tracks:readonly T[], order:readonly string[]
):T[]{
  const available=new Map(tracks.map(track=>[track.id,track]));
  const retained=order.flatMap(id=>{
    const track=available.get(id);
    if(!track)return [];
    available.delete(id);
    return [track];
  });
  return [...retained,...available.values()];
}

export function nextPlaybackRepeat(repeat:PlaybackRepeat):PlaybackRepeat{
  return repeat==='none'?'all':repeat==='all'?'single':'none';
}

// A list snapshot alone is not playable. Match the downloaded bytes to the
// listing and keep the original order, including a favorites-only restriction.
export function playableCopies<T extends {id:string;sha256?:string;size:number}>(
  listing:readonly T[], saved:ReadonlyMap<string,{sha256:string;size:number;leaseExpiresAt:number}>, now=Date.now()
){
  return listing.filter(item=>{
    const copy=saved.get(item.id);
    return copy&&copy.leaseExpiresAt>now&&item.size===copy.size&&item.sha256===copy.sha256;
  });
}
