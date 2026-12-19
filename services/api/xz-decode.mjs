// SPDX-License-Identifier: AGPL-3.0-only
// A small, bounded .xz (LZMA2) decoder for reading Debian control archives.
// Only the plain LZMA2 filter is supported; integrity checks are skipped
// because the result is parsed as untrusted data anyway. Decoding stops with
// an error as soon as the output would exceed `limit` bytes.

const probabilityBits=11,moveBits=5,initial=1<<(probabilityBits-1);

class RangeDecoder{
  constructor(input,start,end){
    this.input=input;this.position=start;this.end=end;
    if(this.byte()!==0)throw new Error('Damaged xz data.');
    this.range=0xffffffff;this.code=0;
    for(let k=0;k<4;k++)this.code=((this.code<<8)|this.byte())>>>0;
    if(this.code===this.range)throw new Error('Damaged xz data.');
  }
  byte(){
    if(this.position>=this.end)throw new Error('Truncated xz data.');
    return this.input[this.position++];
  }
  normalize(){
    if(this.range<0x1000000){
      this.range=(this.range<<8)>>>0;
      this.code=((this.code<<8)|this.byte())>>>0;
    }
  }
  bit(probabilities,index){
    const probability=probabilities[index];
    const bound=(this.range>>>probabilityBits)*probability;
    let bit;
    if(this.code<bound){
      this.range=bound;
      probabilities[index]=probability+(((1<<probabilityBits)-probability)>>>moveBits);
      bit=0;
    }else{
      this.range=(this.range-bound)>>>0;
      this.code=(this.code-bound)>>>0;
      probabilities[index]=probability-(probability>>>moveBits);
      bit=1;
    }
    this.normalize();
    return bit;
  }
  direct(count){
    let result=0;
    for(let k=0;k<count;k++){
      this.range>>>=1;
      let bit=0;
      if(this.code>=this.range){this.code=(this.code-this.range)>>>0;bit=1;}
      result=((result<<1)|bit)>>>0;
      this.normalize();
    }
    return result;
  }
  tree(probabilities,offset,bits){
    let m=1;
    for(let k=0;k<bits;k++)m=(m<<1)+this.bit(probabilities,offset+m);
    return m-(1<<bits);
  }
  reverse(probabilities,offset,bits){
    let m=1,symbol=0;
    for(let k=0;k<bits;k++){
      const bit=this.bit(probabilities,offset+m);
      m=(m<<1)+bit;
      symbol|=bit<<k;
    }
    return symbol;
  }
}

const positionStates=16;
class LengthDecoder{
  constructor(){
    this.choice=new Uint16Array(2).fill(initial);
    this.low=new Uint16Array(positionStates<<3).fill(initial);
    this.mid=new Uint16Array(positionStates<<3).fill(initial);
    this.high=new Uint16Array(256).fill(initial);
  }
  decode(range,positionState){
    if(!range.bit(this.choice,0))return range.tree(this.low,positionState<<3,3);
    if(!range.bit(this.choice,1))return 8+range.tree(this.mid,positionState<<3,3);
    return 16+range.tree(this.high,0,8);
  }
}

class LzmaState{
  constructor(){this.properties(3,0,2);}
  properties(lc,lp,pb){
    this.lc=lc;this.lp=lp;this.pb=pb;
    this.reset();
  }
  reset(){
    this.literals=new Uint16Array(0x300<<(this.lc+this.lp)).fill(initial);
    this.isMatch=new Uint16Array(12<<4).fill(initial);
    this.isRep=new Uint16Array(12).fill(initial);
    this.isRepG0=new Uint16Array(12).fill(initial);
    this.isRepG1=new Uint16Array(12).fill(initial);
    this.isRepG2=new Uint16Array(12).fill(initial);
    this.isRep0Long=new Uint16Array(12<<4).fill(initial);
    this.slot=new Uint16Array(4<<6).fill(initial);
    this.special=new Uint16Array(115).fill(initial);
    this.align=new Uint16Array(16).fill(initial);
    this.length=new LengthDecoder();
    this.repLength=new LengthDecoder();
    this.state=0;this.reps=[0,0,0,0];
  }
}

