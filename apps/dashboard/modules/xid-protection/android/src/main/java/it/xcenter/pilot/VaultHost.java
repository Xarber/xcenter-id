// SPDX-License-Identifier: AGPL-3.0-only
package it.xcenter.pilot;

import java.util.*;
import static it.xcenter.pilot.VaultWire.*;
import static it.xcenter.pilot.VaultChannel.*;
import static it.xcenter.pilot.VaultChannel.Action.*;
import static it.xcenter.pilot.ProtectedDevice.*;
import static it.xcenter.pilot.VaultEnrollment.*;

// Internal to the separately trusted native app. All operations run on one
// worker. UI code receives neither raw device keys nor a general signing API.
final class VaultHost {
    enum Access { START, CONNECT, REPLACE_LOCAL, TRUSTED }
    static final class Home {
        final String username,me;
        final Access access;
        final List<VaultState.Member> devices;
        final List<VaultReview> requests;
        Home(VaultState status,String local){
            username=status.name;
            if(local!=null && status.signers.contains(local)){
                access=Access.TRUSTED;
                me=local;
                devices=status.devices;
                requests=status.requests;
            }else{
                access=status.info==null?Access.START:local==null?Access.CONNECT:Access.REPLACE_LOCAL;
                me=null;
                devices=Collections.emptyList();
                requests=Collections.emptyList();
            }
        }
    }

    private final VaultChannel remote;
    private final Local store;
    private final VaultEnrollment enrollment;
    private VaultState currentState;
    private String local;
    private Setup setup;
    private Registration registration;
    private Connection pair;

    VaultHost(VaultChannel service,Local custody){
        remote=service;
        store=custody;
        enrollment=new VaultEnrollment(store,b->{
            remote.check();
            return b.issuer.equals(remote.issuer)&&b.account.equals(remote.account);
        });
    }

    void cancel(){
        setup=null;
        if(pair!=null)pair.receiver.close();
        pair=null;
    }
    void lock(){
        remote.close();
        cancel();
        local=null;
        registration=null;
        currentState=null;
    }

    private VaultState state(String reviewer) throws Exception {
        Reply data=remote.call(STATUS,reviewer==null?body():body("device",reviewer));
        VaultState state=new VaultState(remote,data,reviewer);
        state.matches(currentState,registration!=null);
        return state;
    }

    Home open() throws Exception {
        VaultState latest=state(null);
        if(registration!=null){
            if(latest.info==null)return commit(registration);
            registration.confirm(latest.info,latest.signers);
            registration=null;
        }
        currentState=latest;
        if(latest.info!=null){
            local=store.existing(latest.binding.id);
            remote.check();
            if(local!=null && latest.signers.contains(local))latest=state(local);
        }
        return new Home(latest,local);
    }

    String begin() throws Exception {
        require(currentState!=null && registration==null && setup==null && state(null).info==null);
        String[] secret=new String[1];
        try {
            setup=enrollment.begin(remote.issuer,remote.account,code->secret[0]=code);
            return secret[0];
        } finally {secret[0]=null;}
    }

    private Home commit(Registration record) throws Exception {
        Info info=record.info;
        Body authority=body("signer",info.authority,"wrapped",info.wrapped);
        Reply result=remote.call(CREATE,body("id",info.id,"device",record.device,
            "recovery",info.recovery,"authority",authority));
        require(result.text("id").equals(info.id));
        VaultState latest=state(null);
        record.confirm(latest.info,latest.signers);
        currentState=latest;
        registration=null;
        Home ready=open();
        require(record.device.equals(ready.me));
        return ready;
    }

    Home finish(String code) throws Exception {
        require(setup!=null && registration==null && state(null).info==null);
        registration=enrollment.finish(setup,code);
        setup=null;
        return commit(registration);
    }

    Home recover(String code,boolean confirmed) throws Exception {
        require(confirmed && pair==null && currentState!=null && currentState.info!=null);
        VaultState latest=state(null);
        require(local==null || !latest.signers.contains(local));
        local=enrollment.recover(latest.binding,latest.info,code,local!=null,new Recovery(){
            public boolean confirmReplacement(){return confirmed;}
            public List<String> devices() throws Exception{return state(null).signers;}
            public Challenge prepare(String id,String device) throws Exception {
                Reply reply=remote.call(CHALLENGE,body("id",id,"device",device));
                return new Challenge(reply.text("id"),reply.text("device"),reply.text("nonce"),reply.number("expires"));
            }
            public void replace(String id,String device,String nonce,String signature,String proof) throws Exception {
                Reply reply=remote.call(RESTORE,body("id",id,"device",device,"nonce",nonce,"signature",signature,"proof",proof));
                require(id.equals(reply.text("id"))&&device.equals(reply.text("device")));
            }
        });
        String expected=local;
        Home ready=open();
        require(expected.equals(ready.me));
        return ready;
    }

