import assert from 'node:assert/strict';
import {backupContents,backupFileModes} from './app-backups.ts';
import { test } from 'node:test';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import { accountMessage,accountLocale,setAccountLanguage,formatAccountMessage,verificationBadge,localizedProblem } from './account-locale.ts';

test('the first-party native account entry uses all six catalogs, including fallback errors',()=>{
  const entry='../../../packages/expo/index.tsx';
  const source=readFileSync(new URL(entry,import.meta.url),'utf8');
  const keys=new Set(Array.from(source.matchAll(/\bt\('([^']+)'/g),match=>match[1]));
  for(const key of ['shUsername','shContinue','shVerifyCode','shEmailCode','shEmailLocked','shOtherDevice','shPasskeySignIn','naMailFailed']){
    assert.ok(keys.has(key),key);
  }
  for(const key of keys){
    for(const locale of ['en','it','es','fr','de','pt']){
      const value=accountMessage(key,'missing',locale);
      assert.notEqual(value,'missing',key+' '+locale);
      assert.ok(value.trim(),key+' '+locale);
    }
  }
  const report=execFileSync(process.execPath,['scripts/audit-untranslated.mjs','--json',entry],{
    cwd:new URL('../',import.meta.url),encoding:'utf8',
  });
  assert.deepEqual(JSON.parse(report),[]);
});

test('system locale resolves once per render burst and updates on clock changes or language selection',t=>{
  let time=100000,locale='it-IT',reads=0;
  t.mock.method(Date,'now',()=>time);
  t.mock.method(Intl,'DateTimeFormat',()=>({resolvedOptions:()=>{reads++;return {locale};}}));
  t.after(()=>{setAccountLanguage('en');setAccountLanguage('system');});
  setAccountLanguage('en');setAccountLanguage('system');
  for(let i=0;i<500;i++){
    setAccountLanguage('system');
    assert.equal(accountMessage('uiRotateLeft',''),'Ruota a sinistra');
  }
  assert.equal(reads,1);
  locale='de-DE';time+=1000;
  assert.equal(accountLocale(),'de-DE');
  locale='fr-FR';time-=10;
  assert.equal(accountLocale(),'fr-FR');
  setAccountLanguage('pt');
  assert.equal(accountLocale(),'pt');
  locale='es-ES';setAccountLanguage('system');
  assert.equal(accountLocale(),'es-ES');
  assert.equal(reads,4);
});

test('screen messages retain every placeholder in all supported languages',()=>{
  const source=readFileSync(new URL('./account-locale.ts',import.meta.url),'utf8');
  const keys=new Set(Array.from(source.matchAll(/^    (ui\w+):/gm),match=>match[1]));
  const placeholders=text=>text.match(/\{[a-zA-Z]+\}/g)?.sort()??[];
  assert.ok(keys.has('uiAdpRecoveryHint'));
  for(const key of keys){
    const original=accountMessage(key,'','en');
    assert.ok(original,key);
    for(const locale of ['it','es','de','fr','pt']){
      const label=accountMessage(key,'',locale);
      assert.ok(label.trim(),key+' '+locale);
      assert.deepEqual(placeholders(label),placeholders(original),key+' '+locale);
    }
  }
  assert.equal(accountMessage('uiRotateLeft','','it-IT'),'Ruota a sinistra');
  assert.equal(accountMessage('uiIncludedReleaseCount','','de-DE'),'Enthält alle {count} Versionen in diesem Zeitraum.');
  assert.equal(accountMessage('uiSaveSharing','','es-ES'),'Guardar uso compartido');
});

test('uses regional language catalogs and falls back to English', () => {
  assert.equal(accountMessage('birthday','Birthday','it-IT'),'Data di nascita');
  assert.equal(accountMessage('mail','Mail','pt-BR'),'E-mail');
  assert.equal(accountMessage('olderEmail','Load older email','it-IT'),'Carica email precedenti');
  assert.equal(accountMessage('confirmEmailDeletion','Confirm permanent deletion','fr-CA'),'Confirmer la suppression définitive');
  assert.equal(accountMessage('greeting','Hello, {name}','it-IT'),'Ciao, {name}');
  assert.equal(accountMessage('verifiedOther','','de-DE'),'{count} bestätigte E-Mail-Adressen');
  assert.equal(accountMessage('files','Files','ja-JP'),'Files');
  assert.equal(accountMessage('untranslated','Fallback','fr-FR'),'Fallback');
});

test('tracking access and update diagnostics use the selected language',()=>{
  for(const locale of ['it','es','fr','de','pt']){
    assert.notEqual(accountMessage('readUpdate','',locale),'Read and update');
    assert.notEqual(accountMessage('updateDiagnostics','',locale),'Update diagnostics');
    assert.notEqual(accountMessage('lowBattery','',locale),'Low battery (20%)');
  }
});

test('tracked item, friend and contact link messages are translated',()=>{
  const keys=['markHere','useLocationTitle','useLocationDetail','useLocation','clearLocation','locationFailed','showMap','itemLocation','openMaps',
    'batteryValue','sharedBy','invalidItem','itemSaveFailed','itemsRefreshFailed','alertsUnavailable','backgroundAlerts','alertFriend','alertApps','alertLowBattery','alertUpdated','yourItems','sharedWithYou','newItem','editItem',
    'frActionFailed','frInviteHelp','frCreateInvite','frEnterCode','frRequestSent','frUsername','frSendRequest','frLoading','frAccept','frDecline','frShareInvite','frAcceptInvite','frCopyCode','frCopyLink','frCreating','frInviteFrom','frAcceptInvitation','frConfirmRemove','frRemove','frNoShared','frDownload','frYouShared','frShareHint','frRevoke','frChooseApp','frMorePlaces','frPlaceShared','frSharePlace','frFromUser','frToUser','clClose','clLink','clLinked','clUnlink','clUnlinkDav','clExplain','clLoading','clEmpty','clTruncated','clDuplicate','clFailed','clBook','clOtherBooks','dcReadFailed','dcUpdateFailed','dcLinked','dcChange','dcLink','itemsSummary','friendsSummary',
    'shTagline','shTaglineDetail','shSigningInto','shCancelAdd','shReturnActive','shSelectAccount','shCreateTitle','shSignInTitle','shCreateHelp','shSignInHelp','shUsername','shWaitingPasskey','shCreatePasskey','shSendEmailSignIn','shIncomingHelp','shOpenEmail','shRequestExpired','shWaitingEmail','shOtherMethod','shEmailCode','shCodeHelp','shVerifying','shVerifyCode','shChooseHow','shSignIn','shEmailLocked','shUsePasskey','shEmailMeCode','shYourUsername','shCheckingUsername','shContinue','shBack','shOr','shPasskeySignIn','shExpiredHelp','shContactSupport','shHaveAccount','shNewHere','shCreateAccount','shOtherDevice','shActionFailed','shReconnectSession','shVerifyingEmail','shEmailVerified','shOfflineSaved','shServiceDown','shPasskeyCanceled','shSignInFailed','shNoAccount','shVersionUnavailable','shVersionHistory','shLoadingNav','shLoadingAccount','shLocked','shUnlock','shReturnApp','shCheckAgain','shSignOut','shMatchingAccount','shFinderBelongs','shOpenDashboard','shDeviceSignIn','shSigningInAs','shSwitchAccount','shStartFromApp','shPasskeySaved','shSetupProfile','shSetupHelp','shInternetAccounts','shManageInternet','shDesktopSettings','shDesktopHelp','shOpenDesktop','shApp','shAppHelp','shOpenInApp','shFeedback','shIntroHelp','shViewIntro','shViewChangelog','shWebApp','shDeleteAccount','shDeleteHelp','shDeleteWarning','shDeleteConfirm','shDeleteForever','shShortcuts','shCloseSidebar','shOpenSidebar','shOpenSettings','shOpenProfile','shSections','shReconnect','shMainScreens','shSupportSummary','shInternetSummary','shProfileSummary','shDevicesTitle','shDevicesSummary','shSecuritySummary','shAppsSummary','shPermissionsSummary','shStorageSummary','shCalendarSummary','shContactsSummary','shFilesTitle','shFilesSummary','shMailSummary','shSettingsSummary',
    'naSignInRequested','naReviewBrowser','naReviewRequest','naAuthOpenFailed','naLinkExpired','naOpenPage','naOpenInBrowser','naOpenPageButton','naPageFailed','naRestoreFailed','naSwitchFailed','naSignInFailed','naSignOutFailed','naDeleteFailed','naEnrollFailed','naStillOffline','naRemoveOfflineFailed','naOpening','naCheckFailed','naDeleteWarning','naDeleteLabel','naDeleteTitle','naCannotUndo','naDelete','naDone','naTheme','naLanguage','naSystemTheme','naSystemLanguage','naLight','naDark','naFollowDevice','naAppearance','naPrefsSaved',
    'shDevDocs'];
  for(const key of keys){
    const english=accountMessage(key,'missing','en-US');
    assert.notEqual(english,'missing',key);
    for(const locale of ['it-IT','es-ES','fr-FR','de-DE','pt-BR']){
      const translated=accountMessage(key,'missing',locale);
      assert.notEqual(translated,english,key+' '+locale);
      for(const slot of english.match(/\{\w+\}/g)??[])assert.ok(translated.includes(slot),key+' '+locale+' keeps '+slot);
    }
  }
});

test('passkey, introduction and library viewer messages are translated',()=>{
  const keys=[
    'pkPrefSaved','pkHelp','pkEmailCodes','pkEmailCodesHelp','pkEmailSend','pkEmailSendHelp','pkEmailSendHelpShort','pkOffDefault','pkNeedEmail',
    'pkNeedEmailShort','pkSignInEmail','pkSignInEmailValue','pkChange','pkChangeEmail','pkVerifiedEmail','pkChooseEmail','pkChooseSignInEmail',
    'pkSameAddress','pkEmailLimits','pkSave','pkRename','pkRemove','pkConfirmRemoval','pkRevokedSignaled','pkRevokedManual','pkNameSaved','pkName',
    'pkSaveName','pkAdded','pkAdd','pkAddSecure','pkAddedOn','pkRemoveTitle','pkRemoveBody','pkRemoved','pkRenamed','pcTitle','pcHelp','pcUpdating',
    'pcUpdate','pcDone','pcManual','pcReturn','inStep','inSkip','inOpenApp','inScreenshotAlt','inOverviewTitle','inOverview','inAppsTitle','inApps',
    'inPermissionsTitle','inPermissions','inDevTitle','inDev','libPhotos','libMusic','libRecordings','libNotes','libPdfs','libCode','libZip',
    'libApps','libVector','libSpreadsheets','libPresentations','libModels','libLibrary','libFolder','libAddTo','lvFavoriteFailed',
    'lvFavoriteRefreshFailed','lvDraftConflict','lvLoadFailed','lvMicUnavailable','lvRecordingFailed','lvNoteFailed','lvSaveChangesFailed',
    'lvSaveFileFailed','lvPlaybackFailed','lvFormatUnsupported','lvPrepareFailed','lvPlayFailed','lvShuffleFailed','lvEmpty','lvEmptyHelp',
    'lvEmptyHelpShort','lvItemsOther','lvAllFiles','lvFavoritesOnly','lvNewNote','lvStopSave','lvRecord','lvNoteName','lvNoteNameHint','lvCreateNote',
    'lvCreate','lvNoFiles','lvNoFavorites','lvLibraryFiles','lvFavoriteFile','lvFavorite','lvRenameFailed','lvFileName','lvConfirmRename','lvConfirm',
    'lvCancelRename','lvBackToFiles','lvBackToLibrary','lvRemoveFavorite','lvAddFavorite','lvUseScroll','lvWrapLong','lvScroll','lvWrap','lvRename',
    'lvRenameName','lvShare','lvShareName','lvMove','lvMoveName','lvCopiedCode','lvCopyCode','lvCopy','lvExitFull','lvFull','lvDownload',
    'lvDownloading','lvRemoveLocal','lvKeepDownloaded','lvReplace','lvReplaceName','lvReplaceFile','lvDeleteName','lvShowArtwork','lvShowLyrics',
    'lvSeek','lvPosition','lvShuffle','lvPrevTrack','lvNextTrack','lvPrevious','lvNext','lvPlay','lvRepeatOff','lvRepeatAll','lvRepeatOne',
    'lvAirPlay','lvMute','lvUnmute','lvOpeningCopy','lvPrevDoc','lvOpenTab','lvNextDoc','lvVectorPreview','lvLoadingVector','lvZoomOut','lvResetZoom',
    'lvZoomIn','lvAppDetails','lvReadingApp','lvPlatform','lvPackageFormat','lvBundleId','lvPublisher','lvAppUnavailable','lvReadingArchive',
    'lvEntriesOne','lvEntriesOther','lvSize','lvCompressed','lvMethod','lvModified','lvEncrypted','lvLoading','lvSave','lvSaving','lvEdit',
    'lvEditNote','lvEditFile','lvFullEditor','lvEditorLabel','lvFileContents','lvDismissKeyboard','lvFileOptions','lvUnavailableOffline',
    'lvVectorUnavailable','lvArchiveFailed','lvEmptyFile'];
  for(const key of keys){
    const english=accountMessage(key,'missing','en-US');
    assert.notEqual(english,'missing',key);
    for(const locale of ['it-IT','es-ES','fr-FR','de-DE','pt-BR']){
      const translated=accountMessage(key,'missing',locale);
      assert.notEqual(translated,english,key+' '+locale);
      for(const slot of english.match(/\{\w+\}/g)??[])assert.ok(translated.includes(slot),key+' '+locale+' keeps '+slot);
    }
  }
});

test('files page, destination picker, document preview, devices and authorized app messages are translated',()=>{
  const keys=[
    'fiActionFailed','fiSearchFriends','fiSelectionUpdated','fiEditedCopy','fiDownloadUnavailable','fiFolderCreated','fiHiddenSecureFolder',
    'fiSecureFolder','fiMoved','fiSelect','fiDownloadOriginal','fiRemoveConfirm','fiItemRemoved','fiSaveName','fiLoadingStorage','fiLoadingFiles',
    'fiBackToFiles','fiAppFolderUnavailable','fiLoadingFolder','fiAccountStorage','fiPrivateFiles','fiStorageHelp','fiUploadsHelp','fiStorageUsed',
    'fiCatAccount','fiCatSecurity','fiCatApps','fiCatOther','fiAppContainers','fiRefreshing','fiCurrentFolder','fiYourFiles','fiCancelDownload',
    'fiSelectAll','fiDeselectAll','fiSecureFolderSettings','fiFolderSettings','fiDownloadArchive','fiAddPhotos','fiAddFiles','fiUploadFiles',
    'fiAllPhotos','fiFileRenamed','fiFileRemoved','fiSelectionActions','fiSelectedOne','fiSelectedOther','fiRemoveSelectedOne',
    'fiRemoveSelectedOther','fiFilesOnlyHint','fiSecureSelectionHint','fiMoveSelected','fiShareSelected','fiNoMatchingFriends','fiNoFriends',
    'fiAdded','fiNewFolderName','fiNewFolder','fiFolderName','fiFolderRenamed','fiActionsFor','fiRemoveFolderConfirm','fiFolderRemovedPasskeys',
    'fiFolderContentsRemoved','fiRemoveFolderName','fiUploadProgress','fiCancelUpload','fiViewName','fiConfirmRemoveName','fiRemoveName',
    'fiInviteHint','fiAccessGranted','fiShareWith','fiNoFavoritePhotos','fiFolderEmpty','fiRenameFile','fiShareFile','fiPhotoPreview',
    'fiPhotoOptions','fiShowControls','fiHideControls','fiExportFailed','fiPhotoUnavailable','fiShareOriginal','fiUnfavorite','fiDeletePhoto',
    'fiPhotoActions','fiEditMedia','fiExportFrame','fiShareWithFriend','fiDeletePhotoConfirm','fiPartial','fiWifiUnconfirmed','fiKeepFailed',
    'fiRemoveDownloadFailed','fiDownloaded','fiDownloading','fiSavedOpenFailed','fiOpeningSaved','dpDestinationFolder','dpParentFolder',
    'dpNoSubfolders','dpDestination','dpMoveHere','dpAudioLibrary','ldLoading','ldOpenFailed','ldWorksheet','ldShowFormulas','ldShowValues',
    'ldTruncated','ldPrevSlide','ldNextSlide','ldSlideOf','ldThumbnails','ldLayout','ldText','ldNoText','ldNotes','ldHideNotes','dvTitle','dvHelp',
    'dvEnterCode','dvLoading','dvSignedIn','dvThisDevice','dvSignedOut','dvConfirmSignOut','caTitle','caLoading','caEmpty','caLastAuthorized',
    'caManageData','caUnlinkWarning','caUnlinked','caConfirmUnlink','caUnlink','caSignOutTitle','caSignOutBody','caSignedOut','caSignOutAll',
    'dlgConfirm','dpOpen'];
  for(const key of keys){
    const english=accountMessage(key,'missing','en-US');
    assert.notEqual(english,'missing',key);
    for(const locale of ['it-IT','es-ES','fr-FR','de-DE','pt-BR']){
      const translated=accountMessage(key,'missing',locale);
      assert.notEqual(translated,english,key+' '+locale);
      for(const slot of english.match(/\{\w+\}/g)??[])assert.ok(translated.includes(slot),key+' '+locale+' keeps '+slot);
    }
  }
});

test('phone profile, files, friends, admin and mail messages are translated',()=>{
  const keys=[
    'nfMoveToFolder','nfPhotoLibrary','nfTakePhoto','nfChooseFile','nfChoosePhoto','nfAdminRequired','nfProfilePhoto','nfCompleteProfile',
    'nfRemovePhoto','nfGivenName','nfSurname','nfSaveProfile','nfProfileSaved','nfAgeGroup','nfNotSet','nfBirthdayNotSet','nfEditProfile',
    'nfChangeUsername','nfUsernameChange','nfUsernameHelp','nfAwaitingAdmin','nfAwaitingYou','nfConfirmRequest','nfCancelRequest',
    'nfNewUsername','nfRequestChange','nfVerifiedEmail','nfUnverifiedEmail','nfManageEmails','nfPublicProfile','nfSignOutDevice',
    'nfSignOutDeviceTitle','nfSignOutDeviceBody','nfNoAppsYet','nfManagePermissions','nfUnlinkTitle','nfManageDeveloperApps',
    'nfAppNoLongerLinked','nfLoadingPermissions','nfAnotherApp','nfPreviouslyShared','nfAccessRevoked','nfNoApps','nfStorageBreakdown',
    'nfRemoveFolderTitle','nfRemoveFolderBody','nfRemoveFileTitle','nfRemoveFileBody','nfFolderRemoved','nfSetPin','nfUnlockName','nfPinHelp',
    'nfFolderPin','nfUnlock','nfUnhideFolder','nfHideFolder','nfChangeLock','nfRemoveAuth','nfRemoveAuthTitle','nfRemoveAuthBody',
    'nfMakeSecure','nfConvertRegular','nfConvertLibrary','nfConvertTitle','nfConvertBody','nfRenameFolder','nfMoveFolder','nfDeleteFolder',
    'nfPassphraseHelp','nfFolderPassphrase','nfItemMoved','nfRemoveSelectedTitle','nfRemoveSelectedBody','nfInviteFriend','nfUploadName',
    'nfFriendRequest','nfShareInvitation','nfShareInviteLink','nfInviteAccepted','nfRemoveFriendTitle','nfRemoveFriendBody','nfFriendRemoved',
    'nfWithUser','nfNoPlaces','nfCancelSelection','nfSelectPlace','nfAuthenticate','nfUsernameRequests','nfNoConfirmed','nfConfirmedByHolder',
    'nfApproveChange','nfDeclineRequest','nfUsernameChanged','nfRequestDeclined','nfSupportInbox','nfUnverifiedSender','nfReply','nfSendReply',
    'nfReplyDelivered','nfRemoveRequest','nfRemoveRequestTitle','nfRemoveRequestBody','nfRequestRemoved','nfLoadingRequest','nfRefreshRequests',
    'nfNoSupport','nfIncomingEmail','nfAnsweredRequest','nfAccountRequest','nfSupportRequests','nfAllMessages','nfUnread','nfRead','nfFlagged',
    'nfAttachments','nfNewest','nfOldest','nfSender','nfMailDeleted','nfDeletePermanentlyTitle','nfDeleteMailOne','nfDeleteMailOther',
    'mailShowText','mailShowFormatted','mailLinkFailed','mailMore','mailClear','mailReset','mailSettings',
    'nfToAddress','nfVerifiedSender','nfEditDraft','nfForward','nfUnflag','nfFlag','nfMarkUnread','nfMarkRead','nfMoveToInbox','nfArchive',
    'nfMoveTo','nfDeletePermanently','nfMoveToTrash','nfRemoveFromTrash','nfDownloadAttachment','nfLoadingMessage','nfSendToXCenter',
    'nfFromAddress','nfUsePrimary','nfPlainText','nfFormatMessage','nfFormatHelp','nfAttachFile','nfSaveDraft','nfDraftSaved','nfSentNoCopy',
    'nfMailAccepted','nfMailAcceptedRefresh','nfNoMailbox','nfMailFolders','nfUnreadCount','nfAllMail','nfRefresh','nfDeleteEmptyFolder',
    'nfDeleteEmptyFolderTitle','nfRemoveNameQuestion','nfSaveFolder','nfSearchMail','nfFilterMail','nfSort','nfSortMail','nfLoadingMail',
    'nfNoMessages','nfSelectMessages','nfSelectAll','nfUnknownSender','nfRange','nfMailUnavailable','nfExternalLimits','nfUnlimited',
    'nfCreateAlias','nfMailClients','nfAliasName','nfCreateAddress','nfAliasCreated','nfAliasOnPremium','nfAliasOnPrivate','nfAliasOff',
    'nfCreatedByYou','nfAliasRejectBody','nfDisableAliasTitle','nfAliasDisabled','nfTurnOn','nfAliasEnabled','nfDeleteAddress',
    'nfDeleteAliasTitle','nfAliasDeleted','nfPreviewUnavailable','nfLoadingPhoto','nfActionFailed'];
  for(const key of keys){
    const english=accountMessage(key,'missing','en-US');
    assert.notEqual(english,'missing',key);
    for(const locale of ['it-IT','es-ES','fr-FR','de-DE','pt-BR']){
      const translated=accountMessage(key,'missing',locale);
      assert.notEqual(translated,english,key+' '+locale);
      for(const slot of english.match(/\{\w+\}/g)??[])assert.ok(translated.includes(slot),key+' '+locale+' keeps '+slot);
    }
  }
});

test('developer portal, developer documentation and admin user messages are translated',()=>{
  // Left out because a translation legitimately matches English: dpCallbackNumber and dpWeb (all languages),
  // dpWebsite and dpDnsName (German), dpNative (French).
  const keys=[
    'dpPeerTitle','dpPeerHelp','dpPeerEnable','dpPeerDiscovery','dpPeerDiscoveryHelp','dpPeerReference','dpPeerSaveFailed','dpTestRequests',
    'dpShowRequests','dpNoTestRequests','dpRegistered','dpProfileSaved','dpRegisteredApps','dpRegisterApp','dpManageProfile','dpLocalApp',
    'dpNativeApp','dpNoApps','dpLoadingApps','dpBackToApps','dpManageStorage','dpManageSharing','dpAppConfiguration','dpChooseIcon',
    'dpRemoveIcon','dpRemoveAppIcon','dpAppName','dpRepository','dpAppType','dpWebBackend','dpNativeHttps','dpLocalHosted','dpCallbacks',
    'dpLoopbackHelp','dpExactHttps','dpRemoveCallback','dpAddCallback','dpSaveProfile','dpRegisterSubmit','dpPermissionsSaved',
    'dpPermissionsHelp','dpRequireEmail','dpEmailRestricted','dpEmailOptional','dpRequireAge','dpEligibility','dpEligibilityShort',
    'dpEligibilityHelp','dpSavePermissions','dpCallbackApproved','dpActivateLocal','dpVerifyDomain','dpCanActivate','dpCopyDnsName',
    'dpCopyDnsCode','dpActivated','dpGetClientId','dpGetClientSecret','dpActivateLocalReg','dpVerifyActivate','dpSaveCredentials',
    'dpCopyClientId','dpCopyClientSecret','dpHideCredentials','dpClientId','dpChangeSecretTitle','dpGenerateSecret','dpRevokeSecret',
    'dpSecretStops','dpSecretCreated','dpSecretRevoked','dpGenerateClientSecret','dpRevokeClientSecret','dpDeleteConfirm','dpDeleted',
    'dpConfirmDelete','dpDeleteApp','dpCheckingAccess','dpSignInRequired','dpProfileLoadFailed','dpVerificationRequested',
    'dpDeveloperSaved','dpDeveloperSaveFailed','dpPermissionsSaveFailed','dpSubmitting','dpSubmitted','dpSubmitFailed','dpActivating',
    'dpCheckingDns','dpActivateFailed','dpDeleteFailed','dpChooseImage','dpBrandingSaved','dpBrandingFailed','dpNameFallback',
    'dpDeveloperName','dpProfilePriority','dpSelectedIcon','dpDeveloperProfile','dpVerificationReview','dpDisplayName','dpViewGithub',
    'dpGithubFailed','dpGithubUrl','dpBadgeWarning','dpSaveDeveloper','dpRequestVerification','dpDeveloperApps','dpPhoneIntro',
    'dpManageDeveloperProfile','dpRegisterNew','dpApplicationName','dpHttpsCallback','dpClientNative','dpClientWeb','dpNativeHelp',
    'dpSubmitReview','dpDeveloperLabel','dpScopesRequired','dpSaveBranding','dpCancelEditing','dpEditBranding','dpEditPermissions',
    'dpManageDatabase','dpManageOnWeb','dpPortalFailed','dpDeleteNotice','dpSecretOnce','dpPublicClient','ddGuideTitle','ddSkillLink',
    'ddSkillIntro','ddSummary','ddNavOidc','ddNavSdk','ddNavAuth','ddNavData','ddNavEncryption','ddNavPortal','ddRegisterTitle',
    'ddRegisterBody','ddRegisterVerify','ddManualTitle','ddManualIntro','ddStep1','ddStep2','ddStep3','ddTokenBody','ddOfflineBody',
    'ddUserInfoBody','ddOidcSpec','ddDeviceTitle','ddDeviceBody1','ddDeviceBody2','ddDeviceLink','ddInstallTitle','ddInstallBody',
    'ddSdkLink','ddInstallStacks','ddAuthTitle','ddAuthBody1','ddAuthBody2','ddAuthUi','ddFilesBody','ddFilesLink','ddScopesBody',
    'ddDataTitle','ddDataIntro','ddDataRevision','ddDataPublic','ddDataCrossApp','ddDataMessaging','ddDataProfile','ddBackupsTitle',
    'ddBackupsBody1','ddBackupsBody2','ddBackupsLink','ddAccessTitle','ddAccessBody1','ddAccessBody2','ddPeerLink','ddMailTitle',
    'ddMailBody','ddMailLink','ddStorageBody','ddStorageLink','ddControlsTitle','ddControlsBody1','ddControlsBody2','ddControlsLink',
    'ddConfigBody1','ddConfigBody2','ddShipTitle','ddShipBody','ddSourceLink','ddLicense','auSaved','auAllAccounts','auLocked','auActive',
    'auSummary','auCreated','auRemoveUserVerification','auVerifyUser','auRemoveDevVerification','auVerifyDeveloper','auRemoveAdmin',
    'auGrantAdmin','auUnlock','auLock','auSignOutAll','auMailLimits','auSendWarning','auChangeStorage','auDisablePremium','auEnablePremium',
    'auDeleteHelp','auConfirmUsername','auSignOutQuestion','auWarning','auMailLimitsHelp','auPerDay','auPerMonth','auRemoveAdminQuestion',
    'auGrantAdminQuestion','auResetStorage','auCapacity','auUnit','auConfirmAction','auCancelAction','auActionsTitle','auActionsHelp',
    'auAppStorage','auConnectedApps','auNoConnected','auNoRegistered','auRestricted','auRemoveAppVerification','auVerifyApp','auRestoreApp',
    'auRestrictApp','auDeleteRegistered','auDeleteRegQuestion','auCancelDeletion','auAccounts','auFind','auLoading','auNoAccounts'];
  for(const key of keys){
    const english=accountMessage(key,'missing','en-US');
    assert.notEqual(english,'missing',key);
    for(const locale of ['it-IT','es-ES','fr-FR','de-DE','pt-BR']){
      const translated=accountMessage(key,'missing',locale);
      assert.notEqual(translated,english,key+' '+locale);
      for(const slot of english.match(/\{\w+\}/g)??[])assert.ok(translated.includes(slot),key+' '+locale+' keeps '+slot);
    }
  }
});
test('calendar and contacts mini-app messages are translated',()=>{
  const keys=['dirFailed','dirNeedTitle','dirNeedName','dirEndAfter','dirToday','dirEventTitle','dirFullName','dirLocation','dirStarts','dirEnds','dirAllDay','dirPhone','dirLinkedFriend','dirUnlink','dirLinkFriend','dirPickFriend','dirNoFriends','dirTaken','dirNoBook','dirNoUid','dirLinkedTo','dirNowLinked','dirUnlinked','dirDeleteEvent','dirDeleteContact','dirDelete','dirSave','dirAddEvent','dirNoEvents','dirNoContacts','dirFriendTaken'];
  for(const locale of ['it-IT','es-ES','fr-FR','de-DE','pt-BR']){
    for(const key of keys){
      const english=accountMessage(key,'missing','en-US'),translated=accountMessage(key,'missing',locale);
      assert.notEqual(translated,'missing',key+' '+locale);
      assert.notEqual(translated,english,key+' '+locale);
      for(const slot of english.match(/\{\w+\}/g)??[])assert.ok(translated.includes(slot),key+' '+locale+' keeps '+slot);
    }
  }
});

test('dynamic labels respect locale, preserve literal names and replace only supplied tokens',()=>{
  const name='report $& {name} {count}.txt';
  assert.equal(formatAccountMessage('uiCopyField',{name},'de-DE'),name+' kopieren');
  assert.equal(formatAccountMessage('uiDigitPosition',{index:4},'es-ES'),'Carácter 4 de 6');
  assert.equal(formatAccountMessage('uiPdfPageProgress',{index:1,total:16},'it-IT'),'Pagina PDF 1 di 16');
  assert.equal(formatAccountMessage('uiVersionNumber',{version:'1.0'},'unsupported'),'Version 1.0');
  assert.equal(formatAccountMessage('uiCopyField',Object.create({name:'inherited'}),'en'),'Copy {name}');
  assert.equal(verificationBadge('profile','fr-CA'),'Profil vérifié');
  assert.equal(verificationBadge('app','pt-BR'),'App verificado');
  assert.equal(verificationBadge('developer','it'),'Sviluppatore verificato');
});

test('backup labels update on language changes without translating scope identifiers',()=>{
  try{
    setAccountLanguage('en');
    assert.equal(backupContents({records:2,files:1}),'2 records · 1 file');
    setAccountLanguage('de');
    assert.equal(backupContents({records:1,files:0}),'1 Datensatz · 0 Dateien');
    assert.equal(backupFileModes.editable,'Sichtbare und bearbeitbare Dateien');
    setAccountLanguage('it');
    assert.equal(backupFileModes.editable,'File visibili e modificabili');
    assert.deepEqual(Object.keys(backupFileModes),['none','all','browseable','editable']);
  }finally{setAccountLanguage('system');}
});

test('known problems localize only for display and keep details or names literal',()=>{
  const problem=new Error('The file changed during the download.');
  assert.equal(localizedProblem(problem.message,'it-IT'),'Il file è cambiato durante il download.');
  assert.equal(localizedProblem('The file changed during download.','de-AT'),'Die Datei wurde während des Downloads geändert.');
  assert.equal(localizedProblem('Could not complete the request.','fr-CA'),'Impossible de terminer la demande.');
  assert.equal(localizedProblem('Could not complete this action.','es'),'No se pudo completar esta acción.');
  assert.equal(localizedProblem('Passkey request canceled.','pt-PT'),'Pedido de chave de acesso cancelado.');
  assert.equal(localizedProblem('Incorrect code. 1 attempt remaining for this code.','it-IT'),'Codice errato. Resta 1 tentativo per questo codice.');
  assert.equal(localizedProblem('Email sign-in is unavailable. Use a passkey.','it'),'Questo metodo di accesso via email non è disponibile. Usa una passkey.');
  assert.equal(localizedProblem(problem.message,'en-US'),problem.message);
  assert.equal(localizedProblem(problem.message,'ja'),problem.message);
  const detail='The file changed during download. {a}.pdf ($&)';
  assert.equal(localizedProblem(detail,'it'),detail);
  assert.equal(problem.message,'The file changed during the download.');
});