class Output{
  constructor(limit){this.bytes=new Uint8Array(Math.min(limit,64*1024));this.size=0;this.limit=limit;this.start=0;}
  push(byte){
    if(this.size>=this.limit)throw new Error('The decompressed data is too large.');
    if(this.size===this.bytes.length){
      const grown=new Uint8Array(Math.min(this.limit,this.bytes.length*2));
      grown.set(this.bytes);this.bytes=grown;
    }
    this.bytes[this.size++]=byte;
  }
  back(distance){
    if(distance<1||distance>this.size-this.start)throw new Error('Damaged xz data.');
    return this.bytes[this.size-distance];
  }
}

function decodeChunk(range,lzma,output,unpacked){
  const end=output.size+unpacked;
  const {lc,lp,pb}=lzma;
  const reps=lzma.reps;
  while(output.size<end){
    const position=output.size-output.start;
    const positionState=position&((1<<pb)-1);
    const state=lzma.state;
    if(!range.bit(lzma.isMatch,(state<<4)+positionState)){
      const previous=output.size>output.start?output.back(1):0;
      const base=0x300*(((position&((1<<lp)-1))<<lc)+(previous>>>(8-lc)));
      let symbol=1;
      if(state>=7){
        let match=output.back(reps[0]+1);
        do{
          const matchBit=(match>>>7)&1;
          match<<=1;
          const bit=range.bit(lzma.literals,base+((1+matchBit)<<8)+symbol);
          symbol=(symbol<<1)|bit;
          if(matchBit!==bit)break;
        }while(symbol<0x100);
      }
      while(symbol<0x100)symbol=(symbol<<1)|range.bit(lzma.literals,base+symbol);
      output.push(symbol&0xff);
      lzma.state=state<4?0:state<10?state-3:state-6;
      continue;
    }
    let length;
    if(range.bit(lzma.isRep,state)){
      if(!range.bit(lzma.isRepG0,state)){
        if(!range.bit(lzma.isRep0Long,(state<<4)+positionState)){
          lzma.state=state<7?9:11;
          output.push(output.back(reps[0]+1));
          continue;
        }
      }else{
        let distance;
        if(!range.bit(lzma.isRepG1,state))distance=reps[1];
        else{
          if(!range.bit(lzma.isRepG2,state))distance=reps[2];
          else{distance=reps[3];reps[3]=reps[2];}
          reps[2]=reps[1];
        }
        reps[1]=reps[0];reps[0]=distance;
      }
      length=lzma.repLength.decode(range,positionState);
      lzma.state=state<7?8:11;
    }else{
      reps[3]=reps[2];reps[2]=reps[1];reps[1]=reps[0];
      length=lzma.length.decode(range,positionState);
      lzma.state=state<7?7:10;
      const slot=range.tree(lzma.slot,Math.min(length,3)<<6,6);
      let distance;
      if(slot<4)distance=slot;
      else{
        const bits=(slot>>>1)-1;
        distance=((2|(slot&1))<<bits)>>>0;
        if(slot<14)distance+=range.reverse(lzma.special,distance-slot,bits);
        else distance+=(range.direct(bits-4)<<4>>>0)+range.reverse(lzma.align,0,4);
      }
      if(distance===0xffffffff)throw new Error('Unexpected xz end marker.');
      reps[0]=distance>>>0;
    }
    length+=2;
    if(output.size+length>end)throw new Error('Damaged xz data.');
    const distance=reps[0]+1;
    for(let k=0;k<length;k++)output.push(output.back(distance));
  }
}

