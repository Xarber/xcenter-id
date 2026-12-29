// SPDX-License-Identifier: AGPL-3.0-only
import {createContext,useCallback,useContext,useEffect,useLayoutEffect,useRef,useState,type ComponentProps,type ComponentRef} from 'react';
import {Keyboard,Platform,ScrollView,TextInput} from 'react-native';

import {directoryShift} from './directory-clearance';

export function useCompactEditor(compact:boolean){
  const [editing,setEditing]=useState(false);
  useLayoutEffect(()=>{
    if(!compact)return;
    const update=()=>setEditing(Keyboard.isVisible());
    update();
    const show=Keyboard.addListener('keyboardDidShow',update);
    const hide=Keyboard.addListener('keyboardDidHide',update);
    return ()=>{show.remove();hide.remove();};
  },[compact]);
  return compact&&editing;
}

type Field=ComponentRef<typeof TextInput>;
const Reveal=createContext<((value:Field)=>void)|undefined>(undefined);

// iOS adjusts the scroll insets for the insertion point, which can still
// leave the rest of a multiline field underneath the keyboard.
export function DirectoryViewport({children,reducedMotion,active,...props}:ComponentProps<typeof ScrollView>&{
  reducedMotion?:boolean;active?:boolean;
}){
  const scroll=useRef<ComponentRef<typeof ScrollView>>(null);
  const position=useRef(0);
  const focused=useRef<Field|null>(null);
  const scheduled=useRef<number|undefined>(undefined);
  const reveal=useCallback((field:Field)=>{
    focused.current=field;
    if(!Keyboard.isVisible()||scheduled.current!==undefined)return;
    scheduled.current=requestAnimationFrame(()=>{
      scheduled.current=undefined;
      const input=focused.current;
      if(!input?.isFocused())return;
      input.measureInWindow((_x,y,_width,height)=>{
        scroll.current?.measureInWindow((_left,top,width,viewportHeight)=>{
          const kb=Keyboard.metrics();
          if(!kb||!input.isFocused()||focused.current!==input||kb.width<width*.8)return;
          // Both measurements include the stack's window origin. The scroll
          // view runs to the bottom edge behind the floating tabs, so work
          // in its coordinates and subtract only the docked keyboard height.
          const delta=directoryShift(viewportHeight-kb.height,y-top,height);
          if(Math.abs(delta)>1)scroll.current?.scrollTo({y:position.current+delta,animated:!reducedMotion});
        });
      });
    });
  },[reducedMotion]);
  const refresh=useCallback(()=>{if(focused.current)reveal(focused.current);},[reveal]);
  useEffect(()=>{
    if(!active)return;
    const show=Keyboard.addListener('keyboardDidShow',refresh);
    const resize=Keyboard.addListener('keyboardDidChangeFrame',refresh);
    return ()=>{
      show.remove();resize.remove();
      focused.current=null;
      if(scheduled.current!==undefined)cancelAnimationFrame(scheduled.current);
      scheduled.current=undefined;
    };
  },[active,refresh]);
  return <ScrollView {...props} ref={scroll} scrollEventThrottle={16} onLayout={refresh}
    onScroll={event=>{position.current=event.nativeEvent.contentOffset.y;}}>
    <Reveal.Provider value={active?reveal:undefined}>{children}</Reveal.Provider>
  </ScrollView>;
}

export function DirectoryInput(props:ComponentProps<typeof TextInput>){
  const input=useRef<Field>(null);
  const reveal=useContext(Reveal);
  if(!reveal)return <TextInput {...props}/>;
  return <TextInput {...props} ref={input}
    accessibilityLabel={Platform.OS==='ios'&&!props.value&&props.placeholder===props.accessibilityLabel
      ?undefined:props.accessibilityLabel}
    style={[props.style,props.multiline&&Platform.OS==='ios'&&{maxHeight:160}]}
    onLayout={event=>{
      props.onLayout?.(event);
      if(input.current?.isFocused())reveal(input.current);
    }}
    onFocus={event=>{
      props.onFocus?.(event);
      if(input.current)reveal(input.current);
    }}/>;
}
