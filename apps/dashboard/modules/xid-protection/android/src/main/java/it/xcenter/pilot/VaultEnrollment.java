// SPDX-License-Identifier: AGPL-3.0-only
package it.xcenter.pilot;

import static it.xcenter.pilot.ProtectedDevice.*;
import static it.xcenter.pilot.VaultWire.*;
import java.security.*;
import java.security.spec.PKCS8EncodedKeySpec;
import java.util.Arrays;
import java.util.List;
import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;

// Internal to the trusted native host. Keep code entry outside remote surfaces.
// All callbacks run on a serial executor with a foreground account session.
final class VaultEnrollment {
    interface Session { boolean currentOwner(Bound binding) throws Exception; }
    interface Confirm { String reenter(String code) throws Exception; }
    interface Recovery {
        boolean confirmReplacement() throws Exception;
        List<String> devices() throws Exception;
        Challenge prepare(String id,String device) throws Exception;
        void replace(String id,String device,String nonce,String signature,String proof) throws Exception;
    }
    static final class Challenge {
        final String id,device,nonce;
        final long expires;
        Challenge(String id,String device,String nonce,long expires){
            this.id=id;this.device=device;this.nonce=nonce;this.expires=expires;
        }
    }
    static final class Info {
        final String id,authority;
        final Envelope recovery,wrapped;
        Info(String id,Envelope recovery,String authority,Envelope wrapped) {
            this.id=id;this.recovery=recovery;this.authority=authority;this.wrapped=wrapped;
        }
        boolean matches(Info remote){
            return remote!=null && id.equals(remote.id) && authority.equals(remote.authority)
                && recovery.iv.equals(remote.recovery.iv) && recovery.data.equals(remote.recovery.data)
                && wrapped.iv.equals(remote.wrapped.iv) && wrapped.data.equals(remote.wrapped.data);
        }
    }
    static final class Registration {
        final Info info;
        final String device;
        Registration(Info info,String device){this.info=info;this.device=device;}
        void confirm(Info remote,List<String> devices){
            require(info.matches(remote) && devices.size()==1 && device.equals(devices.get(0)));
        }
    }
    private static final class Unwrapped implements AutoCloseable {
        private final PrivateKey authority;
        private final byte[] root;
        Unwrapped(Bound b,Info info,String code) throws Exception {
            require(info.id.equals(b.vault) && code!=null && code.length()<=128
                && info.recovery.data.length()==64 && info.wrapped.data.length()<=683);
            PublicKey verifier=publicKey(info.authority);
            byte[] secret=decode(code.trim(),32);
            try {
                SecretKey key=new SecretKeySpec(secret,"AES");
                byte[] encoded=info.wrapped.open(key,context("recovery signer",b.issuer,b.vault,"device-root",info.authority));
                try {
                    authority=KeyFactory.getInstance("EC").generatePrivate(new PKCS8EncodedKeySpec(encoded));
                    byte[] challenge=context("recovery confirmation",b.id,info.authority);
                    verify(verifier,challenge,sign(authority,challenge));
                } finally {Arrays.fill(encoded,(byte)0);}
                root=info.recovery.open(key,context("recovery",b.issuer,b.vault,"device-root"));
            } finally {Arrays.fill(secret,(byte)0);}
        }
        @Override public void close(){Arrays.fill(root,(byte)0);}
    }
    private final Custody store;
    private final Session session;
    private final SecureRandom rng=new SecureRandom();
    VaultEnrollment(Custody store,Session session){this.store=store;this.session=session;}
    private byte[] random(){byte[] bytes=new byte[32];rng.nextBytes(bytes);return bytes;}
    private void check(Bound b) throws Exception { require(session.currentOwner(b)); }

    static final class Setup {
        private final Bound binding;
        private final Info info;
        private final byte[] rootDigest;
        private Setup(Bound binding,Info info,byte[] digest){
            this.binding=binding;this.info=info;this.rootDigest=digest;
        }
    }

    interface SaveCode { void present(String code); }

    // Only the two authenticated ciphertexts and a commitment live between
    // screens. Entry must be checked before the hardware writer is created.
    Setup begin(String issuer,String account,SaveCode output) throws Exception {
        Bound b=new Bound(issuer,account,encode(random()));
        check(b);
        byte[] root=random(),secret=random();
        try {
            SecretKey key=new SecretKeySpec(secret,"AES");
            Envelope recovery=seal(key,root,context("recovery",b.issuer,b.vault,"device-root"));
            KeyPair authority=ec();
            String signer=point(authority.getPublic());
            byte[] encoded=authority.getPrivate().getEncoded();
            require(encoded!=null);
            Info info;
            try {
                Envelope wrapped=seal(key,encoded,context("recovery signer",b.issuer,b.vault,"device-root",signer));
                info=new Info(b.vault,recovery,signer,wrapped);
            } finally {Arrays.fill(encoded,(byte)0);}
            check(b);
            output.present(encode(secret));
            return new Setup(b,info,hash(root));
        } finally {Arrays.fill(root,(byte)0);Arrays.fill(secret,(byte)0);}
    }

    Registration finish(Setup setup,String entered) throws Exception {
        Bound b=setup.binding;
        check(b);
        try(Unwrapped restored=new Unwrapped(b,setup.info,entered)){
            require(MessageDigest.isEqual(setup.rootDigest,hash(restored.root)));
            check(b);
            KeyPair device=store.create(b.id);
            String writer=point(device.getPublic());
            require(!setup.info.authority.equals(writer));
            check(b);
            enroll(b,store,device,restored.root,b.vault);
            check(b);
            return new Registration(setup.info,writer);
        }
    }

    Registration prepare(String issuer,String account,Confirm confirm) throws Exception {
        String[] secret=new String[1];
        try {
            Setup setup=begin(issuer,account,value->secret[0]=value);
            return finish(setup,confirm.reenter(secret[0]));
        } finally {secret[0]=null;}
    }

    // Only the two public proofs leave the trusted app. Do not retry an
    // ambiguous reset until a fresh owner session reconciles the signer list.
    String recover(Bound b,Info info,String code,boolean resume,Recovery remote) throws Exception {
        check(b);
        try(Unwrapped opened=new Unwrapped(b,info,code)){
            require(remote.confirmReplacement());
            check(b);
            KeyPair device=resume?reopen(b,store,opened.root,info.id):store.create(b.id);
            String signer=point(device.getPublic());
            require(!signer.equals(info.authority));
            check(b);
            if(resume){
                List<String> active=remote.devices();
                check(b);
                if(active.contains(signer)){
                    require(active.size()==1);
                    return signer;
                }
            }
            Challenge request=remote.prepare(info.id,signer);
            check(b);
            require(b.vault.equals(request.id)&&signer.equals(request.device));
            decode(request.nonce,32);
            current(request.expires);
            byte[] payload=context("restore device",b.issuer,b.vault,"device-root",info.authority,
                signer,request.nonce,Long.toString(request.expires));
            String signature=sign(opened.authority,payload),proof=sign(device.getPrivate(),payload);
            verify(publicKey(info.authority),payload,signature);
            if(!resume){
                check(b);
                enroll(b,store,device,opened.root,request.nonce);
            }
            check(b);
            current(request.expires);
            remote.replace(b.vault,signer,request.nonce,signature,proof);
            check(b);
            List<String> active=remote.devices();
            require(active.size()==1&&signer.equals(active.get(0)));
            check(b);
            return signer;
        }
    }
}
