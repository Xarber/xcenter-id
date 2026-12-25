import {accountMessage} from './account-locale';
import {useState} from 'react';
import {Pressable,Text,View} from 'react-native';
import {Ionicons} from '@expo/vector-icons';
import Constants from 'expo-constants';
import {requireNativeModule} from 'expo';
import * as Updates from 'expo-updates';
import * as Clipboard from 'expo-clipboard';
import type {DashboardTheme} from './native-surfaces';

type BinaryIdentity={
  revision:string;
  version:string;
  build:string;
};

function readBinaryIdentity():BinaryIdentity|null{
  try{
    const bridge=requireNativeModule<{
      getBuildIdentity:()=>BinaryIdentity;
    }>('XIDFileDrop');

    if(typeof bridge.getBuildIdentity!=='function')
      return null;

    const value=bridge.getBuildIdentity();

    return value&&
      typeof value.revision==='string'&&
      typeof value.version==='string'&&
      typeof value.build==='string'
        ?value:null;
  }catch{
    return null;
  }
}

export default function NativeUpdateDiagnostics({
  colors
}:{colors:DashboardTheme}){
  const [copied,setCopied]=useState(false);
  const [updateStatus,setUpdateStatus]=useState('');
  const [checking,setChecking]=useState(false);
  const state=Updates.useUpdates();
  const busy=checking||state.isChecking||state.isDownloading;
  async function check(){
    if(busy||!Updates.isEnabled||state.isUpdatePending)return;
    setChecking(true);setUpdateStatus('');
    try{
      const result=await Updates.checkForUpdateAsync();
      if(result.isAvailable||result.isRollBackToEmbedded){
        const downloaded=await Updates.fetchUpdateAsync();
        if(!downloaded.isNew&&!downloaded.isRollBackToEmbedded)throw new Error('No update');
        setUpdateStatus(accountMessage('pendingUpdate','Update downloaded. Reopen the app to apply it.'));
      }else setUpdateStatus(accountMessage('latestUpdate','Up to date'));
    }catch{setUpdateStatus(accountMessage('failedUpdate','Could not check for updates.'));}
    finally{setChecking(false);}
  }

  const [binary]=useState(readBinaryIdentity);

  const stamp=process.env.EXPO_PUBLIC_XID_REVISION;

  const revision=
    typeof stamp==='string'&&/^[a-f0-9]{40}$/.test(stamp)
      ?stamp:'Not stamped';

  const constants=Constants as unknown as {
    nativeAppVersion?:string;
    nativeBuildVersion?:string;
    platform?:{
      ios?:{buildNumber?:string};
      android?:{versionCode?:number};
    };
  };

  const update=Updates as unknown as {
    runtimeVersion?:string|null;
    updateId?:string|null;
    channel?:string|null;
    createdAt?:Date|null;
    isEnabled?:boolean;
    isEmbeddedLaunch?:boolean;
    isEmergencyLaunch?:boolean;
  };

  const build=
    (binary?.build||constants.nativeBuildVersion)??
    constants.platform?.ios?.buildNumber??
    constants.platform?.android?.versionCode??
    accountMessage('diagMissing','Unavailable');

  const launchSource=update.isEmergencyLaunch
    ?'Emergency fallback'
    :update.isEmbeddedLaunch
      ?accountMessage('diagLocal','Embedded bundle')
      :update.updateId
        ?accountMessage('diagOta','Downloaded OTA')
        :'Development / unknown';

  const rows:[string,string][]=[
    [accountMessage('diagVersion','App version'),binary?.version||constants.nativeAppVersion||accountMessage('diagMissing','Unavailable')],
    [accountMessage('diagNative','Native build'),String(build)],
    [accountMessage('diagActive','Active revision'),revision],
    [
      accountMessage('diagBinary','Binary revision'),
      binary?.revision&&/^[a-f0-9]{40}$/.test(binary.revision)
        ?binary.revision
        :update.isEmbeddedLaunch
          ?revision
          :'Unavailable on this binary'
    ],
    [accountMessage('diagRuntime','Runtime version'),update.runtimeVersion??accountMessage('diagMissing','Unavailable')],
    [accountMessage('diagLaunch','Launch source'),launchSource],
    [accountMessage('diagEnabled','OTA enabled'),update.isEnabled?accountMessage('diagYes','Yes'):accountMessage('diagNo','No')],
    [accountMessage('diagId','Update ID'),update.updateId??accountMessage('diagNone','None')],
    [accountMessage('diagChannel','Channel'),update.channel||(update.isEnabled?'Self-hosted · runtime matched':'Disabled')],
    [
      accountMessage('diagCreated','Update created'),
      update.createdAt instanceof Date
        ?update.createdAt.toISOString()
        :accountMessage('diagMissing','Unavailable')
    ]
  ];

  return <View style={{gap:12}}>
    <Text style={{
      color:colors.muted,
      fontSize:12,
      fontWeight:'700',
      letterSpacing:0.8
    }}>
      {accountMessage('uiAPPLICATIONUPDATES',"APPLICATION & UPDATES")}
    </Text>

    <View style={{
      backgroundColor:colors.background,
      borderRadius:16,
      borderWidth:1,
      borderColor:colors.line,
      overflow:'hidden'
    }}>
      <View style={{
        padding:16,
        flexDirection:'row',
        gap:12,
        alignItems:'center'
      }}>
        <View style={{
          width:44,height:44,borderRadius:12,
          backgroundColor:colors.soft,
          alignItems:'center',
          justifyContent:'center'
        }}>
          <Ionicons
            name="cloud-download-outline"
            size={24}
            color={colors.accent}
          />
        </View>

        <View style={{flex:1,minWidth:0,gap:3}}>
          <Text style={{
            color:colors.ink,
            fontWeight:'700',
            fontSize:17
          }}>{accountMessage('updateDiagnostics','Update diagnostics')}</Text>

          <Text style={{color:colors.muted}}>
            {launchSource}
          </Text>
        </View>
      </View>

      {update.isEnabled&&<View style={{paddingHorizontal:16,paddingBottom:12,gap:6}}>
        <Pressable accessibilityRole="button" disabled={busy||state.isUpdatePending} onPress={check}
          style={{minHeight:44,flexDirection:'row',alignItems:'center',gap:8}}>
          <Ionicons name="refresh-outline" color={colors.accent} size={19}/>
          <Text style={{color:colors.accent,fontWeight:'600'}}>{busy?accountMessage('refreshing','Refreshing…'):accountMessage('updateCheck','Check for updates')}</Text>
        </Pressable>
        {(state.isUpdatePending||!!updateStatus)&&<Text accessibilityLiveRegion="polite" style={{color:colors.muted}}>
          {state.isUpdatePending?accountMessage('pendingUpdate','Update downloaded. Reopen the app to apply it.'):updateStatus}
        </Text>}
      </View>}
      {rows.map(([label,value])=>
        <View key={label} style={{
          paddingHorizontal:16,
          paddingVertical:12,
          borderTopWidth:1,
          borderTopColor:colors.line,
          gap:5
        }}>
          <Text style={{
            color:colors.muted,
            fontSize:12
          }}>{label}</Text>

          <Text selectable style={{
            color:colors.ink,
            fontWeight:'600',
            fontFamily:/revision|runtime|ID/i.test(label)
              ?'monospace':undefined,
            fontSize:13
          }}>{value}</Text>
        </View>
      )}

      <Pressable
        accessibilityRole="button"
        onPress={async()=>{
          await Clipboard.setStringAsync(
            rows.map(([key,value])=>key+': '+value)
              .join('\n')
          );
          setCopied(true);
        }}
        style={{
          minHeight:48,
          flexDirection:'row',
          gap:8,
          alignItems:'center',
          justifyContent:'center',
          borderTopWidth:1,
          borderTopColor:colors.line
        }}
      >
        <Ionicons
          name={copied?'checkmark-outline':'copy-outline'}
          size={18}
          color={colors.accent}
        />
        <Text style={{
          color:colors.accent,
          fontWeight:'600'
        }}>{copied?accountMessage('diagCopied','Copied'):accountMessage('copyDiag','Copy diagnostics')}</Text>
      </Pressable>
    </View>
  </View>;
}
