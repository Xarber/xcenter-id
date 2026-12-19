import {useState} from 'react';
import {Pressable,Text,View} from 'react-native';
import {Ionicons} from '@expo/vector-icons';
import {
  destinationChildren,
  destinationKindLabel,
  destinationPath,
  eligibleDestinations,
  type DestinationPickerProps
} from './file-destinations';
import {accountMessage} from './account-locale';

type PickerColors={
  ink:string;
  muted:string;
  accent:string;
  panel:string;
  soft:string;
  line:string;
};

type IconName=React.ComponentProps<typeof Ionicons>['name'];

function folderIcon(kind?:string|null):IconName{
  switch(kind){
    case 'photos':return 'images-outline';
    case 'music':return 'musical-notes-outline';
    case 'recordings':return 'mic-outline';
    case 'notes':return 'document-text-outline';
    case 'pdfs':return 'book-outline';
    case 'code':return 'code-slash-outline';
    case 'zip':return 'archive-outline';
    case 'library':return 'library-outline';
    default:return 'folder-outline';
  }
}

export default function DestinationPicker({
  folders,
  items,
  current,
  incoming=false,
  busy=false,
  actionLabel=accountMessage('dpMoveHere','Move here'),
  onConfirm,
  onCancel,
  colors,
  selectedLocation,
  onLocationChange,
  hideActions=false
}:DestinationPickerProps&{
  colors:PickerColors;
  selectedLocation?:string|null;
  onLocationChange?:(id:string|null)=>void;
  hideActions?:boolean;
}){
  const [localLocation,setLocalLocation]=useState<string|null>(
    current??null
  );

  const location=onLocationChange
    ?selectedLocation??null
    :localLocation;

  const setLocation=onLocationChange??setLocalLocation;

  const eligible=eligibleDestinations(
    folders,items,incoming
  );

  const target=location!==null&&
    eligible.some(folder=>folder.id===location)
      ?location:null;

  const path=destinationPath(eligible,target);
  const active=path.at(-1);
  const children=destinationChildren(eligible,target);

  const disabled=busy||!items.length||
    (!incoming&&target===current);

  const crumb=(name:string,id:string|null)=>
    <Pressable
      accessibilityRole="button"
      disabled={busy}
      onPress={()=>setLocation(id)}
      style={{paddingVertical:8,maxWidth:'85%'}}>
      <Text numberOfLines={1}
        style={{color:colors.accent,fontWeight:'600'}}>
        {name}
      </Text>
    </Pressable>;

  return <View style={{gap:12,minWidth:0}}>
    <View style={{
      flexDirection:'row',
      flexWrap:'wrap',
      alignItems:'center',
      gap:6,
      paddingHorizontal:8,
      borderRadius:10,
      backgroundColor:colors.soft
    }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accountMessage('dpParentFolder','Parent folder')}
        disabled={busy||!active}
        onPress={()=>setLocation(active?.parent??null)}
        style={{padding:8,opacity:active?1:0.4}}>
        <Ionicons name="chevron-back"
          size={20} color={colors.accent}/>
      </Pressable>

      {crumb(accountMessage('fiYourFiles','Your files'),null)}

      {path.map(folder=>
        <View key={folder.id} style={{
          flexDirection:'row',alignItems:'center',
          gap:4,flexShrink:1
        }}>
          <Ionicons name="chevron-forward"
            size={14} color={colors.muted}/>
          {crumb(folder.name,folder.id)}
        </View>
      )}
    </View>

    <View>
      {children.length?children.map(folder=>
        <Pressable
          key={folder.id}
          accessibilityRole="button"
          accessibilityLabel={accountMessage('dpOpen','Open {name}').replace('{name}',()=>folder.name)}
          disabled={busy}
          onPress={()=>setLocation(folder.id)}
          style={{
            minHeight:58,
            padding:10,
            gap:12,
            flexDirection:'row',
            alignItems:'center',
            borderBottomWidth:1,
            borderBottomColor:colors.line
          }}>
          <View style={{
            width:38,height:38,
            alignItems:'center',
            justifyContent:'center',
            borderRadius:9,
            backgroundColor:colors.soft
          }}>
            <Ionicons name={folderIcon(folder.kind)}
              color={colors.accent} size={23}/>
          </View>
          <View style={{flex:1,minWidth:0,gap:3}}>
            <Text numberOfLines={1}
              style={{color:colors.ink,fontWeight:'600'}}>
              {folder.name}
            </Text>
            <Text style={{color:colors.muted,fontSize:12}}>
              {destinationKindLabel(folder.kind)}
            </Text>
          </View>
          <Ionicons name="chevron-forward"
            color={colors.muted} size={17}/>
        </Pressable>
      ):<Text style={{color:colors.muted,padding:12}}>
        {accountMessage('dpNoSubfolders','No compatible subfolders.')}
      </Text>}
    </View>

    <Text numberOfLines={2} style={{color:colors.muted}}>
      {accountMessage('dpDestination','Destination:')} <Text style={{
        color:colors.ink,fontWeight:'600'
      }}>{active?.name??accountMessage('fiYourFiles','Your files')}</Text>
    </Text>

    {!hideActions&&<View style={{flexDirection:'row',gap:10}}>
      {onCancel&&<Pressable
        accessibilityRole="button"
        disabled={busy}
        onPress={onCancel}
        style={{
          flex:1,minHeight:46,padding:12,
          alignItems:'center',justifyContent:'center',
          borderRadius:10,borderWidth:1,
          borderColor:colors.line
        }}>
        <Text style={{color:colors.ink}}>{accountMessage('cancel','Cancel')}</Text>
      </Pressable>}

      <Pressable accessibilityRole="button"
        disabled={disabled}
        onPress={()=>onConfirm(target)}
        style={{
          flex:2,minHeight:46,padding:12,
          alignItems:'center',justifyContent:'center',
          borderRadius:10,
          backgroundColor:colors.accent,
          opacity:disabled?0.5:1
        }}>
        <Text style={{color:'#fff',fontWeight:'700'}}>
          {actionLabel}
        </Text>
      </Pressable>
    </View>}
  </View>;
}
