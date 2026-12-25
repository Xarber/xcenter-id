import {accountMessage} from './account-locale';
import {useEffect,useRef} from 'react';
import {Animated,Easing,Pressable,View} from 'react-native';
import {Ionicons} from '@expo/vector-icons';

function WaveBar({
  playing,
  color,
  height,
  period
}:{
  playing:boolean;
  color:string;
  height:number;
  period:number;
}){
  const scale=useRef(new Animated.Value(.55)).current;

  useEffect(()=>{
    scale.stopAnimation();
    scale.setValue(.55);

    if(!playing)return;

    const animation=Animated.loop(
      Animated.sequence([
        Animated.timing(scale,{
          toValue:1,
          duration:period,
          easing:Easing.inOut(Easing.sin),
          useNativeDriver:true,
          isInteraction:false
        }),
        Animated.timing(scale,{
          toValue:.3,
          duration:period,
          easing:Easing.inOut(Easing.sin),
          useNativeDriver:true,
          isInteraction:false
        })
      ])
    );

    animation.start();

    return ()=>animation.stop();
  },[playing,period,scale]);

  return <Animated.View style={{
    width:3,
    height,
    borderRadius:2,
    backgroundColor:color,
    transform:[{scaleY:scale}]
  }}/>;
}

export default function MusicIndicator({
  playing,
  reducedMotion,
  color,
  background,
  onPress
}:{
  playing:boolean;
  reducedMotion:boolean;
  color:string;
  background:string;
  onPress:()=>void;
}){
  return <Pressable
    accessibilityRole="button"
    accessibilityLabel={playing
      ?accountMessage('uiReturnToPlayingMusic',"Return to playing music")
      :accountMessage('uiReturnToPausedMusic',"Return to paused music")}
    onPress={onPress}
    hitSlop={6}
    style={{
      marginLeft:'auto',
      paddingHorizontal:10,
      minHeight:40,
      flexDirection:'row',
      alignItems:'center',
      gap:6,
      borderRadius:12,
      backgroundColor:background
    }}
  >
    <Ionicons
      name="musical-note-outline"
      color={color}
      size={19}
    />

    {playing?
      <View style={{
        flexDirection:'row',
        gap:2,
        alignItems:'center',
        height:20
      }}>
        {[12,20,16].map((height,index)=><WaveBar
          key={index}
          height={height}
          period={240+index*110}
          playing={!reducedMotion}
          color={color}
        />)}
      </View>:
      <Ionicons name="pause"
        color={color} size={15}/>}
  </Pressable>;
}
