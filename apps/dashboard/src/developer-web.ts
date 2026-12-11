export type DeveloperIdentity={name:string;githubProfile?:string;status:'unverified'|'requested'|'verified'};
export const appEmailRestrictions=[
  ['deny_removed_email','Require an active verified address'],
  ['deny_xcenter_email','Exclude X-Center ID mailboxes'],
  ['deny_hide_my_email','Exclude Hide My Email addresses'],
] as const;
export type ClaimRequirements={email:boolean;age_range:boolean}&Partial<Record<typeof appEmailRestrictions[number][0],boolean>>;
export function permissionDraft(saved?:ClaimRequirements):ClaimRequirements{
  return {...optionalClaims,...Object.fromEntries(appEmailRestrictions.map(([key])=>[key,!!saved?.[key]])),...saved};
}
export const optionalClaims:ClaimRequirements={email:false,age_range:false};
export type AppRegistration={id:string;name:string;description:string;repository:string;icon:string|null;callbacks:string[];
  callback:string;callbackApproved?:boolean;native?:boolean;local?:boolean;client?:string;status:'active'|'pending'|'revoked';verified?:boolean;requirements?:ClaimRequirements};

export async function developerApi(path:string,body?:object,method=body?'POST':'GET',signal?:AbortSignal){
  const response=await fetch('/account/developer/'+path,{
    method,signal,cache:'no-store',headers:{'X-AuthNJS-Request':'developer-portal',...(body?{'Content-Type':'application/json'}:{})},
    ...(body?{body:JSON.stringify(body)}:{}),
  });
  const value=await response.json().catch(()=>null);
  if(!response.ok)throw new Error(value?.error??'X-Center ID could not complete this request.');
  return value;
}
export async function readAppIcon(file:File){
  if(file.size>12*1024**2||!['image/png','image/jpeg','image/webp'].includes(file.type))throw new Error('Choose a PNG, JPEG or WebP under 12 MB.');
  const url=URL.createObjectURL(file);
  try{
    const image=new Image();
    image.src=url;
    await image.decode();
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=88;
    const ratio=88/Math.max(image.naturalWidth,image.naturalHeight);
    const width=image.naturalWidth*ratio;
    const height=image.naturalHeight*ratio;
    canvas.getContext('2d')?.drawImage(image,(88-width)/2,(88-height)/2,width,height);
    return canvas.toDataURL('image/png').split(',')[1];
  }finally{URL.revokeObjectURL(url);}
}
