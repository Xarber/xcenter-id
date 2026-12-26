// SPDX-License-Identifier: AGPL-3.0-only
package it.xcenter.pilot;

import static it.xcenter.pilot.VaultWire.*;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.util.Arrays;
import javax.crypto.SecretKey;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

// Internal to a trusted native host. Call from a single serial executor.
// Never expose a private-key operation or the local binding to a WebView.
final class ProtectedDevice {
    interface Custody {
        KeyPair create(String id) throws Exception;
        KeyPair load(String id) throws Exception;
        SecretKey wrappingKey(String id) throws Exception;
        void add(String id, Envelope value) throws Exception;
        Envelope read(String id) throws Exception;
        void revision(String id,String index,long revision,Envelope observed) throws Exception;
        void forget(String id) throws Exception;
    }
    interface Trust {
        boolean current(String issuer, String account, String vault, String signer) throws Exception;
    }
    interface Consent { boolean approves(String namespace, String id, String target, long expires); }
    static final class Bound {
        final String issuer, account, vault, id;
        Bound(String issuer, String account, String vault) throws GeneralSecurityException {
            URI url = URI.create(issuer);
            String host = url.getHost();
            int port = url.getPort();
            require(host!=null && host.matches("[a-z0-9.-]+") && port != 443 && port != 0 && port <= 65535);
            require(("https://"+host+(port < 0 ? "" : ":"+port)).equals(issuer));
            decode(account,32);
            decode(vault,32);
            this.issuer=issuer;
            this.account=account;
            this.vault=vault;
            id=encode(hash(context("native custody",issuer,account,vault)));
        }
        byte[] local(String signer) { return context("native device",id,signer); }
        String[] scope(String namespace, String object, long rev) {
            require(object.matches("[a-zA-Z0-9_-]{1,100}") && rev>=1 && rev<=9_007_199_254_740_991L);
            collection(namespace);
            return new String[]{issuer,vault,namespace,object,Long.toString(rev)};
        }
        void collection(String namespace) {
            require(!"device-root".equals(namespace) && namespace.matches("[a-zA-Z0-9_-]{1,100}"));
        }
    }

    // Do not register a remote writer until the authenticated local root and
    // signer have been read back and checked against the expected values.
    static KeyPair reopen(Bound b, Custody store, byte[] root, String nonce) throws Exception {
        KeyPair opened=store.load(b.id);
        String signer=point(opened.getPublic());
        byte[] copy=store.read(b.id).open(store.wrappingKey(b.id),b.local(signer));
        try { require(root.length==32 && MessageDigest.isEqual(root,copy)); }
        finally { Arrays.fill(copy,(byte)0); }
        byte[] check=context("local confirmation",b.id,nonce);
        verify(opened.getPublic(),check,sign(opened.getPrivate(),check));
        return opened;
    }
    static void enroll(Bound b, Custody store, KeyPair signing, byte[] root, String nonce) throws Exception {
        String signer=point(signing.getPublic());
        require(root.length==32);
        store.add(b.id,seal(store.wrappingKey(b.id),root,b.local(signer)));
        require(signer.equals(point(reopen(b,store,root,nonce).getPublic())));
    }

    static final class Pairing implements AutoCloseable {
        private final Bound b;
        private final Custody store;
        private final PublicKey approvedBy;
        private KeyPair recipient, signing;
        final String signer, target;
        private String id, comparison;
        private long expires;
        private boolean confirmed;

        Pairing(Bound binding, String pinnedApprover, Custody custody) throws Exception {
            b=binding;
            store=custody;
            approvedBy=publicKey(pinnedApprover);
            recipient=ec();
            target=point(recipient.getPublic());
            signing=store.create(b.id);
            signer=point(signing.getPublic());
            require(!signer.equals(pinnedApprover));
        }

        // Accept only a request for this exact device from the authenticated
        // service. The user must compare the result on both devices.
        String prepare(String requestId, String requestedTarget, String[] scope, long deadline) throws Exception {
            require(recipient!=null && id==null && target.equals(requestedTarget));
            require(Arrays.equals(scope,new String[]{b.issuer,b.vault,"device-root",signer}));
            decode(requestId,32);
            current(deadline);
            String json = "[\"xid-device-pairing-v1\","+quote(requestId)+","+array(scope)+","+quote(target)
                +","+deadline+","+quote(point(approvedBy))+"]";
            byte[] fingerprint=hash(json.getBytes(StandardCharsets.UTF_8));
            StringBuilder result=new StringBuilder();
            for(int i=0;i<16;i++){
                if(i>0 && i%2==0) result.append(' ');
                result.append(Integer.toHexString((fingerprint[i]&255)|256).substring(1));
            }
            id=requestId;
            expires=deadline;
            comparison=result.toString();
            return comparison;
        }

        String claim(String compared) throws Exception {
            require(signing!=null && !confirmed && comparison!=null && comparison.equals(compared));
            current(expires);
            String proof=sign(signing.getPrivate(), context("claim device",b.issuer,b.vault,"device-root",signer,id,target));
            confirmed=true;
            return proof;
        }

