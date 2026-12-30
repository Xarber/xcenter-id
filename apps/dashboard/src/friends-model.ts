export type Friend = {id:string;avatar?:string|null; username:string; verified?:boolean; admin?:boolean;contactLinkKey?:string};
export type SharedFile = {id:string;name:string;size:number;from?:string;to?:string};

export type SavedPlace = {label:string;latitude:number;longitude:number};
export type ShareablePlace = {id:string;value:SavedPlace};
export type FriendRecordIndex = {
  sources:{id:string;name:string}[];
  incoming:{id:string;username:string;value:SavedPlace}[];
  outgoing:{id:string;username:string;value:SavedPlace}[];
};
export const placeLabel = ({label,latitude,longitude}:SavedPlace) =>
  label+' · '+latitude.toLocaleString()+'°, '+longitude.toLocaleString()+'°';

type People={friends:Friend[];requests?:Friend[]};
type Shares={incoming:SharedFile[];outgoing:SharedFile[]};
const present=<T>(value:T[]|undefined):value is T[]=>Array.isArray(value)&&value.every(item=>!!item&&typeof item==='object');

// A partial cache or a server with fewer features must never turn missing
// data into "no files" or fail the whole Friends screen.
export function friendView(people?:People,shares?:Shares,records?:FriendRecordIndex){
  const person=(f:Friend)=>typeof f.id==='string'&&typeof f.username==='string';
  const file=(f:SharedFile)=>typeof f.id==='string'&&typeof f.name==='string';
  const place=(r:FriendRecordIndex['incoming'][number])=>person(r)&&typeof r.value?.label==='string'&&
    Number.isFinite(r.value?.latitude)&&Number.isFinite(r.value?.longitude);
  const valid=present(people?.friends)&&people.friends.every(person)&&
    (people.requests===undefined||present(people.requests)&&people.requests.every(person));
  const shared=present(shares?.incoming)&&shares.incoming.every(file)&&present(shares?.outgoing)&&shares.outgoing.every(file);
  const apps=present(records?.sources)&&records.sources.every(s=>typeof s.id==='string'&&typeof s.name==='string')&&
    present(records.incoming)&&records.incoming.every(place)&&present(records.outgoing)&&records.outgoing.every(place);
  return {friends:valid?people!.friends:[],requests:valid?people!.requests??[]:[],
    incoming:shared?shares!.incoming:[],outgoing:shared?shares!.outgoing:[],
    records:apps?records:undefined,shared,incomplete:!valid||!shared||!apps};
}

export function searchFriends(friends:Friend[],query:string){
  const key=query.trim().replace(/^@/,'').toLowerCase();
  return key?friends.filter(f=>f.username?.toLowerCase().includes(key)):friends;
}

export async function readFriendDirectory(read:(path:string)=>Promise<any>){
  // One unavailable section shouldn't hide the others. Never downgrade a
  // session or permission failure to a partial result.
  const section=async(path:string)=>{
    try{return await read(path);}
    catch(error){
      const {status,name}=error as {status?:number;name?:string}??{};
      if(name==='AbortError'||status===401||status===403)throw error;
      return undefined;
    }
  };
  const [people,files,records]=await Promise.all(['friends','files/shared','friends/records'].map(section));
  return friendView(people,files,records);
}
