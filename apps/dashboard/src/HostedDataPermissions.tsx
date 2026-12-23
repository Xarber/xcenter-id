import {useHostedPermissions} from './use-hosted-permissions';
import {Ionicons} from '@expo/vector-icons';
import {groupHostedPermissions,permissionDirections,hostedLabel,hostedHint} from './hosted-permission-groups';
import {useCallback} from 'react';
import {Switch,Text,View} from 'react-native';
import AppIcon from './AppIcon';
import {nativeRequest} from './native-account';

export default function HostedDataPermissions({token,colors,client,offline}:{token:string;client:string;offline:boolean;colors:{ink:string;muted:string;accent:string;line:string}}){
  const request=useCallback((path:string,data?:object,method?:string)=>nativeRequest(path,token,data,method),[token]);
  const {items,ready,status,busy,change}=useHostedPermissions(client,request,offline);
  return <View style={{gap:12}}>
    {permissionDirections().map(([direction,title,empty])=>{
      const groups=groupHostedPermissions(items,client,direction);
      return <View key={direction} style={{gap:10}}>
        <Text accessibilityRole="header" style={{color:colors.ink,fontWeight:'700'}}>{title}</Text>
        {groups.map(group=><View key={group.id} style={{borderWidth:1,borderColor:colors.line,borderRadius:12,padding:12,gap:8}}>
          <View style={{flexDirection:'row',alignItems:'center',gap:10}}>
            <AppIcon icon={group.icon} color={colors.accent}/>
            <Text accessibilityRole="header" style={{color:colors.ink,fontWeight:'700',flex:1}}>{group.name}</Text>
          </View>
          {group.permissions.map(item=><View key={item.collection}
            style={{flexDirection:'row',alignItems:'center',gap:10,paddingVertical:8,borderTopWidth:1,borderColor:colors.line}}>
            <View style={{flex:1,gap:3}}>
              <Text style={{color:colors.ink}}>{hostedLabel(item)}</Text>
              {!!hostedHint(item)&&<Text style={{color:colors.muted}}>{hostedHint(item)}</Text>}
            </View>
            <Switch accessibilityLabel={hostedLabel(item)+' · '+group.name} value={item.enabled} disabled={busy||!item.enabled&&!!item.blocked}
              onValueChange={enabled=>change(item,enabled)}/>
          </View>)}
        </View>)}
        {ready&&!groups.length&&<View style={{flexDirection:'row',alignItems:'center',gap:7,borderWidth:1,borderColor:colors.line,borderRadius:10,padding:10}}>
          <Ionicons name="lock-closed-outline" size={16} color={colors.muted}/>
          <Text style={{color:colors.muted}}>{empty}</Text>
        </View>}
      </View>;
    })}
    {status&&<Text accessibilityRole="alert" style={{color:colors.ink}}>{status}</Text>}
  </View>;
}
