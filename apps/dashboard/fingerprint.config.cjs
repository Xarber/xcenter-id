const fs=require('node:fs');
const path=require('node:path');

const nativeScripts=fs.readdirSync(
  path.join(__dirname,'scripts')
).filter(name=>
  /^prepare-(ios|android)-.*\.(mjs|js|cjs)$/.test(name)
).sort();

module.exports={
  extraSources:[
    ...nativeScripts.map(name=>({
      type:'file',
      filePath:'scripts/'+name,
      reasons:['xcenterNativePreparation']
    })),
    {
      type:'file',
      filePath:'scripts/configure-ios-share-group.py',
      reasons:['xcenterShareSigningConfiguration']
    },
    {
      type:'file',
      filePath:'certs/mobile-update-certificate.pem',
      reasons:['xcenterMobileSigningIdentity']
    },
    {
      type:'file',
      filePath:'fingerprint.config.cjs',
      reasons:['xcenterRuntimePolicy']
    }
  ]
};
