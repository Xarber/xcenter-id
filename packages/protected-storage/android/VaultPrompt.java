// SPDX-License-Identifier: AGPL-3.0-only
package it.xcenter.pilot;

import android.app.Activity;
import android.hardware.biometrics.BiometricManager;
import android.hardware.biometrics.BiometricPrompt;
import android.os.CancellationSignal;

final class VaultPrompt {
    private VaultPrompt(){}
    static void ask(Activity activity,CancellationSignal cancel,Runnable success,Runnable denied){
        int strong=BiometricManager.Authenticators.BIOMETRIC_STRONG;
        int credential=BiometricManager.Authenticators.DEVICE_CREDENTIAL;
        new BiometricPrompt.Builder(activity)
            .setTitle(VaultText.HEADING.localized())
            .setSubtitle(VaultText.UNLOCK.localized())
            .setAllowedAuthenticators(strong|credential)
            .setConfirmationRequired(true)
            .build().authenticate(cancel,activity.getMainExecutor(),new BiometricPrompt.AuthenticationCallback(){
                @Override public void onAuthenticationError(int code,CharSequence ignored){denied.run();}
                @Override public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result){
                    if(cancel.isCanceled())denied.run();
                    else success.run();
                }
            });
    }
}
