// SPDX-License-Identifier: AGPL-3.0-only
// Display cached spreadsheet numbers the way their number format asks:
// dates and times, percentages, fixed decimals, thousands separators,
// currency symbols and literal text. Formats this module cannot represent
// faithfully (conditions, fractions, digit placeholders split by text) fall
// back to the general display rather than guessing.

export const builtinFormats=new Map([
  [0,'General'],[1,'0'],[2,'0.00'],[3,'#,##0'],[4,'#,##0.00'],[9,'0%'],[10,'0.00%'],[11,'0.00E+00'],
  // 14 and 22 follow the reader's locale in spreadsheet apps; use ISO dates.
  [14,'yyyy-mm-dd'],[15,'d-mmm-yy'],[16,'d-mmm'],[17,'mmm-yy'],[18,'h:mm AM/PM'],[19,'h:mm:ss AM/PM'],
  [20,'h:mm'],[21,'h:mm:ss'],[22,'yyyy-mm-dd h:mm'],
  [37,'#,##0 ;(#,##0)'],[38,'#,##0 ;(#,##0)'],[39,'#,##0.00;(#,##0.00)'],[40,'#,##0.00;(#,##0.00)'],
  [45,'mm:ss'],[46,'[h]:mm:ss'],[47,'mm:ss.0'],[48,'##0.0E+0'],[49,'@'],
  // East Asian built-ins differ by locale (era years, "年/月/日" text). The
  // ones that are dates in every locale show as ISO dates, the two that are
  // always times as times; 34, 35, 52, 53, 55 and 56 are dates in some
  // locales and times in others, so they keep the raw value.
  ...[27,28,29,30,31,36,50,51,54,57,58].map(id=>[id,'yyyy-mm-dd']),[32,'h:mm'],[33,'h:mm:ss'],
]);

const months=['January','February','March','April','May','June','July','August','September','October','November','December'];
const days=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];

/** The general display: at most 15 significant digits, no binary noise. */
export function generalNumber(value){
  if(!Number.isFinite(value))return String(value);
  const rounded=Number(value.toPrecision(15));
  const text=String(rounded);
  if(!/e/.test(text))return text;
  return rounded.toExponential().replace(/(\.\d*?)0+e/,'$1e').replace(/\.e/,'e').toUpperCase();
}

function splitSections(code){
  const sections=[];
  let current='',quoted=false,bracket=false;
  for(let k=0;k<code.length;k++){
    const char=code[k];
    if(char==='\\'&&!quoted){current+=char+(code[k+1]??'');k++;continue;}
    if(char==='"')quoted=!quoted;
    else if(!quoted&&char==='[')bracket=true;
    else if(!quoted&&char===']')bracket=false;
    if(char===';'&&!quoted&&!bracket){sections.push(current);current='';continue;}
    current+=char;
  }
  sections.push(current);
  return sections;
}

