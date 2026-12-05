export const emailRestrictions=['deny_removed_email','deny_xcenter_email','deny_hide_my_email'];

export function validClaimRequirements(input){
  return !!input&&typeof input.email==='boolean'&&typeof input.age_range==='boolean'&&
    emailRestrictions.every(key=>input[key]===undefined||typeof input[key]==='boolean');
}

export function appEmailPolicy(brand){
  if(!brand?.verified)return [];
  return emailRestrictions.filter(key=>brand.requirements?.[key]);
}

export function permitsAppEmail(policy,kind,active=true){
  if(!active&&policy.includes('deny_removed_email'))return false;
  if(kind==='primary')return !policy.includes('deny_xcenter_email');
  if(kind==='masked')return !policy.includes('deny_hide_my_email');
  return true;
}

export const emailRestrictionLabels={
  deny_removed_email:'The address must stay verified and active in your profile.',
  deny_xcenter_email:'X-Center ID mailbox addresses aren’t accepted.',
  deny_hide_my_email:'Hide My Email addresses aren’t accepted.',
};
