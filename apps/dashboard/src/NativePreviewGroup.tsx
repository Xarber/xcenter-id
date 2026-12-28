// SPDX-License-Identifier: AGPL-3.0-only
import {createContext,useContext,useLayoutEffect,useRef,useState,type ComponentRef,type ReactNode} from 'react';
import {Pressable,View,useWindowDimensions,type PressableProps,type ViewProps,type ScrollView} from 'react-native';
import {previewWindow} from './preview-window';

export const FileScrollListeners=createContext<{
  listeners:Set<()=>void>;
  content:()=>ReturnType<ComponentRef<typeof ScrollView>['getInnerViewRef']>;
  offset:number;
}|null>(null);
const Group=createContext<ReturnType<typeof previewWindow>|null>(null);
const Visible=createContext(true);

export function NativePreviewGroup({children,onLayout,...props}:ViewProps){
  const scroll=useContext(FileScrollListeners);
  const ref=useRef<ComponentRef<typeof View>>(null);
  const [window]=useState(previewWindow);
  const {height,width}=useWindowDimensions();
  useLayoutEffect(()=>{
    if(!scroll)return;
    let mounted=true,frame:number|undefined,issued=0,applied=0;
    // A native push can leave measureInWindow one whole screen too low.
    // Stay in scroll content coordinates through pushes and tab restores.
    function request(){
      if(frame!==undefined)return;
      frame=requestAnimationFrame(()=>{
        frame=undefined;
        const id=++issued;
        const apply=(_left:number,top:number,w:number)=>{
          if(!mounted||id<applied||!w)return;
          applied=id;
          window.show(top,height);
        };
        const target=scroll?.content();
        const fallback=()=>ref.current?.measureInWindow(apply);
        if(!target)return fallback();
        ref.current?.measureLayout(target,(left,y,w)=>apply(left,y-(scroll?.offset??0),w),fallback);
      });
    }
    scroll.listeners.add(request);
    request();
    return ()=>{
      mounted=false;
      scroll.listeners.delete(request);
      if(frame!==undefined)cancelAnimationFrame(frame);
    };
  },[scroll,window,width,height]);
  return <Group.Provider value={scroll?window:null}>
    <View {...props} ref={ref} collapsable={false} onLayout={event=>{onLayout?.(event);scroll?.listeners.forEach(request=>request());}}>{children}</View>
  </Group.Provider>;
}

export function NativePreviewButton({children,onLayout,...props}:Omit<PressableProps,'children'>&{children:ReactNode}){
  const window=useContext(Group);
  const [near,setNear]=useState(!window);
  const [row,setRow]=useState<{y:number;height:number}>();
  useLayoutEffect(()=>{
    if(window&&row)return window.watch(row.y,row.height,setNear);
  },[row,window]);
  return <Pressable {...props} onLayout={event=>{
    onLayout?.(event);
    if(!window)return;
    const {y,height}=event.nativeEvent.layout;
    setRow(old=>old?.y===y&&old.height===height?old:{y,height});
  }}>
    <Visible.Provider value={!window||near}>{children}</Visible.Provider>
  </Pressable>;
}

export function NearScreen({children}: {children:ReactNode}){
  return useContext(Visible)?<>{children}</>:null;
}