// Tokens: {literal} or {code} (a run of one format character, or a bracket).
function tokenize(section){
  const tokens=[];
  for(let k=0;k<section.length;){
    const char=section[k];
    if(char==='"'){
      const end=section.indexOf('"',k+1);
      tokens.push({literal:section.slice(k+1,end<0?undefined:end)});
      k=end<0?section.length:end+1;
    }else if(char==='\\'){tokens.push({literal:section[k+1]??''});k+=2;}
    else if(char==='_'){tokens.push({literal:' '});k+=2;}
    else if(char==='*'){k+=2;}
    else if(char==='['){
      const end=section.indexOf(']',k);
      const inner=section.slice(k+1,end<0?undefined:end);
      k=end<0?section.length:end+1;
      if(/^\$/.test(inner)){const symbol=inner.slice(1).split('-')[0];if(symbol)tokens.push({literal:symbol});}
      else if(/^(h+|m+|s+)$/i.test(inner))tokens.push({code:'['+inner.toLowerCase()+']'});
      else if(/^[<>=]/.test(inner))return null;
      // Colours and other modifiers do not change the text.
    }else if(/^(AM\/PM|A\/P)/i.test(section.slice(k))){
      const match=/^(AM\/PM|A\/P)/i.exec(section.slice(k))[1];
      tokens.push({code:match.toUpperCase()});k+=match.length;
    }else if(/[yYmMdDhHsS]/.test(char)){
      let end=k;
      while(end<section.length&&section[end].toLowerCase()===char.toLowerCase())end++;
      tokens.push({code:section.slice(k,end).toLowerCase()});k=end;
    }else if(/[0#?.,%Ee@]/.test(char)){
      if((char==='E'||char==='e')&&/[+-]/.test(section[k+1]??'')){tokens.push({code:'E'+section[k+1]});k+=2;}
      else if(char==='E'||char==='e'){tokens.push({literal:char});k++;}
      else{tokens.push({code:char});k++;}
    }else if(/^general/i.test(section.slice(k))){tokens.push({code:'general'});k+=7;}
    else{tokens.push({literal:char});k++;}
  }
  return tokens;
}

const isDateToken=token=>token.code&&/^(?:y+|m+|d+|h+|s+|\[[hms]+\]|AM\/PM|A\/P)$/.test(token.code);

function serialDate(serial,date1904){
  const day=86_400_000;
  if(date1904)return Date.UTC(1904,0,1)+serial*day;
  // Serial 60 is the fictional 29 February 1900 (no real date to show);
  // earlier serials are one day off.
  if(serial>=60&&serial<61)return null;
  return serial<60?Date.UTC(1899,11,31)+serial*day:Date.UTC(1899,11,30)+serial*day;
}

function formatDate(value,tokens,date1904){
  if(value<0||value>2_958_466)return null;
  const base=serialDate(value,date1904);
  if(base===null)return null;
  const time=Math.round(base/1000)*1000;
  const date=new Date(time);
  const twelve=tokens.some(token=>token.code==='AM/PM'||token.code==='A/P');
  const hours=date.getUTCHours();
  const elapsedSeconds=Math.round(value*86400);
  const codes=tokens.map(token=>token.code);
  const out=tokens.map((token,index)=>{
    if(token.literal!==undefined)return token.literal;
    const code=token.code;
    // m/mm means minutes right after an hour code or right before a seconds code.
    const previous=codes.slice(0,index).reverse().find(item=>item&&isDateToken({code:item}));
    const next=codes.slice(index+1).find(item=>item&&isDateToken({code:item}));
    if(/^m{1,2}$/.test(code)&&(/^(?:h+|\[h+\])$/.test(previous??'')||/^(?:s+|\[s+\])$/.test(next??''))){
      return String(date.getUTCMinutes()).padStart(code.length,'0');
    }
    switch(true){
      case /^y{3,}$/.test(code):return String(date.getUTCFullYear());
      case /^y{1,2}$/.test(code):return String(date.getUTCFullYear()%100).padStart(2,'0');
      case code==='m':return String(date.getUTCMonth()+1);
      case code==='mm':return String(date.getUTCMonth()+1).padStart(2,'0');
      case code==='mmm':return months[date.getUTCMonth()].slice(0,3);
      case code==='mmmmm':return months[date.getUTCMonth()][0];
      case /^m{4,}$/.test(code):return months[date.getUTCMonth()];
      case code==='d':return String(date.getUTCDate());
      case code==='dd':return String(date.getUTCDate()).padStart(2,'0');
      case code==='ddd':return days[date.getUTCDay()].slice(0,3);
      case /^d{4,}$/.test(code):return days[date.getUTCDay()];
      case /^h{1,2}$/.test(code):{
        const shown=twelve?(hours%12||12):hours;
        return String(shown).padStart(code.length,'0');
      }
      case /^s{1,2}$/.test(code):return String(date.getUTCSeconds()).padStart(code.length,'0');
      case /^\[h+\]$/.test(code):return String(Math.floor(elapsedSeconds/3600)).padStart(code.length-2,'0');
      case /^\[m+\]$/.test(code):return String(Math.floor(elapsedSeconds/60)).padStart(code.length-2,'0');
      case /^\[s+\]$/.test(code):return String(elapsedSeconds).padStart(code.length-2,'0');
      case code==='AM/PM':return hours<12?'AM':'PM';
      case code==='A/P':return hours<12?'A':'P';
      default:return null;
    }
  });
  return out.includes(null)?null:out.join('');
}

/**
 * Round a non-negative number to a fixed count of decimals the way a
 * spreadsheet does: from its 15 significant digits, half away from zero, so
 * 1.005 shows as 1.01 and 1e21 shows every digit instead of exponent form.
 */
export function fixedDecimal(number,decimals){
  if(number===0)return {whole:'0',fraction:'0'.repeat(decimals)};
  const [mantissa,power]=number.toExponential(14).split('e');
  const digits=BigInt(mantissa.replace('.',''));
  const shift=Number(power)-14+decimals;
  let scaled;
  if(shift>=0)scaled=digits*10n**BigInt(shift);
  else{const divisor=10n**BigInt(-shift);scaled=(digits+divisor/2n)/divisor;}
  const text=scaled.toString().padStart(decimals+1,'0');
  return {whole:text.slice(0,text.length-decimals),fraction:text.slice(text.length-decimals)};
}

function formatNumber(value,tokens,negativeSign){
  const digit=token=>token.code!==undefined&&/^[0#?.,]$/.test(token.code);
  const first=tokens.findIndex(digit);
  if(first<0){
    // Only text and percent signs: show the literals (and the general number if none).
    const literal=tokens.map(token=>token.literal??(token.code==='%'?'%':'')).join('');
    return literal||generalNumber(value);
  }
  const exponentAt=tokens.findIndex(token=>/^E[+-]$/.test(token.code??''));
  const exponent=exponentAt>=0?tokens[exponentAt]:undefined;
  let last=(exponent?exponentAt:tokens.length)-1;
  while(!digit(tokens[last]))last--;
  const pattern=tokens.slice(first,last+1);
  if(pattern.some(token=>!digit(token)))return null;
  const text=pattern.map(token=>token.code).join('');
  // Commas at the very end (before or after the point) divide by 1000 each.
  const scale=(/,+$/.exec(text)?.[0].length)??0;
  const [integerPattern,decimalPattern='']=text.slice(0,text.length-scale).split('.');
  const integerDigits=integerPattern;
  const grouping=integerDigits.includes(',');
  const minimumInteger=(integerDigits.match(/0/g)??[]).length;
  const minimumDecimals=(decimalPattern.match(/0/g)??[]).length;
  const maximumDecimals=Math.min((decimalPattern.match(/[0#?]/g)??[]).length,30);
  const trim=(whole,fraction)=>{
    while(fraction.length>minimumDecimals&&fraction.endsWith('0'))fraction=fraction.slice(0,-1);
    return {whole,fraction};
  };
  const point=fraction=>fraction||decimalPattern.includes('.')&&maximumDecimals&&minimumDecimals?'.'+fraction:'';
  const percents=tokens.filter(token=>token.code==='%').length;
  let number=Math.abs(value)*100**percents/1000**scale;
  let body;
  if(exponent){
    const afterExponent=tokens.slice(exponentAt+1).filter(token=>/^[0#]$/.test(token.code??'')).length;
    // More than one integer placeholder: "##0.0E+0" keeps the exponent a
    // multiple of three (engineering), "00.00E+00" shows two integer digits.
    const places=Math.max(1,(integerDigits.match(/[0#?]/g)??[]).length);
    const engineering=places>1&&/[#?]/.test(integerDigits);
    const exponentFor=magnitude=>engineering?Math.floor(magnitude/places)*places:magnitude-(places-1);
    let power=number===0?0:exponentFor(Math.floor(Math.log10(number)));
    let parts=fixedDecimal(number/10**power,maximumDecimals);
    // Rounding can carry into a new digit (9.96 -> 10.0): move to the next exponent.
    if(number!==0&&parts.whole.length>places){
      power=exponentFor(Math.floor(Math.log10(number))+1);
      parts=fixedDecimal(number/10**power,maximumDecimals);
    }
    const {whole,fraction}=trim(parts.whole,parts.fraction);
    const sign=power<0?'-':exponent.code==='E+'?'+':'';
    body=whole.padStart(minimumInteger,'0')+point(fraction)+'E'+sign+String(Math.abs(power)).padStart(Math.max(1,afterExponent),'0');
  }else{
    let {whole,fraction}=trim(...Object.values(fixedDecimal(number,maximumDecimals)));
    if(whole==='0'&&minimumInteger===0)whole='';
    whole=whole.padStart(minimumInteger,'0');
    if(grouping)whole=whole.replace(/\B(?=(\d{3})+(?!\d))/g,',');
    body=whole+point(fraction);
    if(!body)body='0';
  }
  const render=part=>part.map(token=>token.literal??(token.code==='%'?'%':'')).join('');
  const before=render(tokens.slice(0,first));
  const afterTokens=tokens.slice(last+1);
  const after=exponent?render(tokens.slice(exponentAt+1)):render(afterTokens);
  return (negativeSign&&value<0&&Number(body.replace(/[^0-9.]/g,''))!==0?'-':'')+before+body+after;
}

/**
 * Format a cached numeric cell. Returns the formatted text, or null when the
 * format should not change the general display.
 */
export function formatSpreadsheetNumber(value,code,{date1904=false}={}){
  if(!Number.isFinite(value)||typeof code!=='string'||!code||code.length>500)return null;
  if(/^general$/i.test(code.trim()))return generalNumber(value);
  const sections=splitSections(code);
  let section=sections[0],negativeSign=true;
  if(value<0&&sections.length>1){section=sections[1];negativeSign=false;}
  else if(value===0&&sections.length>2)section=sections[2];
  // An empty section hides the value ("0;;" shows nothing for negatives and zero).
  if(section==='')return '';
  const tokens=tokenize(section);
  if(!tokens||tokens.some(token=>token.code==='@'))return null;
  if(tokens.some(token=>token.code==='general')){
    // "General" with text around it: keep the text.
    if(tokens.some(token=>token.code!==undefined&&token.code!=='general'))return generalNumber(value);
    const shown=generalNumber(negativeSign?value:Math.abs(value));
    return tokens.map(token=>token.literal??shown).join('');
  }
  try{
    if(tokens.some(isDateToken)){
      if(tokens.some(token=>token.code&&/^[0#?,%]$/.test(token.code)))return null;
      return formatDate(value,tokens.filter(token=>token.code!=='.'),date1904);
    }
    if(tokens.some(token=>token.code==='?'||token.literal==='/'))return null;
    return formatNumber(negativeSign?value:Math.abs(value),tokens,negativeSign);
  }catch{return null;}
}
