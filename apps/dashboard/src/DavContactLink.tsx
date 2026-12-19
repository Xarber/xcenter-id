import {Pressable,Text,View} from 'react-native';
import type {DashboardTheme} from './native-surfaces';
import {nativeRequest} from './native-account';
import {useDavContactLink} from './dav-contact-link';

export default function DavContactLink({friend,token,colors}:{
  friend:string;token:string;colors:Pick<DashboardTheme,'ink'|'muted'|'accent'|'danger'>;
}){
  const link=useDavContactLink(friend,(path,data,method)=>nativeRequest(path,token,data,method));
  function button(label:string,press:()=>void,disabled=false,selected?:boolean){
    return <Pressable key={label} accessibilityRole="button" accessibilityState={{selected}} disabled={link.busy||disabled} onPress={press}>
      <Text style={{padding:8,color:disabled?colors.muted:colors.accent,fontWeight:selected?'700':'400'}}>{label}</Text>
    </Pressable>;
  }
  return <View style={{gap:4}}>
    {button(link.info?'Close contacts':'Link to X-Center contact',()=>void link.toggle())}
    {link.info&&<>
      {link.info.link&&<>{<Text style={{color:colors.ink}}>Contact linked</Text>}{button('Unlink X-Center contact',()=>void link.unlink())}</>}
      <Text style={{color:colors.muted}}>Privately associate this friend with a contact in your X-Center address book. Your friend won’t see your contact details.</Text>
      {!!link.bookNote&&<Text style={{color:colors.muted}}>{link.bookNote}</Text>}
      {link.busy?<Text style={{color:colors.muted}}>Loading contacts…</Text>:!link.contacts.length&&!link.error&&<Text style={{color:colors.muted}}>No contacts available. Sync a contact through Internet Accounts first.</Text>}
      {link.truncated&&<Text style={{color:colors.muted}}>Showing up to 500 contact choices.</Text>}
      {link.contacts.map(contact=>button(contact.label+(contact.ambiguous?' · Duplicate identifier':''),
        ()=>void link.link(contact),contact.ambiguous,link.info?.link?.collection===link.book&&link.info.link.uid===contact.uid))}
    </>}
    {!!link.error&&<Text accessibilityRole="alert" style={{color:colors.danger}}>{link.error}</Text>}
  </View>;
}