        // Signed fields are reconstructed from the pinned pending request.
        // Do not accept a replacement scope or deadline from the packet.
        void receive(String device, String sender, Envelope envelope, String proof, Trust session) throws Exception {
            require(confirmed && recipient!=null && signing!=null);
            try {
                require(point(approvedBy).equals(device) && session.current(b.issuer,b.account,b.vault,signer));
                current(expires);
                require(envelope.data.length()==64 && sender.length()==87);
                verify(approvedBy,context("signed approval",b.issuer,b.vault,"device-root",signer,id,target,
                       "device",Long.toString(expires),sender,envelope.iv,envelope.data),proof);
                String[] channel={b.issuer,b.vault,"device-root",signer,id,sender,target};
                byte[] key=transfer(recipient.getPrivate(),sender,channel);
                try {
                    byte[] root=envelope.open(new SecretKeySpec(key,"AES"),context("handoff",channel));
                    try {
                        require(root.length==32 && session.current(b.issuer,b.account,b.vault,signer));
                        current(expires);
                        enroll(b,store,signing,root,id);
                        require(session.current(b.issuer,b.account,b.vault,signer));
                        current(expires);
                    } finally { Arrays.fill(root,(byte)0); }
                } finally { Arrays.fill(key,(byte)0); }
            } finally { close(); }
        }

        // The host resolves ambiguous enrollments with the service before
        // explicitly clearing any pending aliases, never deleting on timeout.
        public void close() { recipient=null; signing=null; confirmed=false; comparison=null; }
    }

    private final Bound binding;
    private final String signer;
    private final Custody store;
    private final Trust trust;

    ProtectedDevice(Bound binding, String signer, Custody store, Trust trust) {
        this.binding=binding;
        this.signer=signer;
        this.store=store;
        this.trust=trust;
    }

    private void authorize() throws Exception {
        require(trust.current(binding.issuer,binding.account,binding.vault,signer));
    }
    private interface Operation<T> { T run(byte[] key, PrivateKey signer) throws Exception; }
    private <T> T perform(String namespace, Operation<T> operation) throws Exception {
        binding.collection(namespace);
        authorize();
        KeyPair keys=store.load(binding.id);
        require(point(keys.getPublic()).equals(signer));
        byte[] root=store.read(binding.id).open(store.wrappingKey(binding.id),binding.local(signer));
        try {
            byte[] key=derive(root,context("collection key",binding.issuer,binding.vault,namespace));
            try {
                authorize();
                T result=operation.run(key,keys.getPrivate());
                try { authorize(); }
                catch(Exception denied){
                    if(result instanceof byte[]) Arrays.fill((byte[])result,(byte)0);
                    throw denied;
                }
                return result;
            } finally { Arrays.fill(key,(byte)0); }
        } finally { Arrays.fill(root,(byte)0); }
    }

    private void check(byte[] key,String namespace,String id,long revision,Envelope observed) throws Exception {
        authorize();
        Mac mac=Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(key,"HmacSHA256"));
        String index=encode(mac.doFinal(context("native revision",binding.id,signer,namespace,id)));
        store.revision(binding.id,index,revision,observed);
    }

    void missing(String namespace,String id) throws Exception {
        binding.scope(namespace,id,1);
        perform(namespace,(key,device)->{
            check(key,namespace,id,0,null);
            return null;
        });
    }

    byte[] read(String namespace, String id, long revision, Envelope envelope) throws Exception {
        String[] scope=binding.scope(namespace,id,revision);
        return perform(namespace,(key,device)->{
            byte[] plain=envelope.open(new SecretKeySpec(key,"AES"),context("object",scope));
            try {
                check(key,namespace,id,revision,envelope);
                return plain;
            } catch (Exception denied) { Arrays.fill(plain,(byte)0); throw denied; }
        });
    }

    static final class Signed {
        final String sender, signature;
        final Envelope envelope;
        Signed(String point, Envelope body, String proof) { sender=point; envelope=body; signature=proof; }
    }

    Signed write(String namespace, String id, long revision, byte[] plain) throws Exception {
        String[] scope=binding.scope(namespace,id,revision);
        return perform(namespace,(key,device)->{
            check(key,namespace,id,revision,null);
            Envelope value=seal(new SecretKeySpec(key,"AES"),plain,context("object",scope));
            return new Signed(signer,value,sign(device,context("object write",scope[0],scope[1],scope[2],id,
                               scope[4],value.iv,value.data)));
        });
    }

    Signed approveBrowser(String namespace, String id, String target, long expires, Consent confirm) throws Exception {
        binding.collection(namespace);
        current(expires);
        decode(id,32);
        publicKey(target);
        require(confirm.approves(namespace,id,target,expires));
        Signed result=perform(namespace,(key,device)->{
            current(expires);
            KeyPair sender=ec();
            String point=point(sender.getPublic());
            String[] channel={binding.issuer,binding.vault,namespace,id,point,target};
            byte[] transport=transfer(sender.getPrivate(),target,channel);
            try {
                Envelope value=seal(new SecretKeySpec(transport,"AES"),key,context("handoff",channel));
                String signature=sign(device,context("signed approval",binding.issuer,binding.vault,namespace,id,
                    target,"web",Long.toString(expires),point,value.iv,value.data));
                return new Signed(point,value,signature);
            } finally { Arrays.fill(transport,(byte)0); }
        });
        current(expires);
        return result;
    }
}
