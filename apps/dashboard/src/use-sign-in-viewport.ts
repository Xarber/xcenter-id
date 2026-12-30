// SPDX-License-Identifier: AGPL-3.0-only
import {useCallback,useEffect,useRef,type ComponentRef} from 'react';
import {Keyboard,type Pressable,type ScrollView,type NativeSyntheticEvent,type NativeScrollEvent} from 'react-native';

// The keyboard normally reveals just the input. Make room for the submit
// button underneath too, including a wrapped label at accessibility sizes.
export function useSignInViewport(active:boolean,reducedMotion:boolean){
  const scroll=useRef<ComponentRef<typeof ScrollView>>(null);
  const submit=useRef<ComponentRef<typeof Pressable>>(null);
  const offset=useRef(0);
  const frame=useRef<number|undefined>(undefined);
  const measure=useCallback(()=>{
    if(!Keyboard.isVisible()||frame.current!==undefined)return;
    frame.current=requestAnimationFrame(()=>{
      frame.current=undefined;
      const current=submit.current;
      current?.measureInWindow((_x,y,_width,height)=>{
        const keyboard=Keyboard.metrics();
        if(!keyboard||submit.current!==current||height<=0)return;
        const delta=y+height+12-keyboard.screenY;
        if(delta>1)scroll.current?.scrollTo({y:offset.current+delta,animated:!reducedMotion});
      });
    });
  },[reducedMotion]);
  useEffect(()=>{
    if(!active)return;
    offset.current=0;
    const show=Keyboard.addListener('keyboardDidShow',measure);
    return ()=>{
      show.remove();
      if(frame.current!==undefined)cancelAnimationFrame(frame.current);
      frame.current=undefined;
    };
  },[active,measure]);
  const onScroll=useCallback((event:NativeSyntheticEvent<NativeScrollEvent>)=>{
    offset.current=event.nativeEvent.contentOffset.y;
  },[]);
  return {submit,viewport:active?{ref:scroll,onScroll,onLayout:measure,onContentSizeChange:measure,scrollEventThrottle:16}:undefined};
}
