// SPDX-License-Identifier: AGPL-3.0-only
package it.xcenter.pilot;

import static it.xcenter.pilot.VaultWire.*;
import java.net.URI;
import java.security.*;
import java.util.Arrays;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.io.InputStream;
import java.io.OutputStream;
import static it.xcenter.pilot.VaultChannel.*;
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
    // Must distinguish positive absence from denied or unavailable storage.
    interface Local extends Custody {
        String existing(String id) throws Exception;
    }
    interface Trust {
        boolean current(String issuer, String account, String vault, String signer) throws Exception;
    }
    static final class Bound {
        final String issuer, account, vault, id;
        static void validate(String issuer) {
            URI url = URI.create(issuer);
            String host = url.getHost();
            int port = url.getPort();
            require(host!=null && host.matches("[a-z0-9.-]+") && port != 443 && port != 0 && port <= 65535);
            require(("https://"+host+(port < 0 ? "" : ":"+port)).equals(issuer));
        }
        Bound(String issuer, String account, String vault) throws GeneralSecurityException {
            validate(issuer);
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
            id=requestId;
            expires=deadline;
            comparison=VaultReview.fingerprint(id,scope,target,expires,point(approvedBy));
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
    private <T> T withDevice(Operation<T> operation) throws Exception {
        authorize();
        KeyPair keys=store.load(binding.id);
        require(point(keys.getPublic()).equals(signer));
        byte[] root=store.read(binding.id).open(store.wrappingKey(binding.id),binding.local(signer));
        try {
            require(root.length==32);
            authorize();
            T result=operation.run(root,keys.getPrivate());
            try { authorize(); }
            catch(Exception denied){
                if(result instanceof byte[]) Arrays.fill((byte[])result,(byte)0);
                throw denied;
            }
            return result;
        } finally { Arrays.fill(root,(byte)0); }
    }

    private <T> T perform(String namespace, Operation<T> operation) throws Exception {
        binding.collection(namespace);
        return withDevice((root,privateKey)->{
            byte[] key=derive(root,context("collection key",binding.issuer,binding.vault,namespace));
            try { return operation.run(key,privateKey); }
            finally { Arrays.fill(key,(byte)0); }
        });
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

    private static final String PRIVATE="private";

    private String documentProof(PrivateKey device,String purpose,String... fields) throws Exception {
        String[] scope=new String[3+fields.length];
        scope[0]=binding.issuer;scope[1]=binding.vault;scope[2]=PRIVATE;
        System.arraycopy(fields,0,scope,3,fields.length);
        return sign(device,context("document "+purpose,scope));
    }
    private VaultDocument decodeHeader(String id,Reply wire,byte[] key) throws Exception {
        require(wire.number("revision")==1);
        Envelope envelope=wire.envelope("envelope");
        byte[] plain=envelope.open(new SecretKeySpec(key,"AES"),context("object",binding.scope(PRIVATE,id,1)));
        try{
            VaultDocument item=new VaultDocument(id,plain);
            check(key,PRIVATE,id,1,envelope);
            return item;
        }finally{Arrays.fill(plain,(byte)0);}
    }
    VaultDocument document(VaultChannel remote,String id) throws Exception {
        return perform(PRIVATE,(key,device)->decodeHeader(id,fetch(remote,device,id),key));
    }
    VaultDocument.Page documents(VaultChannel remote,String after) throws Exception {
        return perform(PRIVATE,(key,device)->{
            String signature=documentProof(device,"list",after==null?"first":after);
            Reply page=remote.call(Action.LIST_DOCUMENTS,after==null?body("device",signer,"signature",signature):
                body("device",signer,"signature",signature,"after",after));
            boolean more=page.flag("more");
            List<VaultDocument> items=new ArrayList<>();
            String previous=after==null?"":after;
            for(Reply row:page.rows("documents",8)){
                String id=row.text("id");
                require(id.compareTo(previous)>0);
                items.add(decodeHeader(id,row,key));
                previous=id;
            }
            require(!more||items.size()==8);
            return new VaultDocument.Page(items,more);
        });
    }
    private Reply fetch(VaultChannel remote,PrivateKey device,String id) throws Exception {
        Reply result=remote.call(Action.READ_OBJECT,body("device",signer,"id",id,"signature",documentProof(device,"read",id)));
        require(result.number("revision")==1);
        return result;
    }
    private void verifyDocument(VaultChannel remote,VaultDocument item,byte[] key,PrivateKey device,OutputStream output) throws Exception {
        item.matches(decodeHeader(item.id,fetch(remote,device,item.id),key));
        MessageDigest hash=MessageDigest.getInstance("SHA-256");
        long left=item.size;
        for(int i=0;i<VaultDocument.blocks(item.size);i++){
            String id=VaultDocument.part(item.id,i);
            Envelope sealed=fetch(remote,device,id).envelope("envelope");
            byte[] plain=sealed.open(new SecretKeySpec(key,"AES"),context("object",binding.scope(PRIVATE,id,1)));
            try{
                require(plain.length==Math.min(left,VaultDocument.BLOCK));
                left-=plain.length;
                hash.update(plain);
                if(output!=null)output.write(plain);
            }finally{Arrays.fill(plain,(byte)0);}
        }
        require(left==0&&item.digest.equals(encode(hash.digest())));
    }
    void readDocument(VaultChannel remote,VaultDocument item,OutputStream output) throws Exception {
        perform(PRIVATE,(key,device)->{
            verifyDocument(remote,item,key,device,output);
            return null;
        });
    }
    private void save(VaultChannel remote,byte[] key,PrivateKey device,String id,byte[] payload) throws Exception {
        remote.check();
        String[] scope=binding.scope(PRIVATE,id,1);
        Envelope envelope=seal(new SecretKeySpec(key,"AES"),payload,context("object",scope));
        String signature=sign(device,context("object write",scope[0],scope[1],PRIVATE,id,"1",envelope.iv,envelope.data));
        Reply result=remote.call(Action.STORE_OBJECT,body("namespace",PRIVATE,"device",signer,"id",id,
            "revision",1L,"envelope",envelope,"signature",signature));
        require(result.number("revision")==1);
    }
    VaultDocument saveDocument(VaultChannel remote,String name,long size,boolean text,InputStream input) throws Exception {
        VaultDocument.validate(name);
        int count=VaultDocument.blocks(size);
        String id="doc_"+UUID.randomUUID().toString().replace("-","")+"_"+count;
        return perform(PRIVATE,(key,device)->{
            check(key,PRIVATE,id,1,null);
            MessageDigest hash=MessageDigest.getInstance("SHA-256");
            long left=size;
            for(int i=0;i<count;i++){
                byte[] bytes=new byte[(int)Math.min(left,VaultDocument.BLOCK)];
                try{
                    int offset=0;
                    while(offset<bytes.length){
                        int n=input.read(bytes,offset,bytes.length-offset);
                        require(n>0);
                        offset+=n;
                    }
                    left-=bytes.length;
                    hash.update(bytes);
                    save(remote,key,device,VaultDocument.part(id,i),bytes);
                }finally{Arrays.fill(bytes,(byte)0);}
            }
            require(input.read()==-1);
            byte[] descriptor=VaultDocument.descriptor(size,encode(hash.digest()),text,name);
            try{
                VaultDocument item=new VaultDocument(id,descriptor);
                save(remote,key,device,id,descriptor);
                verifyDocument(remote,item,key,device,null);
                return item;
            }finally{Arrays.fill(descriptor,(byte)0);}
        });
    }
    void removeDocument(VaultChannel remote,VaultDocument item) throws Exception {
        perform(PRIVATE,(key,device)->{
            Reply header=fetch(remote,device,item.id);
            item.matches(decodeHeader(item.id,header,key));
            Envelope env=header.envelope("envelope");
            String signature=documentProof(device,"remove",item.id,"1",env.iv,env.data);
            remote.call(Action.REMOVE_DOCUMENT,body("device",signer,"id",item.id,"signature",signature)).ok();
            return null;
        });
    }

    private void validate(VaultReview request) throws Exception {
        request.matches(new VaultReview(binding,signer,request.mode,request.id,request.target,request.scope(),request.expires));
        authorize();
    }

    Signed approve(VaultReview request,String compared,VaultReview.Refresh refresh) throws Exception {
        validate(request);
        require(request.comparison.equals(compared));
        Operation<Signed> wrap=(key,device)->{
            request.matches(refresh.pending());
            current(request.expires);
            KeyPair sender=ec();
            String point=point(sender.getPublic());
            String[] channel=request.fields(request.id,point,request.target);
            byte[] transport=transfer(sender.getPrivate(),request.target,channel);
            try {
                Envelope value=seal(new SecretKeySpec(transport,"AES"),key,context("handoff",channel));
                String signature=sign(device,context("signed approval",request.fields(request.id,
                    request.target,request.mode,Long.toString(request.expires),point,value.iv,value.data)));
                return new Signed(point,value,signature);
            } finally { Arrays.fill(transport,(byte)0); }
        };
        // A temporary browser receives only the derived collection key.
        Signed result=request.enrollsDevice()?withDevice(wrap):perform(request.purpose(),wrap);
        current(request.expires);
        return result;
    }

    String decline(VaultReview request,VaultReview.Refresh refresh) throws Exception {
        validate(request);
        String result=withDevice((ignored,device)->{
            request.matches(refresh.pending());
            current(request.expires);
            return sign(device,context("decline request",request.fields(request.id,request.target,Long.toString(request.expires))));
        });
        current(request.expires);
        return result;
    }

    String revoke(String[] scope,String target,String nonce,long expires,String confirmedTarget) throws Exception {
        require(Arrays.equals(scope,new String[]{binding.issuer,binding.vault}));
        require(target.equals(confirmedTarget) && !signer.equals(target));
        current(expires);
        decode(nonce,32);
        publicKey(target);
        String result=withDevice((ignored,device)->{
            current(expires);
            return sign(device,context("revoke device",binding.issuer,binding.vault,nonce,target,Long.toString(expires)));
        });
        current(expires);
        return result;
    }
}