// Decode the LZMA2 chunk stream starting at `offset`; returns the end offset.
// Chunks per stream: real encoders emit few (each up to 2 MB of output), while
// a crafted stream could reset the coder state every few bytes.
const maximumChunks=4096;
function lzma2(input,offset,output,lzma,budget){
  let needProperties=true,needDictionary=true;
  for(;;){
    if(--budget.chunks<0)throw new Error('Damaged xz data.');
    if(offset>=input.length)throw new Error('Truncated xz data.');
    const control=input[offset++];
    if(control===0)return offset;
    if(control===1||control===2){
      if(control===1){output.start=output.size;needDictionary=false;}
      else if(needDictionary)throw new Error('Damaged xz data.');
      if(offset+2>input.length)throw new Error('Truncated xz data.');
      const size=((input[offset]<<8)|input[offset+1])+1;
      offset+=2;
      if(offset+size>input.length)throw new Error('Truncated xz data.');
      for(let k=0;k<size;k++)output.push(input[offset+k]);
      offset+=size;
      continue;
    }
    if(control<0x80)throw new Error('Damaged xz data.');
    if(offset+4>input.length)throw new Error('Truncated xz data.');
    const unpacked=(((control&0x1f)<<16)|(input[offset]<<8)|input[offset+1])+1;
    const packed=((input[offset+2]<<8)|input[offset+3])+1;
    offset+=4;
    const reset=(control>>>5)&3;
    if(reset===3){output.start=output.size;needDictionary=false;}
    else if(needDictionary)throw new Error('Damaged xz data.');
    if(reset>=2){
      if(offset>=input.length)throw new Error('Truncated xz data.');
      let properties=input[offset++];
      if(properties>=9*5*5)throw new Error('Damaged xz data.');
      const lc=properties%9;properties=Math.floor(properties/9);
      const lp=properties%5,pb=Math.floor(properties/5);
      if(lc+lp>4)throw new Error('Damaged xz data.');
      lzma.properties(lc,lp,pb);
      needProperties=false;
    }else if(needProperties)throw new Error('Damaged xz data.');
    else if(reset===1)lzma.reset();
    if(offset+packed>input.length)throw new Error('Truncated xz data.');
    decodeChunk(new RangeDecoder(input,offset,offset+packed),lzma,output,unpacked);
    offset+=packed;
  }
}

function varint(input,position){
  let value=0,shift=0;
  for(let k=0;k<9;k++){
    if(position.at>=input.length)throw new Error('Truncated xz data.');
    const byte=input[position.at++];
    value+=(byte&0x7f)*2**shift;
    if(!(byte&0x80))return value;
    shift+=7;
  }
  throw new Error('Damaged xz data.');
}

const checkSizes=[0,4,4,4,8,8,8,16,16,16,32,32,32,64,64,64];

/** Decode an .xz stream (LZMA2 filter only) into at most `limit` bytes. */
export function xzDecompress(input,{limit=8*1024*1024}={}){
  const magic=[0xfd,0x37,0x7a,0x58,0x5a,0x00];
  if(input.length<12||magic.some((byte,k)=>input[k]!==byte)||input[6]!==0)throw new Error('Not an xz stream.');
  const check=checkSizes[input[7]&0x0f];
  const output=new Output(limit);
  const budget={chunks:maximumChunks};
  let offset=12;
  for(let blocks=0;;blocks++){
    if(blocks>1024||offset>=input.length)throw new Error('Damaged xz data.');
    const sizeByte=input[offset];
    if(sizeByte===0)break; // index: no more blocks
    const headerSize=(sizeByte+1)*4;
    if(offset+headerSize>input.length)throw new Error('Truncated xz data.');
    const flags=input[offset+1];
    if(flags&0x3c)throw new Error('Unsupported xz options.');
    const position={at:offset+2};
    if(flags&0x40)varint(input,position);
    if(flags&0x80)varint(input,position);
    const filters=(flags&3)+1;
    if(filters!==1)throw new Error('This xz file uses filters that are not supported.');
    const id=varint(input,position);
    const propertySize=varint(input,position);
    if(id!==0x21||propertySize!==1)throw new Error('This xz file uses filters that are not supported.');
    position.at+=1;
    if(position.at>offset+headerSize-4)throw new Error('Damaged xz data.');
    const start=offset+headerSize;
    // Each block resets the dictionary through its first LZMA2 chunk.
    const end=lzma2(input,start,output,new LzmaState(),budget);
    offset=end+((4-((end-start)&3))&3)+check;
  }
  return Buffer.from(output.bytes.buffer,output.bytes.byteOffset,output.size);
}
