// SPDX-License-Identifier: AGPL-3.0-only
package it.xcenter.pilot;

import static it.xcenter.pilot.VaultWire.*;
import static it.xcenter.pilot.ProtectedDevice.*;
import java.util.Arrays;
import java.io.*;
import java.security.*;
import javax.crypto.*;

// This host-JVM fixture intentionally never talks to a real keystore.
final class AndroidCheck {
    private static final BufferedReader INPUT=new BufferedReader(new InputStreamReader(System.in));
    private static String next() throws IOException {
        String line=INPUT.readLine();
        require(line!=null && !line.isEmpty());
        return line;
    }
    private static void send(String... values) {
        for(String part:values) System.out.println(part);
        System.out.flush();
    }
    interface Probe { void run() throws Exception; }
    private static void rejects(Probe check) throws Exception {
        try { check.run(); }
        catch(GeneralSecurityException | SecurityException expected){ return; }
        throw new AssertionError("Unexpected success");
    }
    private static final class TemporaryStore implements Custody {
        String binding;
        KeyPair signer;
        SecretKey wrap;
        Envelope record;
        @Override public KeyPair create(String id) throws Exception {
            require(binding==null);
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
        @Override public Envelope read(String id){ require(id.equals(binding)&&record!=null);return record; }
        @Override public void forget(String id){ require(id.equals(binding));binding=null;signer=null;wrap=null;record=null; }
    }
    private AndroidCheck(){}
    public static void main(String[] args) throws Exception {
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
        Revision fresh=(index,revision)->true;
        ProtectedDevice wrong=new ProtectedDevice(b,approver,store,yes);
        rejects(()->wrong.read("private","sample",1,incoming,fresh));
        Bound changed=new Bound(b.issuer,encode(new byte[32]),b.vault);
        ProtectedDevice other=new ProtectedDevice(changed,pairing.signer,store,yes);
        rejects(()->other.read("private","sample",1,incoming,fresh));
        int[] calls={0};
        ProtectedDevice late=new ProtectedDevice(b,pairing.signer,store,(issuer,account,vault,signer)->++calls[0]<3);
        rejects(()->late.read("private","sample",1,incoming,fresh));
        rejects(()->manager.read("private","other",1,incoming,fresh));
        rejects(()->manager.read("private","sample",2,incoming,fresh));
        rejects(()->manager.read("private","sample",1,incoming,(index,revision)->false));
        rejects(()->manager.write("private","sample",2,new byte[96*1024]));
        byte[] plain=manager.read("private","sample",1,incoming,fresh);
        byte[] updated=Arrays.copyOf(plain,plain.length+1);
        updated[plain.length]=42;
        Signed write=manager.write("private","sample",2,updated);
        send(encode(hash(plain)),write.envelope.iv,write.envelope.data,write.signature);
        String req=next(),target=next();
        long deadline=Long.parseLong(next());
        Consent confirmed=(ns,r,t,ttl)->ns.equals("private")&&r.equals(req)&&t.equals(target)&&ttl==deadline;
        rejects(()->manager.approveBrowser("device-root",req,target,deadline,confirmed));
        rejects(()->manager.approveBrowser("private",req,target,deadline,(ns,r,t,ttl)->false));
        Signed signed=manager.approveBrowser("private",req,target,deadline,confirmed);
        send(signed.sender,signed.envelope.iv,signed.envelope.data,signed.signature);
        store.forget(b.id);
        rejects(()->manager.write("private","sample",3,plain));
        send("forgotten");
    }
}
