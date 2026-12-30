// SPDX-License-Identifier: AGPL-3.0-only
package it.xcenter.pilot;

import java.io.ByteArrayOutputStream;
import java.math.BigInteger;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.security.interfaces.ECPublicKey;
import java.security.spec.*;
import java.util.*;
import javax.crypto.*;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

// Serialization and platform JCA calls matching protected-storage/crypto.mjs.
// Restricted ASCII wire fields allow the same exact JSON array encoding on
// Android and the test JVM without a second dependency.
final class VaultWire {
    private VaultWire() {}
    static void require(boolean value) {
        if (!value) throw new SecurityException("Inactive or invalid device binding");
    }
    static void current(long expiry) {
        long now = System.currentTimeMillis();
        require(expiry > now && expiry <= now + 300_000);
    }
    static String encode(byte[] bytes) {
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }
    static byte[] decode(String value, int size) {
        require(value != null && !value.isEmpty() && value.length() <= 128 * 1024);
        byte[] bytes = Base64.getUrlDecoder().decode(value);
        require((size < 0 || bytes.length == size) && encode(bytes).equals(value));
        return bytes;
    }
    static byte[] hash(byte[] data) throws GeneralSecurityException {
        return MessageDigest.getInstance("SHA-256").digest(data);
    }
    static String quote(String text) {
        require(text != null && !text.isEmpty() && text.length() <= 128 * 1024);
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            require(c >= 32 && c <= 126 && c != '"' && c != '\\');
        }
        return "\"" + text + "\"";
    }
    static String array(String... fields) {
        StringJoiner joined = new StringJoiner(",", "[", "]");
        for (String part : fields) joined.add(quote(part));
        return joined.toString();
    }
    static byte[] context(String purpose, String... rest) {
        String[] parts = new String[rest.length+2];
        parts[0] = "xcenter-protected-v1";
        parts[1] = purpose;
        System.arraycopy(rest, 0, parts, 2, rest.length);
        return array(parts).getBytes(StandardCharsets.UTF_8);
    }

    static KeyPair ec() throws GeneralSecurityException {
        KeyPairGenerator generator = KeyPairGenerator.getInstance("EC");
        generator.initialize(new ECGenParameterSpec("secp256r1"));
        return generator.generateKeyPair();
    }
    private static void unsigned(ByteBuffer out, BigInteger n) {
        require(n.signum() >= 0 && n.bitLength() <= 256);
        byte[] raw = n.toByteArray();
        int count = Math.min(32, raw.length);
        out.position(out.position()+32-count);
        out.put(raw, raw.length-count, count);
    }
    static String point(PublicKey publicKey) {
        ECPublicKey key = (ECPublicKey)publicKey;
        require(key.getParams().getCurve().getField().getFieldSize() == 256);
        ByteBuffer data = ByteBuffer.allocate(65).put((byte)4);
        unsigned(data, key.getW().getAffineX());
        unsigned(data, key.getW().getAffineY());
        return encode(data.array());
    }
    static PublicKey publicKey(String wire) throws GeneralSecurityException {
        byte[] key = decode(wire, 65);
        require(key[0] == 4);
        AlgorithmParameters parameters = AlgorithmParameters.getInstance("EC");
        parameters.init(new ECGenParameterSpec("secp256r1"));
        ECPoint point = new ECPoint(new BigInteger(1, Arrays.copyOfRange(key,1,33)),
                                    new BigInteger(1, Arrays.copyOfRange(key,33,65)));
        return KeyFactory.getInstance("EC").generatePublic(
            new ECPublicKeySpec(point, parameters.getParameterSpec(ECParameterSpec.class)));
    }
    // Android Keystore returns ASN.1 DER. The v1 WebCrypto wire format uses
    // fixed 32-byte unsigned R and S. Only translate encodings here.
    static String sign(PrivateKey key, byte[] input) throws GeneralSecurityException {
        Signature op = Signature.getInstance("SHA256withECDSA");
        op.initSign(key);
        op.update(input);
        ByteBuffer der = ByteBuffer.wrap(op.sign());
        require(der.remaining() >= 8 && der.get() == 48 && der.get() == der.remaining());
        ByteBuffer out = ByteBuffer.allocate(64);
        for (int i = 0; i < 2; i++) {
            require(der.remaining() >= 3 && der.get() == 2);
            int length = der.get();
            require(length >= 1 && length <= 33 && length <= der.remaining());
            byte[] part = new byte[length];
            der.get(part);
            BigInteger n = new BigInteger(part);
            require(n.signum() > 0 && Arrays.equals(part, n.toByteArray()));
            unsigned(out, n);
        }
        require(!der.hasRemaining());
        return encode(out.array());
    }
    static void verify(PublicKey key, byte[] input, String signature) throws GeneralSecurityException {
        byte[] wire = decode(signature,64);
        ByteArrayOutputStream body = new ByteArrayOutputStream(70);
        for (int i = 0; i < 64; i += 32) {
            byte[] part = new BigInteger(1, Arrays.copyOfRange(wire,i,i+32)).toByteArray();
            body.write(2);
            body.write(part.length);
            body.write(part,0,part.length);
        }
        Signature op = Signature.getInstance("SHA256withECDSA");
        op.initVerify(key);
        op.update(input);
        require(op.verify(ByteBuffer.allocate(body.size()+2).put((byte)48).put((byte)body.size())
            .put(body.toByteArray()).array()));
    }

    // RFC 5869, SHA-256, one 32-byte block, all-zero salt, scoped info.
    static byte[] derive(byte[] secret, byte[] info) throws GeneralSecurityException {
        require(secret.length == 32);
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(new byte[32],"HmacSHA256"));
        byte[] prk = mac.doFinal(secret);
        try {
            mac.init(new SecretKeySpec(prk,"HmacSHA256"));
            mac.update(info);
            return mac.doFinal(new byte[]{1});
        } finally { Arrays.fill(prk,(byte)0); }
    }
    static byte[] transfer(PrivateKey local, String peer, String... scope) throws GeneralSecurityException {
        KeyAgreement ka = KeyAgreement.getInstance("ECDH");
        ka.init(local);
        ka.doPhase(publicKey(peer), true);
        byte[] secret = ka.generateSecret();
        try { return derive(secret, context("handoff key", scope)); }
        finally { Arrays.fill(secret,(byte)0); }
    }

    static final class Envelope {
        final String iv, data;
        Envelope(int version, String iv, String data) {
            require(version == 1 && iv.length() == 16 && data.length() >= 22 && data.length() <= 128*1024);
            this.iv = iv;
            this.data = data;
        }
        byte[] open(SecretKey key, byte[] aad) throws GeneralSecurityException {
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(128,decode(iv,12)));
            cipher.updateAAD(aad);
            return cipher.doFinal(decode(data,-1));
        }
    }
    static Envelope seal(SecretKey key, byte[] plain, byte[] aad) throws GeneralSecurityException {
        require(plain.length <= 96*1024 - 16);
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE,key);
        cipher.updateAAD(aad);
        require(cipher.getIV().length == 12);
        return new Envelope(1,encode(cipher.getIV()),encode(cipher.doFinal(plain)));
    }
}
