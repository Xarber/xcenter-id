import {
  validateReleaseSequence
} from './web-bundle.mjs';

// Allocate non-overlapping sequence ranges to workflow
// runs. Reruns receive distinct sequence numbers.
export function ciReleaseSequence(runNumber,attempt){
  if(typeof runNumber!=='string'||
     !/^[1-9]\d*$/.test(runNumber)||
     typeof attempt!=='string'||
     !/^[1-9]\d*$/.test(attempt))
    throw new Error('Invalid CI release sequence inputs');

  const run=Number(runNumber);
  const retry=Number(attempt);

  if(!Number.isSafeInteger(run)||
     !Number.isSafeInteger(retry)||
     retry>999)
    throw new Error('Invalid CI release sequence inputs');

  return validateReleaseSequence(run*1000+retry);
}
