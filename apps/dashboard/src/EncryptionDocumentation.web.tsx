import {accountMessage} from './account-locale';
import {ArrowLeft, Database, KeyRound, LockKeyhole, ShieldCheck} from 'lucide-react';

export default function EncryptionDocumentation(){
  return <main className="xc-main xc-docs" style={{maxWidth:900}}>
    <a className="xc-text-link" href="/docs"><ArrowLeft size={16}/> {accountMessage('shDevDocs',"Developer documentation")}</a>
    <h1>{accountMessage('uiEncryptionAndAdvancedDataProtection',"Encryption and Advanced Data Protection")}</h1>
    <p>{accountMessage('uiEncryptionOverview',"Standard storage uses server-managed encryption. Advanced Data Protection (ADP) is a separate, opt-in design with a client-encrypted pilot. ADP is currently unavailable to production accounts.")}</p>
    <section className="xc-card xc-pad xc-stack" id="standard-encryption">
      <div className="xc-row-head"><LockKeyhole size={20}/><h2>{accountMessage('uiStandardEncryption',"Standard encryption")}</h2></div>
      <p>{accountMessage('uiProductionEncryptionHint',"Production APIs use HTTPS. The service encrypts hosted record payloads, uploaded file content and file-transfer chunks at rest with AES-256-GCM. It checks app and account permissions before returning decrypted content. The encrypted storage also covers profile and mailbox payloads.")}</p>
      <p>{accountMessage('uiEncryptionMetadataHint',"Identifiers, quotas, timestamps, routing data and permission indexes can remain visible to the service. Public fields and records are readable through the public API only when explicitly published. External mail follows standard email transport and delivery rules.")}</p>
    </section>
    <section className="xc-card xc-pad xc-stack" id="trusted-devices">
      <div className="xc-row-head"><KeyRound size={20}/><h2>{accountMessage('uiTrustedDevicesAndRecovery',"Trusted devices and recovery")}</h2></div>
      <p>{accountMessage('uiAdpUnlockHint',"ADP separates signing in from unlocking protected data. In the pilot, a client creates the vault key and stores an encrypted recovery envelope. A trusted device can approve a new device or grant a temporary browser access to one named collection. The issuer receives ciphertext and tightly scoped approval proofs.")}</p>
      <p>{accountMessage('uiAdpRecoveryHint',"Recovery requires an enrolled device or the recovery key. Signing in to X-Center ID or recovering access by email alone cannot unlock protected content. The pilot supports device revocation, key rotation and recovery tests. Native key custody and production migration are still in development.")}</p>
    </section>
    <section className="xc-card xc-pad xc-stack" id="app-compatibility">
      <div className="xc-row-head"><ShieldCheck size={20}/><h2>{accountMessage('uiAppCompatibility',"App compatibility")}</h2></div>
      <p>{accountMessage('uiAdpSettingsPath',"Developer Apps → Manage app storage → Edit database settings exposes")} <strong>{accountMessage('uiThisAppSupportsProtectedStorage',"This app supports protected storage")}</strong> {accountMessage('uiAdpDeclarationHint',"for active secure registrations. The declaration defaults off. It records compatibility and does not enable ADP, move data or give an app encryption keys.")}</p>
      <p>{accountMessage('uiStandardSdkStorageHint',"Existing SDK sign-in, records and files continue to use standard storage. A future protected integration needs user consent and a supported protected-data interface. An app receives only the selected data it is allowed to use. The current public SDK does not provide production ADP reads or writes.")}</p>
    </section>
    <section className="xc-card xc-pad xc-stack" id="snapshots">
      <div className="xc-row-head"><Database size={20}/><h2>{accountMessage('uiBackupsAndHashes',"Backups and hashes")}</h2></div>
      <p>{accountMessage('uiSnapshotProtectionHint',"Existing app snapshots use standard encryption. The backup ID identifies one snapshot. Its SHA-256 fingerprints the captured manifest, including the policy and stored record/file versions. It is separate from the SHA-256 of an individual file’s bytes.")}</p>
      <a href="/docs/sdk/list-app-backups">{accountMessage('uiBackupAPIAndResponseFields',"Backup API and response fields")}</a>
    </section>
    <a href="https://github.com/Xarber/xcenter-id/blob/testing/docs/ADVANCED_DATA_PROTECTION.md">{accountMessage('uiADPDesignAndPilotStatus',"ADP design and pilot status")}</a>
  </main>;
}
