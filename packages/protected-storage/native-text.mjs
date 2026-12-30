// SPDX-License-Identifier: AGPL-3.0-only
// Compile translations into both trusted targets. Never fetch labels for
// consent decisions from the service, an app, a notification or a web view.
import {readFileSync,writeFileSync} from 'node:fs';

const languages=['en','it','de','es','fr','pt'];
const rows={
  files:['Protected files','File protetti','Geschützte Dateien','Archivos protegidos','Fichiers protégés','Ficheiros protegidos'],
  noFiles:['No protected files yet.','Nessun file protetto.','Noch keine geschützten Dateien.','Aún no hay archivos protegidos.','Aucun fichier protégé.','Ainda não há ficheiros protegidos.'],
  addFile:['Protect a copy','Proteggi una copia','Kopie schützen','Proteger una copia','Protéger une copie','Proteger uma cópia'],
  original:['A copy is encrypted here before upload. The original stays where it is.','Una copia viene cifrata qui prima del caricamento. L’originale resta al suo posto.','Die Kopie wird vor dem Hochladen hier verschlüsselt. Das Original bleibt erhalten.','La copia se cifra aquí antes de subirla. El original se conserva.','La copie est chiffrée ici avant l’envoi. L’original reste en place.','A cópia é cifrada aqui antes do envio. O original permanece no seu local.'],
  fileExport:['Save a readable copy','Salva una copia leggibile','Lesbare Kopie speichern','Guardar una copia legible','Enregistrer une copie lisible','Guardar uma cópia legível'],
  exportWarning:['Anyone with access to the saved copy can read it.','Chiunque abbia accesso alla copia salvata potrà leggerla.','Jeder mit Zugriff auf die gespeicherte Kopie kann sie lesen.','Quien tenga acceso a la copia guardada podrá leerla.','Toute personne ayant accès à la copie enregistrée pourra la lire.','Quem tiver acesso à cópia guardada poderá lê-la.'],
  fileSaved:['Copy verified','Copia verificata','Kopie überprüft','Copia verificada','Copie vérifiée','Cópia verificada'],
  fileDeleted:['Protected file deleted','File protetto eliminato','Geschützte Datei gelöscht','Archivo protegido eliminado','Fichier protégé supprimé','Ficheiro protegido eliminado'],
  removeFile:['Delete protected file','Elimina file protetto','Geschützte Datei löschen','Eliminar archivo protegido','Supprimer le fichier protégé','Apagar ficheiro protegido'],
  removeWarning:['This permanently removes the protected file for all trusted devices.','Elimina definitivamente il file protetto per tutti i dispositivi fidati.','Die geschützte Datei wird für alle vertrauenswürdigen Geräte endgültig gelöscht.','El archivo protegido se eliminará permanentemente para todos los dispositivos de confianza.','Le fichier protégé sera supprimé définitivement pour tous les appareils de confiance.','O ficheiro protegido será apagado de forma permanente em todos os dispositivos de confiança.'],
  moreFiles:['Next files','File successivi','Weitere Dateien','Siguientes archivos','Fichiers suivants','Ficheiros seguintes'],
  firstFiles:['Back to first files','Torna ai primi file','Zurück zu den ersten Dateien','Volver a los primeros archivos','Revenir aux premiers fichiers','Voltar aos primeiros ficheiros'],
  reopenFiles:['After choosing, reopen Protected data to confirm.','Dopo la scelta, riapri Dati protetti per confermare.','Zum Bestätigen nach der Auswahl erneut Geschützte Daten öffnen.','Después de elegir, vuelve a abrir Datos protegidos para confirmar.','Après la sélection, rouvrez Données protégées pour confirmer.','Depois de escolher, volte a abrir Dados protegidos para confirmar.'],
  fileFailed:['Check your connection, available space and file access. Check the list before trying again.','Controlla la connessione, lo spazio e l’accesso al file. Consulta l’elenco prima di riprovare.','Verbindung, Speicherplatz und Dateizugriff prüfen. Vor einem erneuten Versuch die Liste prüfen.','Comprueba la conexión, el espacio y el acceso al archivo. Revisa la lista antes de volver a intentarlo.','Vérifiez la connexion, l’espace et l’accès au fichier. Consultez la liste avant de réessayer.','Verifique a ligação, o espaço e o acesso ao ficheiro. Consulte a lista antes de tentar novamente.'],
  heading:['Protected data','Dati protetti','Geschützte Daten','Datos protegidos','Données protégées','Dados protegidos'],
  lock:['Lock','Blocca','Sperren','Bloquear','Verrouiller','Bloquear'],
  retry:['Try again','Riprova','Erneut versuchen','Reintentar','Réessayer','Tentar de novo'],
  cancel:['Cancel','Annulla','Abbrechen','Cancelar','Annuler','Cancelar'],
  open:['Continue','Continua','Weiter','Continuar','Continuer','Continuar'],
  account:['Account','Account','Konto','Cuenta','Compte','Conta'],
  begin:['Set up protection','Configura la protezione','Schutz einrichten','Configurar protección','Configurer la protection','Configurar proteção'],
  safety:['This protects new vault data only. Your existing files stay where they are.','Protegge solo i nuovi dati nella cassaforte. I file esistenti non vengono spostati.','Nur neue Tresordaten werden geschützt. Vorhandene Dateien bleiben an ihrem Ort.','Solo protege los datos nuevos de la caja fuerte. Los archivos existentes se quedan donde están.','Seules les nouvelles données du coffre seront protégées. Vos fichiers actuels ne seront pas déplacés.','Só protege novos dados no cofre. Os ficheiros existentes ficam onde estão.'],
  saveKey:['Write down your recovery key','Trascrivi la chiave di recupero','Wiederherstellungsschlüssel notieren','Anota tu clave de recuperación','Notez votre clé de secours','Anote a chave de recuperação'],
  caution:['Keep this key private. Without it or a trusted device, you will lose access.','Conserva la chiave in segreto. Senza la chiave o un dispositivo fidato perderai l’accesso.','Schlüssel geheim halten. Ohne ihn oder ein vertrauenswürdiges Gerät geht der Zugriff verloren.','Guarda esta clave en secreto. Sin ella o un dispositivo de confianza perderás el acceso.','Gardez la clé secrète. Sans elle ou un appareil de confiance, vous perdrez tout accès.','Guarde a chave em segredo. Sem ela ou um dispositivo de confiança perderá o acesso.'],
  reenter:['Enter the key you saved','Inserisci la chiave che hai salvato','Gesicherten Schlüssel eingeben','Introduce la clave que guardaste','Saisissez la clé enregistrée','Introduza a chave guardada'],
  key:['Recovery key','Chiave di recupero','Wiederherstellungsschlüssel','Clave de recuperación','Clé de secours','Chave de recuperação'],
  devices:['Trusted devices','Dispositivi fidati','Vertrauenswürdige Geräte','Dispositivos de confianza','Appareils de confiance','Dispositivos de confiança'],
  currentDevice:['This device','Questo dispositivo','Dieses Gerät','Este dispositivo','Cet appareil','Este dispositivo'],
  deviceCode:['Device code','Codice dispositivo','Gerätecode','Código del dispositivo','Code de l’appareil','Código do dispositivo'],
  getCode:['Show device code','Mostra il codice dispositivo','Gerätecode anzeigen','Mostrar código del dispositivo','Afficher le code de l’appareil','Mostrar código do dispositivo'],
  useCode:['On a trusted device, choose Show device code and enter it here.','Sul dispositivo fidato scegli Mostra il codice dispositivo e inseriscilo qui.','Auf einem vertrauenswürdigen Gerät „Gerätecode anzeigen“ wählen und den Code hier eingeben.','En un dispositivo de confianza, elige Mostrar código del dispositivo e introdúcelo aquí.','Choisissez Afficher le code de l’appareil sur un appareil de confiance et saisissez le code ici.','Num dispositivo de confiança, escolha Mostrar código do dispositivo e introduza-o aqui.'],
  pair:['Connect this device','Collega questo dispositivo','Dieses Gerät verbinden','Conectar este dispositivo','Connecter cet appareil','Ligar este dispositivo'],
  restore:['Use recovery key','Usa la chiave di recupero','Wiederherstellungsschlüssel verwenden','Usar clave de recuperación','Utiliser la clé de secours','Usar chave de recuperação'],
  replace:['Replace all trusted devices','Sostituisci tutti i dispositivi fidati','Alle vertrauenswürdigen Geräte ersetzen','Reemplazar todos los dispositivos de confianza','Remplacer tous les appareils de confiance','Substituir todos os dispositivos de confiança'],
  warning:['Only this device will keep access. Pair the others again to restore their access.','Solo questo dispositivo manterrà l’accesso. Per ripristinarlo sugli altri dovrai ricollegarli.','Nur dieses Gerät behält Zugriff. Die anderen müssen erneut gekoppelt werden.','Solo este dispositivo mantendrá el acceso. Vuelve a enlazar los demás para restaurarlo.','Seul cet appareil gardera l’accès. Associez de nouveau les autres appareils pour rétablir leur accès.','Apenas este dispositivo manterá o acesso. Volte a emparelhar os outros para lhes devolver o acesso.'],
  requests:['Requests','Richieste','Anfragen','Solicitudes','Demandes','Pedidos'],
  noRequests:['No requests waiting','Nessuna richiesta in attesa','Keine offenen Anfragen','No hay solicitudes pendientes','Aucune demande en attente','Sem pedidos pendentes'],
  refresh:['Refresh','Aggiorna','Aktualisieren','Actualizar','Actualiser','Atualizar'],
  review:['Compare codes','Confronta i codici','Codes vergleichen','Comparar códigos','Comparer les codes','Comparar códigos'],
  compare:['Compare every group on both devices. Continue only if they match.','Confronta tutti i gruppi sui due dispositivi. Continua solo se coincidono.','Alle Gruppen auf beiden Geräten vergleichen. Nur bei Übereinstimmung fortfahren.','Compara todos los grupos en los dos dispositivos. Continúa solo si coinciden.','Comparez tous les groupes sur les deux appareils. Continuez uniquement s’ils correspondent.','Compare todos os grupos nos dois dispositivos. Continue apenas se coincidirem.'],
  lastGroup:['Last four characters on the other device','Ultimi quattro caratteri sull’altro dispositivo','Letzte vier Zeichen vom anderen Gerät','Últimos cuatro caracteres del otro dispositivo','Quatre derniers caractères sur l’autre appareil','Últimos quatro caracteres no outro dispositivo'],
  enroll:['Trust a new device','Autorizza un nuovo dispositivo','Neuem Gerät vertrauen','Confiar en un nuevo dispositivo','Autoriser un nouvel appareil','Confiar num novo dispositivo'],
  power:['It can read and change all protected data and trust other devices.','Potrà leggere e modificare tutti i dati protetti e autorizzare altri dispositivi.','Es kann alle geschützten Daten lesen und ändern sowie weitere Geräte zulassen.','Podrá leer y cambiar todos los datos protegidos y autorizar otros dispositivos.','Il pourra lire et modifier toutes les données protégées et autoriser d’autres appareils.','Poderá ler e alterar todos os dados protegidos e autorizar outros dispositivos.'],
  read:['Temporary browser access','Accesso temporaneo dal browser','Temporärer Browserzugriff','Acceso temporal del navegador','Accès temporaire du navigateur','Acesso temporário pelo navegador'],
  reader:['This browser can read the collection below and keep copies of what it sees.','Il browser potrà leggere questa raccolta e conservare copie dei dati visualizzati.','Dieser Browser kann die folgende Sammlung lesen und Kopien speichern.','Este navegador podrá leer la siguiente colección y guardar copias.','Ce navigateur pourra lire cette collection et en conserver des copies.','Este navegador poderá ler a coleção abaixo e guardar cópias.'],
  expires:['Expires','Scade','Läuft ab','Caduca','Expiration','Expira'],
  approve:['Approve','Approva','Zulassen','Aprobar','Approuver','Aprovar'],
  decline:['Decline','Rifiuta','Ablehnen','Rechazar','Refuser','Recusar'],
  finish:['Finish connecting','Completa il collegamento','Verbindung abschließen','Completar conexión','Terminer la connexion','Concluir ligação'],
  remove:['Remove device','Rimuovi dispositivo','Gerät entfernen','Eliminar dispositivo','Retirer l’appareil','Remover dispositivo'],
  removeNote:['This blocks future access. It cannot erase copies already made.','L’accesso verrà bloccato. Non è possibile eliminare le copie già salvate.','Der künftige Zugriff wird gesperrt. Bereits erstellte Kopien bleiben bestehen.','Se bloqueará el acceso futuro. No se pueden borrar las copias existentes.','Les accès futurs seront bloqués. Les copies existantes ne peuvent pas être effacées.','Bloqueia o acesso futuro. As cópias já guardadas não podem ser apagadas.'],
  failed:['Could not verify access. Check your connection and try again.','Impossibile verificare l’accesso. Controlla la connessione e riprova.','Zugriff nicht bestätigt. Verbindung prüfen und erneut versuchen.','No se pudo verificar el acceso. Comprueba la conexión e inténtalo de nuevo.','Accès non vérifié. Vérifiez la connexion et réessayez.','Não foi possível verificar o acesso. Verifique a ligação e tente de novo.'],
  needApproval:['Waiting for approval from the trusted device.','In attesa di approvazione dal dispositivo fidato.','Warten auf das vertrauenswürdige Gerät.','Esperando aprobación del dispositivo de confianza.','En attente d’approbation sur l’appareil de confiance.','A aguardar aprovação do dispositivo de confiança.'],
  expired:['Access expired. Confirm your identity again.','Accesso scaduto. Conferma di nuovo la tua identità.','Zugriff abgelaufen. Identität erneut bestätigen.','El acceso caducó. Vuelve a confirmar tu identidad.','Accès expiré. Confirmez à nouveau votre identité.','Acesso expirado. Confirme de novo a sua identidade.'],
  unlock:['Unlock your protected X-Center ID data on this device.','Sblocca i tuoi dati protetti di X-Center ID su questo dispositivo.','Geschützte X-Center ID-Daten auf diesem Gerät entsperren.','Desbloquea tus datos protegidos de X-Center ID en este dispositivo.','Déverrouillez les données protégées de X-Center ID sur cet appareil.','Desbloqueie os dados protegidos de X-Center ID neste dispositivo.'],
  changed:['The account, device or request changed. Close this screen and check again.','L’account, il dispositivo o la richiesta sono cambiati. Chiudi questa schermata e ricontrolla.','Konto, Gerät oder Anfrage geändert. Schließe diese Ansicht und prüfe erneut.','La cuenta, el dispositivo o la solicitud han cambiado. Cierra y vuelve a comprobar.','Le compte, l’appareil ou la demande a changé. Fermez cet écran et vérifiez à nouveau.','A conta, o dispositivo ou o pedido mudou. Feche este ecrã e volte a verificar.'],
  mismatch:['The codes do not match. Do not approve.','I codici non coincidono. Non approvare.','Die Codes stimmen nicht überein. Nicht zustimmen.','Los códigos no coinciden. No apruebes la solicitud.','Les codes diffèrent. N’approuvez pas la demande.','Os códigos não coincidem. Não aprove o pedido.'],
  incorrectKey:['Check your saved key before continuing.','Controlla la chiave salvata prima di continuare.','Gesicherten Schlüssel vor dem Fortfahren prüfen.','Comprueba tu clave antes de continuar.','Vérifiez votre clé avant de continuer.','Verifique a chave antes de continuar.']
};
for(const values of Object.values(rows)){
  if(values.length!==languages.length||values.some(text=>!text||text.includes('\\')))throw Error('Missing translation');
}
const fields=Object.entries(rows);
const head='// SPDX-License-Identifier: AGPL-3.0-only\n// Generated by native-text.mjs. Update that source and run it again.\n';
const line=values=>values.map(text=>JSON.stringify(text)).join(', ');
const swift=head+'import Foundation\n\nenum VaultText {\n'+fields.map(([id])=>'    case '+id+'\n').join('')+
  '\n    func localized(_ locale: Locale = .current) -> String {\n'+
  '        let locale = locale.language.languageCode?.identifier ?? "en"\n'+
  '        let index = ['+line(languages)+'].firstIndex(of: locale) ?? 0\n'+
  '        switch self {\n'+fields.map(([id,text])=>'        case .'+id+': return ['+line(text)+'][index]\n').join('')+
  '        }\n    }\n}\n';
const java=head+'package it.xcenter.pilot;\n\nimport java.util.*;\n\nenum VaultText {\n'+
  fields.map(([id,text])=>'    '+id.toUpperCase()+'('+line(text)+')').join(',\n')+';\n\n'+
  '    private final String[] strings;\n    VaultText(String... strings){this.strings=strings;}\n'+
  '    String localized(){\n        int index=Arrays.asList('+line(languages)+').indexOf(Locale.getDefault().getLanguage());\n'+
  '        return strings[Math.max(0,index)];\n    }\n}\n';
for(const [file,text] of [['../../apps/dashboard/modules/xid-protection/ios/Host/VaultText.swift',swift],['../../apps/dashboard/modules/xid-protection/android/src/main/java/it/xcenter/pilot/VaultText.java',java]]){
  const path=new URL(file,import.meta.url);
  if(process.argv.includes('--check')){
    if(readFileSync(path,'utf8')!==text)throw Error('Regenerate '+file);
  }else writeFileSync(path,text);
}
