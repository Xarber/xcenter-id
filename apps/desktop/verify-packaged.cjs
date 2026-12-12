const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

module.exports=async function verifyPackaged(context){
  const configuration=JSON.parse(
    fs.readFileSync(
      path.join(__dirname,'package.json'),
      'utf8'
    )
  );

  const resourceDirectory=
    context.electronPlatformName==='darwin'
      ?path.join(
        context.appOutDir,
        context.packager.appInfo.productFilename+'.app',
        'Contents',
        'Resources'
      )
      :path.join(context.appOutDir,'resources');

  if(context.electronPlatformName==='darwin'){
    const originalHelper=path.join(
      __dirname,'macos','xid-airplay'
    );

    const packagedHelper=path.join(
      resourceDirectory,'xid-airplay'
    );

    assert.ok(
      fs.statSync(packagedHelper).isFile(),
      'Native AirPlay helper missing'
    );

    assert.ok(
      (fs.statSync(packagedHelper).mode&0o111)!==0,
      'Native AirPlay helper not executable'
    );

    assert.ok(
      fs.readFileSync(packagedHelper).equals(
        fs.readFileSync(originalHelper)
      ),
      'Packaged AirPlay helper differs from build'
    );
  }

  const archive=path.join(
    resourceDirectory,
    'app.asar'
  );

  assert.ok(
    fs.statSync(archive).isFile(),
    'Packaged application archive unavailable'
  );

  const imported=await import('@electron/asar');
  const asar=imported.default??imported;

  const entries=new Set(
    asar.listPackage(archive).map(
      name=>name.replace(/\\/g,'/')
        .replace(/^\/+/,'')
    )
  );

  const required=new Set([
    configuration.main,
    ...configuration.build.files.filter(
      name=>typeof name==='string'&&
        !/[*?![\]{}]/.test(name)&&
        fs.existsSync(path.join(__dirname,name))&&
        fs.statSync(path.join(__dirname,name)).isFile()
    )
  ]);

  required.add('finder.mjs');
  required.add('finder-timing.mjs');

  const missing=[...required].filter(
    name=>!entries.has(name)
  );

  assert.equal(
    missing.length,
    0,
    'Missing packaged runtime files: '+missing.join(', ')
  );

  for(const name of required){
    const original=fs.readFileSync(
      path.join(__dirname,name)
    );

    const packaged=asar.extractFile(
      archive,name
    );

    // Electron Builder may rewrite package.json.
    if(name!=='package.json'){
      assert.ok(
        Buffer.from(packaged).equals(original),
        'Packaged runtime differs from source: '+name
      );
    }
  }

  const {
    readDashboardBuildInputs,
    verifyDashboardResources
  }=await import('./verify-dashboard-build.mjs');

  const inputs=await readDashboardBuildInputs({
    version:configuration.version
  });

  const original=await verifyDashboardResources({
    ...inputs,
    root:path.join(
      __dirname,
      'dashboard-bundle'
    )
  });

  const installed=await verifyDashboardResources({
    ...inputs,
    root:path.join(
      resourceDirectory,
      'dashboard-bundle'
    )
  });

  assert.equal(
    installed.digest,
    original.digest
  );

  const originalSigned=original.signedManifest();
  const installedSigned=installed.signedManifest();

  assert.ok(
    installedSigned.manifestBytes.equals(
      originalSigned.manifestBytes
    )
  );

  assert.ok(
    installedSigned.signature.equals(
      originalSigned.signature
    )
  );

  console.log(
    'After-pack canonical dashboard verified:',
    installed.digest,
    installed.manifest.files.length,
    'assets'
  );

  console.log(
    'Packaged runtime verification passed:',
    required.size,
    'files'
  );
};
