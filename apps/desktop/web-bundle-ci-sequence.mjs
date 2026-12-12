import {
  validateReleaseSequence
} from './web-bundle.mjs';

// Testing keeps its existing range. The production workflow has its own run counter.
const productionSequenceBase=100_000_000;

export function ciReleaseSequence(runNumber,attempt,production=false){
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

  const sequence=run*1000+retry;
  if(!production&&sequence>=productionSequenceBase)
    throw new Error('Testing sequence overlaps the production range');
  return validateReleaseSequence(sequence+(production?productionSequenceBase:0));
}
