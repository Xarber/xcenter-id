import {accountMessage,formatAccountMessage,localizedProblem} from './account-locale';
import {useEffect,useState,type ComponentType} from 'react';
import {ActivityIndicator,Image,Pressable,ScrollView,Text,View,Platform,useWindowDimensions,type ViewStyle} from 'react-native';
import {requireNativeModule,requireNativeView} from 'expo';
import {fetch} from 'expo/fetch';
import {Directory,File,Paths} from 'expo-file-system';
import {randomUUID} from 'expo-crypto';
import {accountHost} from './native-account';
import type {DashboardTheme} from './native-surfaces';

type Page={
  pageCount:number;
  width:number;
  height:number;
  jpeg:string;
};

type PdfModule={
  renderPage:(uri:string,index:number)=>Promise<Page>;
};

let pdf:PdfModule|null=null;
try{pdf=requireNativeModule<PdfModule>('XIDPdf');}catch{}

type NativeReaderProps={
  uri:string;
  style?:ViewStyle;
  onFailure:(event:{nativeEvent:{message:string}})=>void;
};

let NativeReader:ComponentType<NativeReaderProps>|undefined;

if(Platform.OS==='ios'||Platform.OS==='android'){
  try{
    NativeReader=requireNativeView<NativeReaderProps>('XIDPdf');
  }catch{}
}

const maxBytes=128*1024*1024;

