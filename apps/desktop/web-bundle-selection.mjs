// SPDX-License-Identifier: AGPL-3.0-only

import {
  compareBundleReleases,
  compatibleBundle
} from './web-bundle.mjs';

const priorities=Object.freeze({
  active:3,
  packaged:2,
  cached:1
});

function validDigest(value){
  return typeof value==='string'&&
    /^[a-f0-9]{64}$/.test(value);
}

function checkCandidate(candidate,sources){
  if(!candidate||
     !sources.includes(candidate.source)||
     !validDigest(candidate.digest)||
     !candidate.manifest)
    throw new Error('Invalid verified bundle candidate');

  compareBundleReleases(
    candidate.manifest,
    candidate.manifest
  );

  return candidate;
}

// This module makes selection decisions only.
// Every candidate must come from the trusted verifier.
// A hosted manifest is not a verified local installation.

export function selectLocalBundle(candidates,runtime){
  if(!Array.isArray(candidates))
    throw new Error('Invalid local bundle candidates');

  const compatible=candidates
    .map(candidate=>checkCandidate(
      candidate,
      ['active','packaged','cached']
    ))
    .filter(candidate=>
      compatibleBundle(candidate.manifest,runtime)
    )
    .sort((a,b)=>
      compareBundleReleases(
        b.manifest,
        a.manifest
      )||
      priorities[b.source]-priorities[a.source]
    );

  const selected=compatible[0]??null;

  if(!selected){
    return {
      selected:null,
      conflict:false
    };
  }

  const sameRelease=compatible.filter(candidate=>
    compareBundleReleases(
      candidate.manifest,
      selected.manifest
    )===0
  );

  const conflict=new Set(
    sameRelease.map(candidate=>candidate.digest)
  ).size>1;

  if(conflict){
    // Retain a verified known-good or packaged baseline.
    // Never choose between ambiguous cached releases.
    const trustedBaseline=sameRelease.find(candidate=>
      candidate.source==='active'||
      candidate.source==='packaged'
    )??null;

    return {
      selected:trustedBaseline,
      conflict:true
    };
  }

  return {
    selected,
    conflict:false
  };
}

export function evaluateHostedBundle({
  hosted,
  local,
  runtime,
  highWater=null
}){
  if(!hosted)
    return {action:'keep-local',reason:'unavailable'};

  checkCandidate(hosted,['hosted']);

  if(!compatibleBundle(hosted.manifest,runtime))
    return {action:'keep-local',reason:'incompatible'};

  if(local)
    checkCandidate(local,[
      'active','packaged','cached'
    ]);

  if(highWater){
    if(!validDigest(highWater.digest))
      throw new Error('Invalid bundle high-water digest');

    const order=compareBundleReleases(
      hosted.manifest,
      highWater
    );

    if(order<0)
      return {action:'keep-local',reason:'downgrade'};

    if(order===0&&hosted.digest!==highWater.digest)
      return {
        action:'keep-local',
        reason:'version-conflict'
      };
  }

  if(local){
    const order=compareBundleReleases(
      hosted.manifest,
      local.manifest
    );

    if(order<0)
      return {
        action:'keep-local',
        reason:'local-newer'
      };

    if(order===0)
      return {
        action:'keep-local',
        reason:hosted.digest===local.digest
          ?'current'
          :'version-conflict'
      };
  }

  // This is authorization to stage a candidate only.
  // Never activate based on this decision alone.
  return {
    action:'download',
    reason:local?'hosted-newer':'no-local-bundle'
  };
}
