// SPDX-License-Identifier: AGPL-3.0-only
package it.xcenter.pilot;

import static it.xcenter.pilot.VaultWire.*;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.util.Arrays;

// An immutable review. Never read a replacement scope, target or expiration
// out of a second response when constructing the proof.
final class VaultReview {
    interface Refresh { VaultReview pending() throws Exception; }
    final String mode,id,target,approver,comparison;
    final long expires;
    private final String[] scope;

    VaultReview(ProtectedDevice.Bound b,String signer,String mode,String id,String target,
                String[] fields,long expires) throws GeneralSecurityException {
        current(expires);
        decode(id,32);
        publicKey(target);
        publicKey(signer);
        require(!target.equals(signer));
        this.scope=fields.clone();
        if("web".equals(mode)){
            require(scope.length==3 && b.issuer.equals(scope[0]) && b.vault.equals(scope[1]));
            b.collection(scope[2]);
        } else {
            require("device".equals(mode) && scope.length==4 && b.issuer.equals(scope[0])
                && b.vault.equals(scope[1]) && "device-root".equals(scope[2]));
            require(!signer.equals(scope[3]) && !target.equals(scope[3]));
            publicKey(scope[3]);
        }
        this.mode=mode; this.id=id; this.target=target;
        this.expires=expires; this.approver=signer;
        comparison=fingerprint(id,this.scope,target,expires,approver);
    }

    boolean enrollsDevice(){ return mode.equals("device"); }
    String purpose(){ return enrollsDevice()?scope[3]:scope[2]; }
    String[] scope(){ return scope.clone(); }

    void matches(VaultReview current){
        require(current!=null && mode.equals(current.mode) && id.equals(current.id)
            && target.equals(current.target) && expires==current.expires
            && approver.equals(current.approver) && Arrays.equals(scope,current.scope));
    }

    String[] fields(String... extra){
        String[] result=Arrays.copyOf(scope,scope.length+extra.length);
        System.arraycopy(extra,0,result,scope.length,extra.length);
        return result;
    }

    static String fingerprint(String id,String[] scope,String target,long deadline,String approver)
            throws GeneralSecurityException {
        String json = "[\"xid-device-pairing-v1\","+quote(id)+","+array(scope)+","+quote(target)
            +","+deadline+","+quote(approver)+"]";
        return groups(json);
    }

    static String groups(String json) throws GeneralSecurityException {
        byte[] bytes=hash(json.getBytes(StandardCharsets.UTF_8));
        StringBuilder result=new StringBuilder();
        for(int i=0;i<16;i++){
            if(i>0 && i%2==0) result.append(' ');
            result.append(Integer.toHexString((bytes[i]&255)|256).substring(1));
        }
        return result.toString();
    }
}
