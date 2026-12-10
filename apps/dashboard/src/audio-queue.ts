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
