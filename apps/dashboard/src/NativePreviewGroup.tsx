// SPDX-License-Identifier: AGPL-3.0-only
import {createContext,useContext,useLayoutEffect,useRef,useState,type ComponentRef,type ReactNode} from 'react';
import {Pressable,View,useWindowDimensions,type PressableProps,type ViewProps} from 'react-native';
import {previewWindow} from './preview-window';

export const FileScrollListeners=createContext<Set<()=>void>|null>(null);
const Group=createContext<ReturnType<typeof previewWindow>|null>(null);
const Visible=createContext(true);

export function NativePreviewGroup({children,...props}:ViewProps){
  const scroll=useContext(FileScrollListeners);
  const ref=useRef<ComponentRef<typeof View>>(null);
  const [window]=useState(previewWindow);
  const {height,width}=useWindowDimensions();
  useLayoutEffect(()=>{
    if(!scroll)return;
    let mounted=true,frame:number|undefined,issued=0,applied=0;
    function request(){
      if(frame!==undefined)return;
      frame=requestAnimationFrame(()=>{
        frame=undefined;
        const id=++issued;
        ref.current?.measureInWindow((_left,top,w)=>{
          if(!mounted||id<applied||!w)return;
          applied=id;
          window.show(top,height);
        });
      });
    }
    scroll.add(request);
    request();
    return ()=>{
      mounted=false;
      scroll.delete(request);
      if(frame!==undefined)cancelAnimationFrame(frame);
    };
  },[scroll,window,width,height]);
  return <Group.Provider value={scroll?window:null}>
    <View {...props} ref={ref} collapsable={false} onLayout={()=>scroll?.forEach(request=>request())}>{children}</View>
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