export default function NativePdfPreview({
  path,token,colors,onDownload,localUri
}:{
  path:string;
  localUri?:string;
  token:string;
  colors:Pick<DashboardTheme,'ink'|'muted'|'accent'|'soft'|'danger'|'panel'|'line'>;
  onDownload:()=>void;
}){
  const {width:windowWidth}=useWindowDimensions();
  const [uri,setUri]=useState('');
  const [index,setIndex]=useState(0);
  const [count,setCount]=useState(0);
  const [page,setPage]=useState<Page|null>(null);
  const [zoom,setZoom]=useState(1);
  const [loading,setLoading]=useState(true);
  const [rendering,setRendering]=useState(false);
  const [error,setError]=useState('');

  useEffect(()=>{
    if(!pdf){setLoading(false);return;}

    const controller=new AbortController();
    const directory=new Directory(Paths.cache,'xid-preview-'+randomUUID());

    setUri('');
    setIndex(0);
    setCount(0);
    setPage(null);
    setError('');
    setZoom(1);
    setLoading(true);

    const dispose=()=>{
      try{if(directory.exists)directory.delete();}catch{}
    };

    void (async()=>{
      try{
        if(localUri){
          if(!localUri.startsWith('file://'))throw new Error('Invalid local PDF.');
          const saved=new File(localUri);
          if(!saved.exists||!saved.size||saved.size>maxBytes)throw new Error('PDF unavailable.');
          directory.create();
          const copy=new File(directory,'document.pdf');
          saved.copy(copy);
          setUri(copy.uri);
          return;
        }
        const response=await fetch(accountHost+'/account/'+path+'?media=1',{
          credentials:'omit',
          redirect:'error',
          signal:controller.signal,
          headers:{
            Authorization:'Bearer '+token,
            'X-AuthNJS-Native':'account-manager'
          }
        });

        if(!response.ok||!response.body){
          throw new Error('Could not open this PDF.');
        }

        if(!response.headers.get('content-type')?.startsWith('application/pdf')){
          throw new Error('Invalid PDF response.');
        }

        const header=response.headers.get('content-length');
        const expected=header===null?null:Number(header);

        if(expected!==null&&
          (!Number.isSafeInteger(expected)||expected<=0||expected>maxBytes)){
          throw new Error('PDF exceeds the 128 MB preview limit.');
        }

        if(controller.signal.aborted)return;

        directory.create();
        const file=new File(directory,'document.pdf');
        file.create();

        const reader=response.body.getReader();
        const handle=file.open();
        let received=0;

        try{
          for(;;){
            const {done,value}=await reader.read();
            if(done)break;
            if(controller.signal.aborted)throw new Error('Preview canceled.');

            received+=value.length;
            if(received>maxBytes)throw new Error('PDF exceeds the preview limit.');
            await handle.writeBytes(value);
          }

          if(!received||(expected!==null&&received!==expected)){
            throw new Error('Incomplete PDF download.');
          }
        }finally{
          handle.close();
          await reader.cancel().catch(()=>{});
          reader.releaseLock();
        }

        if(controller.signal.aborted){dispose();return;}
        setUri(file.uri);
      }catch(failure){
        dispose();
        if(!controller.signal.aborted){
          setError(failure instanceof Error?localizedProblem(failure.message):accountMessage('uiPDFUnavailable',"PDF unavailable."));
        }
      }finally{
        if(!controller.signal.aborted)setLoading(false);
      }
    })();

    return ()=>{
      controller.abort();
      dispose();
    };
  },[path,token,localUri]);

  useEffect(()=>{
    if(!pdf||!uri||NativeReader)return;
    let canceled=false;

    setRendering(true);
    setError('');

    void pdf.renderPage(uri,index).then(result=>{
      if(!canceled){
        setPage(result);
        setCount(result.pageCount);
      }
    }).catch(failure=>{
      if(!canceled)setError(
        failure instanceof Error?localizedProblem(failure.message):accountMessage('uiCouldNotRenderThisPDF',"Could not render this PDF.")
      );
    }).finally(()=>{
      if(!canceled)setRendering(false);
    });

    return ()=>{canceled=true;};
  },[uri,index]);

  const button=(label:string,action:()=>void,disabled=false)=>
    <Pressable accessibilityRole="button"
      disabled={disabled}
      onPress={action}
      style={{
        minHeight:44,
        padding:10,
        borderRadius:8,
        justifyContent:'center',
        backgroundColor:colors.soft,
        opacity:disabled?0.5:1
      }}>
      <Text style={{color:colors.accent,fontWeight:'600'}}>{label}</Text>
    </Pressable>;

  const pageWidth=Math.max(160,windowWidth-40)*zoom;
  const pageHeight=page?pageWidth*page.height/page.width:0;

  return <View style={{gap:6,flex:1,minHeight:0,overflow:'hidden'}}>
    <View style={{flexShrink:0,alignItems:'flex-start'}}>
      {button(accountMessage('uiDownloadOrOpenExternally',"Download or open externally"),onDownload)}
    </View>
    {!pdf?<Text style={{color:colors.muted}}>
      {accountMessage('uiPdfUnsupported',"Inline PDF rendering is unavailable in this build.")}
    </Text>:null}

    {loading?<ActivityIndicator accessibilityLabel={accountMessage('uiDownloadingPDF',"Downloading PDF")}/>:null}

    {uri&&NativeReader&&!error&&
      <NativeReader
        key={uri}
        uri={uri}
        style={{flex:1,minHeight:0,width:'100%'}}
        onFailure={event=>setError(event.nativeEvent.message)}
      />}

    {uri&&!NativeReader&&<>
      <View style={{flexDirection:'row',flexWrap:'wrap',alignItems:'center',gap:8}}>
        {button(accountMessage('lvPrevious',"Previous"),()=>setIndex(i=>Math.max(0,i-1)),rendering||index===0)}
        <Text style={{color:colors.ink,fontWeight:'600'}}>
          {count?`${index+1} / ${count}`:accountMessage('uiOpeningPDF',"Opening PDF")}
        </Text>
        {button(accountMessage('lvNext',"Next"),()=>setIndex(i=>Math.min(count-1,i+1)),rendering||!count||index>=count-1)}
        {button('−',()=>setZoom(z=>Math.max(1,z-.25)),zoom<=1)}
        {button('+',()=>setZoom(z=>Math.min(3,z+.25)),zoom>=3)}
      </View>

      {rendering?<ActivityIndicator accessibilityLabel={accountMessage('uiRenderingPDFPage',"Rendering PDF page")}/>:null}

      {page&&!rendering&&!error&&
        <ScrollView horizontal={zoom>1} contentContainerStyle={{flexGrow:1,alignItems:'center'}}>
          <Image
            accessibilityLabel={formatAccountMessage('uiPdfPageProgress',{index:index+1,total:count})}
            source={{uri:'data:image/jpeg;base64,'+page.jpeg}}
            resizeMode="contain"
            style={{width:pageWidth,height:pageHeight,backgroundColor:'#fff'}}
          />
        </ScrollView>}
    </>}

    {!!error&&<Text accessibilityRole="alert" style={{color:colors.danger}}>
      {error}
    </Text>}

  </View>;
}
