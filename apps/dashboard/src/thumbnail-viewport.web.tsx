// SPDX-License-Identifier: AGPL-3.0-only
import {useEffect,useRef,useState,type ComponentProps} from 'react';
import LibraryThumbnail from './LibraryThumbnail';
import SavedThumbnail from './SavedThumbnail';

// One observer for both the page and nested scroll areas such as the filmstrip.
// The observer knows only element visibility, never account or file identity.
const watchers=new Map<Element,(near:boolean)=>void>();
let observer:IntersectionObserver|undefined;
export function useThumbnailFrame(immediate=false){
  const frame=useRef<HTMLSpanElement>(null);
  const [near,setNear]=useState(false);
  useEffect(()=>{
    const node=frame.current;
    if(immediate||!node||typeof IntersectionObserver==='undefined')return;
    observer??=new IntersectionObserver(entries=>{
      for(const entry of entries)watchers.get(entry.target)?.(entry.isIntersecting);
    },{rootMargin:'216px 144px'});
    watchers.set(node,setNear);
    observer.observe(node);
    return ()=>{
      watchers.delete(node);
      observer?.unobserve(node);
      if(!watchers.size){observer?.disconnect();observer=undefined;}
    };
  },[immediate]);
  return {frame,visible:immediate||near||typeof IntersectionObserver==='undefined'};
}

export default function VisibleLibraryThumbnail(props:ComponentProps<typeof LibraryThumbnail>){
  const {frame,visible}=useThumbnailFrame();
  return <span ref={frame} className="xc-library-thumbnail" aria-hidden="true">
    {visible&&(props.path?<LibraryThumbnail {...props}/>:props.children)}
  </span>;
}

export function VisibleSavedThumbnail(props:ComponentProps<typeof SavedThumbnail>){
  const {frame,visible}=useThumbnailFrame();
  return <span ref={frame} className={props.large?'xc-saved-photo-frame':'xc-library-thumbnail'} aria-hidden="true">
    {visible&&<SavedThumbnail {...props}/>}
  </span>;
}
