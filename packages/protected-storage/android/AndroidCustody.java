// SPDX-License-Identifier: AGPL-3.0-only
package it.xcenter.pilot;

import android.app.KeyguardManager;
import android.content.Context;
import android.os.Build;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyInfo;
import android.security.keystore.KeyProperties;

import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.channels.FileChannel;
import java.nio.file.*;
import java.security.*;
import java.security.spec.ECGenParameterSpec;
import java.util.Arrays;
import javax.crypto.*;

import static it.xcenter.pilot.VaultWire.*;

// Isolated pilot only. A trusted host serializes device operations and uses
// the system BiometricPrompt or device credential before a wrap, unwrap or
// signature. No fallback to a general-purpose key file or an emulated token.
final class AndroidCustody implements ProtectedDevice.Local {
    private static final String PROVIDER="AndroidKeyStore";
    private static final String PREFIX="it.xcenter.id.pilot.v1.";
    private final KeyguardManager keyguard;
    private final Path directory;

    AndroidCustody(Context context) throws IOException {
        require(Build.VERSION.SDK_INT >= 31);
        keyguard=context.getSystemService(KeyguardManager.class);
        require(keyguard!=null);
        directory=context.getNoBackupFilesDir().toPath().resolve("protected-devices-v1");
        Files.createDirectories(directory);
        require(Files.isDirectory(directory,LinkOption.NOFOLLOW_LINKS));
    }

    private void check(String id) {
        decode(id,32);
        require(keyguard.isDeviceSecure() && !keyguard.isDeviceLocked());
    }
    private static void hardware(KeyInfo info) {
        int level=info.getSecurityLevel();
        require(level==KeyProperties.SECURITY_LEVEL_TRUSTED_ENVIRONMENT ||
                level==KeyProperties.SECURITY_LEVEL_STRONGBOX);
        require(info.isUserAuthenticationRequired() && info.getKeySize()==256);
    }
    private static KeyStore keys() throws Exception {
        KeyStore store=KeyStore.getInstance(PROVIDER);
        store.load(null);
        return store;
    }
    private static KeyGenParameterSpec.Builder spec(String alias, int use) {
        KeyGenParameterSpec.Builder builder=new KeyGenParameterSpec.Builder(alias,use)
            .setUserAuthenticationRequired(true)
            .setUserAuthenticationParameters(30,KeyProperties.AUTH_BIOMETRIC_STRONG | KeyProperties.AUTH_DEVICE_CREDENTIAL);
        // Earlier Android releases have documented unlock-state issues. A
        // live keyguard check and the short authentication window apply too.
        if(Build.VERSION.SDK_INT >= 35) builder.setUnlockedDeviceRequired(true);
        return builder;
    }

    @Override public String existing(String id) throws Exception {
        check(id);
        if(Files.notExists(directory.resolve(id),LinkOption.NOFOLLOW_LINKS)) return null;
        read(id);
        wrappingKey(id);
        return point(load(id).getPublic());
    }

    @Override public KeyPair create(String id) throws Exception {
        check(id);
        KeyStore ks=keys();
        String sign=PREFIX+"sign."+id, wrap=PREFIX+"wrap."+id;
        require(Files.notExists(directory.resolve(id),LinkOption.NOFOLLOW_LINKS));
        // A cancelled or declined attempt can leave this device with its
        // own pending key pair. Reuse it for this binding only. A complete
        // record or inaccessible file can never enter this path.
        if(ks.containsAlias(sign)&&ks.containsAlias(wrap)){
            wrappingKey(id);
            return load(id);
        }
        require(!ks.containsAlias(sign) && !ks.containsAlias(wrap));
        KeyPairGenerator signing=KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC,PROVIDER);
        signing.initialize(spec(sign,KeyProperties.PURPOSE_SIGN).setAlgorithmParameterSpec(new ECGenParameterSpec("secp256r1"))
            .setDigests(KeyProperties.DIGEST_SHA256).build());
        KeyGenerator wrapping=KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,PROVIDER);
        wrapping.init(spec(wrap,KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setKeySize(256).setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setRandomizedEncryptionRequired(true).build());
        signing.generateKeyPair();
        wrapping.generateKey();
        wrappingKey(id);
        return load(id);
    }
    @Override public KeyPair load(String id) throws Exception {
        check(id);
        KeyStore ks=keys();
        String alias=PREFIX+"sign."+id;
        PrivateKey key=(PrivateKey)ks.getKey(alias,null);
        require(key!=null && key.getEncoded()==null);
        hardware(KeyFactory.getInstance(KeyProperties.KEY_ALGORITHM_EC,PROVIDER).getKeySpec(key,KeyInfo.class));
        return new KeyPair(ks.getCertificate(alias).getPublicKey(),key);
    }
    @Override public SecretKey wrappingKey(String id) throws Exception {
        check(id);
        SecretKey key=(SecretKey)keys().getKey(PREFIX+"wrap."+id,null);
        require(key!=null && key.getEncoded()==null);
        hardware((KeyInfo)SecretKeyFactory.getInstance(KeyProperties.KEY_ALGORITHM_AES,PROVIDER)
            .getKeySpec(key,KeyInfo.class));
        return key;
    }
    @Override public void add(String id, Envelope value) throws Exception {
        check(id);
        ByteBuffer bytes=ByteBuffer.allocate(61);
        bytes.put((byte)1).put(decode(value.iv,12)).put(decode(value.data,48)).flip();
        // CREATE_NEW is exclusive. A truncated pending record will fail
        // readback, so the server must not finalize that enrollment.
        try(FileChannel out=FileChannel.open(directory.resolve(id),StandardOpenOption.CREATE_NEW,
                                            StandardOpenOption.WRITE,LinkOption.NOFOLLOW_LINKS)){
            while(bytes.hasRemaining()) require(out.write(bytes)>0);
            out.force(true);
        }
    }
    @Override public Envelope read(String id) throws Exception {
        check(id);
        ByteBuffer bytes=ByteBuffer.allocate(61);
        try(FileChannel in=FileChannel.open(directory.resolve(id),StandardOpenOption.READ,LinkOption.NOFOLLOW_LINKS)){
            require(in.size()==bytes.capacity());
            while(bytes.hasRemaining()) require(in.read(bytes)>0);
        }
        byte[] raw=bytes.array();
        return new Envelope(raw[0],encode(Arrays.copyOfRange(raw,1,13)),encode(Arrays.copyOfRange(raw,13,61)));
    }
    @Override public void revision(String id,String index,long revision,Envelope observed) throws Exception {
        RevisionFiles.apply(directory,id,index,wrappingKey(id),revision,observed);
    }
    @Override public void forget(String id) throws Exception {
        decode(id,32);
        KeyStore ks=keys();
        ks.deleteEntry(PREFIX+"wrap."+id);
        ks.deleteEntry(PREFIX+"sign."+id);
        Files.deleteIfExists(directory.resolve(id));
        RevisionFiles.forget(directory,id);
    }
}