    static final class Comparison {
        final String code;
        final long expires;
        Comparison(String code,long expires){this.code=code;this.expires=expires;}
    }

    private static final class Connection {
        final Pairing receiver;
        final String sender,id;
        final Comparison comparison;
        final Body claim;
        final String[] scope;
        Connection(Pairing receiver,String sender,Reply request) throws Exception {
            this.receiver=receiver;
            this.sender=sender;
            id=request.text("id");
            scope=request.scope();
            long expires=request.number("expires");
            String code=receiver.prepare(id,request.text("target"),scope,expires);
            comparison=new Comparison(code,expires);
            claim=body("id",id,"signature",receiver.claim(code));
        }
        Reply packet(Reply result){
            require(sender.equals(result.text("device")) && id.equals(result.text("requestId"))
                && receiver.target.equals(result.text("target")) && "device".equals(result.text("mode"))
                && result.number("expiry")==comparison.expires && Arrays.equals(scope,result.scope()));
            return result.part("packet");
        }
    }

    Comparison connect(String pin) throws Exception {
        require(local==null && pair==null && currentState!=null && currentState.info!=null);
        VaultState fresh=state(null);
        String sender=fresh.sender(pin);
        Pairing receiver=new Pairing(fresh.binding,sender,store);
        try {
            require(!fresh.signers.contains(receiver.signer));
            Reply request=remote.call(PAIR,body("target",receiver.target,"device",receiver.signer));
            pair=new Connection(receiver,sender,request);
            return pair.comparison;
        } finally {if(pair==null)receiver.close();}
    }

    Home accept(boolean confirmed) throws Exception {
        require(pair!=null && confirmed);
        Connection entry=pair;
        current(entry.comparison.expires);
        require(state(null).signers.contains(entry.sender));
        Reply result=remote.call(RECEIVE,entry.claim);
        try {
            Reply packet=entry.packet(result);
            entry.receiver.receive(entry.sender,packet.text("sender"),packet.envelope("envelope"),result.text("signature"),
                (issuer,account,vault,device)->state(null).signers.contains(entry.sender));
            Reply done=remote.call(CLAIM,entry.claim);
            entry.packet(done);
            require(result.text("signature").equals(done.text("signature")));
            Home home=open();
            require(entry.receiver.signer.equals(home.me));
            return home;
        } finally {cancel();}
    }

    private ProtectedDevice manager() throws Exception {
        require(local!=null && currentState!=null && state(null).signers.contains(local));
        return new ProtectedDevice(currentState.binding,local,store,(issuer,account,vault,device)->{
            remote.check();
            return remote.issuer.equals(issuer)&&remote.account.equals(account)
                &&currentState.info.id.equals(vault)&&device.equals(local);
        });
    }

    VaultDocument document(String id) throws Exception {
        return manager().document(remote,id);
    }
    VaultDocument.Page documents(String after) throws Exception {
        return manager().documents(remote,after);
    }
    VaultDocument saveDocument(String name,long size,boolean text,java.io.InputStream input) throws Exception {
        return manager().saveDocument(remote,name,size,text,input);
    }
    void readDocument(VaultDocument item,java.io.OutputStream output) throws Exception {
        manager().readDocument(remote,item,output);
    }
    void removeDocument(VaultDocument item) throws Exception {
        manager().removeDocument(remote,item);
    }

    Home decide(VaultReview review,boolean allow,String group) throws Exception {
        ProtectedDevice manager=manager();
        VaultReview.Refresh refresh=()->state(local).pending(review.id);
        if(allow){
            require(group.length()==4 && review.comparison.endsWith(group.toLowerCase(Locale.ROOT)));
            Signed signed=manager.approve(review,review.comparison,refresh);
            Body packet=body("sender",signed.sender,"envelope",signed.envelope);
            Body grant=body("scope",review.scope(),"requestId",review.id,"target",review.target,
                "mode",review.mode,"expiry",review.expires,"packet",packet);
            remote.call(APPROVE,body("device",local,"approval",grant,"signature",signed.signature)).ok();
        }else{
            String signature=manager.decline(review,refresh);
            remote.call(DECLINE,body("device",local,"id",review.id,"signature",signature)).ok();
        }
        return open();
    }

    Home remove(String target) throws Exception {
        ProtectedDevice manager=manager();
        require(!local.equals(target) && state(null).signers.contains(target));
        Reply r=remote.call(REVOKE,body("device",local,"target",target));
        String nonce=r.text("nonce");
        String signature=manager.revoke(r.scope(),r.text("target"),nonce,r.number("expires"),target);
        remote.call(REMOVE,body("device",local,"nonce",nonce,"signature",signature)).ok();
        Home home=open();
        for(VaultState.Member member:home.devices)require(!member.signer.equals(target));
        return home;
    }
}
