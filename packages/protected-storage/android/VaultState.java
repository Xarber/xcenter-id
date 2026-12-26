// SPDX-License-Identifier: AGPL-3.0-only
package it.xcenter.pilot;

import java.util.*;
import static it.xcenter.pilot.VaultWire.*;
import it.xcenter.pilot.VaultChannel.Reply;
import it.xcenter.pilot.ProtectedDevice.Bound;
import it.xcenter.pilot.VaultEnrollment.Info;

// A validated, single-owner snapshot. Reject the entire snapshot if an
// identity, deadline or scope does not unambiguously match the signed UI.
final class VaultState {
    static final class Member {
        final String signer,code;
        final long created;
        Member(Bound b,Reply row) throws Exception {
            signer=row.text("signer");
            publicKey(signer);
            code=VaultReview.groups(array("xid-device-identifier-v1",b.issuer,b.account,b.vault,signer));
            created=row.number("created");
        }
    }

    final String name;
    final Info info;
    final Bound binding;
    final List<String> signers;
    final List<Member> devices;
    final List<VaultReview> requests;

    VaultState(VaultChannel service,Reply data,String me) throws Exception {
        require(data.text("account").equals(service.account));
        name=data.text("username");
        require(name.matches("[a-zA-Z0-9._-]{1,128}"));
        List<String> keys=new ArrayList<>();
        List<Member> members=new ArrayList<>();
        List<VaultReview> reviews=new ArrayList<>();
        List<Reply> roster=data.rows("devices",8), pending=data.rows("requests",10);
        if(data.empty("vault")){
            require(me==null&&roster.isEmpty()&&pending.isEmpty());
            info=null;binding=null;
        }else{
            Reply vault=data.part("vault"),authority=vault.part("authority");
            info=new Info(vault.text("id"),vault.envelope("recovery"),authority.text("signer"),authority.envelope("wrapped"));
            binding=new Bound(service.issuer,service.account,info.id);
            publicKey(info.authority);
            require(info.recovery.data.length()==64 && info.wrapped.data.length()<=683 && !roster.isEmpty());
            for(Reply row:roster){
                Member member=new Member(binding,row);
                require(!keys.contains(member.signer) && !info.authority.equals(member.signer));
                keys.add(member.signer);
                members.add(member);
            }
            require(me==null?pending.isEmpty():keys.contains(me));
            Set<String> seen=new HashSet<>();
            for(Reply row:pending){
                String id=row.text("id");
                require(seen.add(id));
                reviews.add(new VaultReview(binding,me,row.text("mode"),id,row.text("target"),row.scope(),row.number("expires")));
            }
        }
        devices=Collections.unmodifiableList(members);
        signers=Collections.unmodifiableList(keys);
        requests=Collections.unmodifiableList(reviews);
    }

    void matches(VaultState old,boolean setup){
        if(old==null)return;
        require(name.equals(old.name));
        if(setup){require(old.info==null);return;}
        if(old.info==null){require(info==null);return;}
        require(info!=null && info.matches(old.info));
    }

    VaultReview pending(String id){
        for(VaultReview r:requests)if(r.id.equals(id))return r;
        throw new SecurityException();
    }

    String sender(String input){
        String pin=input.replaceAll("\\s","").toLowerCase(Locale.ROOT);
        String found=null;
        for(Member m:devices){
            if(m.code.replace(" ","").equals(pin)){
                require(found==null);
                found=m.signer;
            }
        }
        require(found!=null);
        return found;
    }
}
