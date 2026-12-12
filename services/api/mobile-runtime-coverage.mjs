import assert from 'node:assert/strict';

export const mobileVariants={
  ios:['ios-device','ios-simulator'],
  android:['android-apk','android-aab'],
};

export function mobileRuntimeCoverage(receipt){
  const targets=[];
  for(const [platform,variants] of Object.entries(mobileVariants)){
    const primary=receipt.platforms?.[platform]?.runtimeVersion;
    assert.equal(receipt.nativeRuntimeTargets?.[variants[0]]?.runtimeVersion,primary,'Installed native runtime mismatch');
    const runtimes=new Set();
    for(const variant of receipt.allNativeRuntimes===true?variants:variants.slice(0,1)){
      const runtime=receipt.nativeRuntimeTargets?.[variant]?.runtimeVersion;
      assert.match(runtime,/^[a-f0-9]{40,64}$/);
      runtimes.add(runtime);
    }
    for(const runtimeVersion of runtimes)targets.push({platform,runtimeVersion});
  }
  return targets;
}
