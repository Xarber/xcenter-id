// SPDX-License-Identifier: AGPL-3.0-only
package it.xcenter.pilot;

import static it.xcenter.pilot.VaultWire.*;
import static it.xcenter.pilot.ProtectedDevice.*;
import java.util.Arrays;
import java.io.*;
import java.nio.file.*;
import java.security.*;
import javax.crypto.*;

// This host-JVM fixture intentionally never talks to a real keystore.
final class AndroidCheck {
    private static final BufferedReader INPUT=new BufferedReader(new InputStreamReader(System.in));
    static String next() throws IOException {
        String line=INPUT.readLine();
        require(line!=null && !line.isEmpty());
        return line;
    }
    static void send(String... values) {
        for(String part:values) System.out.println(part);
        System.out.flush();
    }
    interface Probe { void run() throws Exception; }
    private static void rejects(Probe check) throws Exception {
        try { check.run(); }
        catch(GeneralSecurityException | SecurityException expected){ return; }
        throw new AssertionError("Unexpected success");
    }
    static final class TemporaryStore implements ProtectedDevice.Local {
        final Path directory=Paths.get(".").toAbsolutePath().normalize();
        boolean unavailable,preventReopen;
        String binding;
        KeyPair signer;
        SecretKey wrap;
        Envelope record;
        @Override public String existing(String id){
            if(binding==null)return null;
            require(binding.equals(id)&&!unavailable);
            return record==null?null:point(load(id).getPublic());
        }
        @Override public KeyPair create(String id) throws Exception {
            if(binding!=null){ require(binding.equals(id)&&record==null);return signer; }
            binding=id;
            KeyGenerator generator=KeyGenerator.getInstance("AES");
            generator.init(256);
            wrap=generator.generateKey();
            signer=ec();
            return signer;
        }
        @Override public KeyPair load(String id){ require(id.equals(binding)); return signer; }
        @Override public SecretKey wrappingKey(String id){ require(id.equals(binding)); return wrap; }
        @Override public void add(String id, Envelope value){ require(id.equals(binding)&&record==null);record=value; }
        @Override public Envelope read(String id){ require(!preventReopen&&id.equals(binding)&&record!=null);return record; }
        @Override public void revision(String id,String index,long revision,Envelope observed) throws Exception {
            require(!unavailable);
            RevisionFiles.apply(directory,id,index,wrappingKey(id),revision,observed);
        }
        @Override public void forget(String id) throws Exception {
            require(id.equals(binding));
            RevisionFiles.forget(directory,id);
            binding=null;signer=null;wrap=null;record=null;
        }
    }
    private static void checkSetup() throws Exception {
        String issuer=next(),owner=next();
        TemporaryStore store=new TemporaryStore();
        VaultEnrollment enrollment=new VaultEnrollment(store,b->b.issuer.equals(issuer)&&b.account.equals(owner));
        rejects(()->enrollment.prepare(issuer,owner,code->encode(new byte[32])));
        require(store.binding==null);
        TemporaryStore locked=new TemporaryStore();
        locked.preventReopen=true;
        rejects(()->new VaultEnrollment(locked,b->true).prepare(issuer,owner,c->c));
        require(locked.record!=null);
        VaultEnrollment.Registration r=enrollment.prepare(issuer,owner,code->{send(code);return code;});
        VaultEnrollment.Info info=r.info;
        rejects(()->r.confirm(info,java.util.List.of()));
        r.confirm(info,java.util.List.of(r.device));
        send(info.id,r.device,info.recovery.iv,info.recovery.data,info.authority,info.wrapped.iv,info.wrapped.data);
        require("registered".equals(next()));
        Bound bound=new Bound(issuer,owner,info.id);
        ProtectedDevice manager=new ProtectedDevice(bound,r.device,store,(a,b,c,d)->true);
        Signed write=manager.write("private","sample",1,"initial".getBytes(java.nio.charset.StandardCharsets.UTF_8));
        send(write.envelope.iv,write.envelope.data,write.signature);
    }
    private static void checkRestore() throws Exception {
        Bound b=new Bound(next(),next(),next());
        String code=next();
        VaultEnrollment.Info info=new VaultEnrollment.Info(b.vault,new Envelope(1,next(),next()),next(),new Envelope(1,next(),next()));
        TemporaryStore store=new TemporaryStore();
        class FixtureRecovery implements VaultEnrollment.Recovery {
            boolean confirmed,signedIn=true;
            final java.util.List<String> active=new java.util.ArrayList<>();
            public boolean confirmReplacement(){return confirmed;}
            public java.util.List<String> devices(){return active;}
            public VaultEnrollment.Challenge prepare(String id,String device) throws Exception {
                if(!confirmed||!active.isEmpty())throw new AssertionError("Unexpected challenge");
                send(device);
                return new VaultEnrollment.Challenge(id,device,next(),Long.parseLong(next()));
            }
            public void replace(String id,String device,String nonce,String signature,String proof) throws Exception {
                require(store.record!=null);
                send(signature,proof);
                require("registered".equals(next()));
                active.add(device);
            }
        }
        FixtureRecovery remote=new FixtureRecovery();
        VaultEnrollment enrollment=new VaultEnrollment(store,binding->remote.signedIn);
        rejects(()->enrollment.recover(b,info,code,false,remote));
        remote.confirmed=true;
        rejects(()->enrollment.recover(b,info,code,true,remote));
        rejects(()->enrollment.recover(b,info,encode(new byte[32]),false,remote));
        remote.signedIn=false;
        rejects(()->enrollment.recover(b,info,code,false,remote));
        remote.signedIn=true;
        require(store.binding==null);
        String signer=enrollment.recover(b,info,code,false,remote);
        require(signer.equals(enrollment.recover(b,info,code,true,remote)));
        rejects(()->enrollment.recover(b,info,encode(new byte[32]),true,remote));
        remote.active.add(info.authority);
        rejects(()->enrollment.recover(b,info,code,true,remote));
        ProtectedDevice manager=new ProtectedDevice(b,signer,store,(a,owner,c,d)->true);
        send(encode(hash(manager.read("private","sample",1,new Envelope(1,next(),next())))));
    }
    private AndroidCheck(){}
    public static void main(String[] args) throws Exception {
        String operation=next();
        if("host".equals(operation)){AndroidHostCheck.run();return;}
        if("setup".equals(operation)){checkSetup();return;}
        if("recover".equals(operation)){checkRestore();return;}
        require("pair".equals(operation));
        Bound b=new Bound(next(),next(),next());
        String approver=next();
        rejects(()->new Bound(b.issuer+"/extra",b.account,b.vault));
        rejects(()->b.collection("device-root"));
        TemporaryStore store=new TemporaryStore();
        Trust yes=(issuer,account,vault,signer)->true;
        Pairing pairing=new Pairing(b,approver,store);
        send(pairing.target,pairing.signer);
        String id=next();
        long expires=Long.parseLong(next());
        String[] scope={b.issuer,b.vault,"device-root",pairing.signer};
        rejects(()->pairing.prepare(id,pairing.target,scope,1));
        String digest=pairing.prepare(id,pairing.target,scope,expires);
        rejects(()->pairing.prepare(id,pairing.target,scope,expires));
        rejects(()->pairing.claim("wrong"));
        send(digest,pairing.claim(digest));
        rejects(()->pairing.claim(digest));
        String sender=next();
        Envelope sealed=new Envelope(1,next(),next());
        String proof=next();
        String scenario=next();
        if(!"ok".equals(scenario)){
            rejects(()->pairing.receive(approver,sender,sealed,proof,(a,binding,v,key)->!"logout".equals(scenario)));
            require(store.record==null);
            send("rejected");
            return;
        }
        pairing.receive(approver,sender,sealed,proof,yes);
        rejects(()->pairing.receive(approver,sender,sealed,proof,yes));
        rejects(()->store.add(b.id,sealed));
        send("reopened");
        Envelope incoming=new Envelope(1,next(),next());
        ProtectedDevice manager=new ProtectedDevice(b,pairing.signer,store,yes);
        manager.missing("private","sample");
        rejects(()->manager.write("private","sample",2,new byte[0]));
        ProtectedDevice wrong=new ProtectedDevice(b,approver,store,yes);
        rejects(()->wrong.read("private","sample",1,incoming));
        Bound changed=new Bound(b.issuer,encode(new byte[32]),b.vault);
        ProtectedDevice other=new ProtectedDevice(changed,pairing.signer,store,yes);
        rejects(()->other.read("private","sample",1,incoming));
        int[] calls={0};
        ProtectedDevice late=new ProtectedDevice(b,pairing.signer,store,(issuer,account,vault,signer)->++calls[0]<3);
        rejects(()->late.read("private","sample",1,incoming));
        rejects(()->manager.read("private","other",1,incoming));
        rejects(()->manager.read("private","sample",2,incoming));
        store.unavailable=true;
        rejects(()->manager.read("private","sample",1,incoming));
        store.unavailable=false;
        rejects(()->manager.write("private","sample",2,new byte[96*1024]));
        byte[] plain=manager.read("private","sample",1,incoming);
        rejects(()->manager.missing("private","sample"));
        Signed alternative=manager.write("private","sample",2,plain);
        byte[] updated=Arrays.copyOf(plain,plain.length+1);
        updated[plain.length]=42;
        Signed write=manager.write("private","sample",2,updated);
        send(encode(hash(plain)),write.envelope.iv,write.envelope.data,write.signature);
        Envelope committed=new Envelope(1,next(),next());
        require(Arrays.equals(manager.read("private","sample",2,committed),updated));
        ProtectedDevice reopened=new ProtectedDevice(b,pairing.signer,store,yes);
        require(Arrays.equals(reopened.read("private","sample",2,committed),updated));
        rejects(()->reopened.read("private","sample",1,incoming));
        rejects(()->reopened.read("private","sample",2,alternative.envelope));
        rejects(()->reopened.missing("private","sample"));
        rejects(()->reopened.write("private","sample",2,plain));
        reopened.missing("private","other");
        reopened.missing("other","sample");
        String req=next(),target=next();
        long deadline=Long.parseLong(next());
        String comparison=next();
        String[] defaultScope={b.issuer,b.vault,"private"};
        VaultReview web=new VaultReview(b,pairing.signer,"web",req,target,defaultScope,deadline);
        rejects(()->new VaultReview(b,pairing.signer,"device",req,target,defaultScope,deadline));
        rejects(()->new VaultReview(b,pairing.signer,"web",req,target,new String[]{b.issuer,b.vault,"device-root"},deadline));
        rejects(()->manager.approve(web,"different",()->web));
        defaultScope[2]="different";
        require("private".equals(web.purpose()));
        Signed signed=manager.approve(web,comparison,()->web);
        send(signed.sender,signed.envelope.iv,signed.envelope.data,signed.signature);
        VaultReview refused=new VaultReview(b,pairing.signer,"web",next(),next(),web.scope(),Long.parseLong(next()));
        rejects(()->manager.decline(refused,()->web));
        send(manager.decline(refused,()->refused));

        String deviceId=next(),recipient=next();
        long expiry=Long.parseLong(next());
        String writer=next(),compared=next();
        String[] requested={b.issuer,b.vault,"device-root",writer};
        rejects(()->new VaultReview(b,pairing.signer,"web",deviceId,recipient,requested,expiry));
        rejects(()->new VaultReview(b,pairing.signer,"device",deviceId,recipient,requested,1));
        rejects(()->new VaultReview(b,pairing.signer,"device",deviceId,recipient,scope,expiry));
        rejects(()->new VaultReview(b,pairing.signer,"device",deviceId,writer,requested,expiry));
        VaultReview enroll=new VaultReview(b,pairing.signer,"device",deviceId,recipient,requested,expiry);
        rejects(()->manager.approve(enroll,comparison,()->enroll));
        rejects(()->manager.approve(enroll,compared,()->web));
        ProtectedDevice inactive=new ProtectedDevice(b,pairing.signer,store,(a,c,v,key)->false);
        rejects(()->inactive.approve(enroll,compared,()->enroll));
        Signed enrollment=manager.approve(enroll,compared,()->enroll);
        send(enrollment.sender,enrollment.envelope.iv,enrollment.envelope.data,enrollment.signature);
        String nonce=next();
        long removeExpiry=Long.parseLong(next());
        String[] revokeScope={b.issuer,b.vault};
        rejects(()->manager.revoke(revokeScope,writer,nonce,removeExpiry,pairing.signer));
        rejects(()->inactive.revoke(revokeScope,writer,nonce,removeExpiry,writer));
        send(manager.revoke(revokeScope,writer,nonce,removeExpiry,writer));
        Path dir=store.directory.resolve(b.id+".revisions");
        Path floor;
        try(DirectoryStream<Path> entries=Files.newDirectoryStream(dir)){floor=entries.iterator().next();}
        byte[] bytes=Files.readAllBytes(floor);
        require(bytes.length==69);
        bytes[68]^=1;
        Files.write(floor,bytes);
        rejects(()->reopened.read("private","sample",2,committed));
        Files.write(floor,new byte[1]);
        rejects(()->reopened.write("private","sample",3,plain));
        store.forget(b.id);
        require(Files.notExists(dir));
        rejects(()->manager.write("private","sample",3,plain));
        send("forgotten");
    }
}
