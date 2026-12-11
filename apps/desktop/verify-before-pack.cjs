const fs=require('node:fs');
const path=require('node:path');

module.exports=async function verifyBeforePack(){
  const configuration=JSON.parse(
    fs.readFileSync(
      path.join(__dirname,'package.json'),
      'utf8'
    )
  );

  const {
    readDashboardBuildInputs,
    verifyDashboardResources
  }=await import('./verify-dashboard-build.mjs');

  const inputs=await readDashboardBuildInputs({
    version:configuration.version
  });

  const dashboard=await verifyDashboardResources({
    ...inputs,
    root:path.join(
      __dirname,
      'dashboard-bundle'
    )
  });

  console.log(
    'Before-pack canonical dashboard verified:',
    dashboard.digest,
    dashboard.manifest.files.length,
    'assets'
  );
};
