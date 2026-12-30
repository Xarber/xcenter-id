// SPDX-License-Identifier: AGPL-3.0-only
package it.xcenter.pilot;

import java.util.*;
import java.nio.charset.StandardCharsets;
import static it.xcenter.pilot.VaultWire.*;

// Bound to one authenticated owner for a single foreground operation. Only
// these endpoints and strongly typed fields cross the transport boundary.
abstract class VaultChannel {
    enum Action {
        STORE_OBJECT("object"), READ_OBJECT("read-object"), LIST_DOCUMENTS("list-documents"), REMOVE_DOCUMENT("remove-document"),
        REDEEM("redeem"), CLOSE("close"), STATUS("review-state"), CREATE("initialize"), PAIR("request-device"),
        RECEIVE("receive-device"), CLAIM("claim"), APPROVE("approve"), DECLINE("decline"),
        REVOKE("prepare-revoke"), REMOVE("revoke-device"),
        CHALLENGE("prepare-recovery"), RESTORE("recover-device");
        final String path;
        Action(String path){this.path=path;}
    }
    static final class Pending extends Exception {
        private static final long serialVersionUID=1L;
    }
    static final class Expired extends Exception {
        private static final long serialVersionUID=1L;
    }

    static final class Reply {
        private final Map<?,?> values;
        Reply(Object raw){
            require(raw instanceof Map);
            values=(Map<?,?>)raw;
        }
        private Object value(String key){
            require(values.containsKey(key));
            return values.get(key);
        }
        boolean flag(String name){
            Object field=value(name);
            require(field instanceof Boolean);
            return (Boolean)field;
        }
        void ok(){require(Boolean.TRUE.equals(value("ok")));}
        Reply part(String key){return new Reply(value(key));}
        boolean empty(String key){return value(key)==null;}
        String text(String key){
            Object field=value(key);
            require(field instanceof String);
            return (String)field;
        }
        long number(String key){
            Object n=value(key);
            require(n instanceof Long);
            return (Long)n;
        }
        Envelope envelope(String key){
            Reply item=part(key);
            require(item.number("version")==1);
            return new Envelope(1,item.text("iv"),item.text("data"));
        }
        private List<?> list(String key,int max){
            Object raw=value(key);
            require(raw instanceof List && ((List<?>)raw).size()<=max);
            return (List<?>)raw;
        }
        List<Reply> rows(String key,int max){
            List<Reply> items=new ArrayList<>();
            for(Object item:list(key,max))items.add(new Reply(item));
            return items;
        }
        String[] scope(){
            List<?> parts=list("scope",4);
            for(Object value:parts)require(value instanceof String);
            return parts.toArray(new String[0]);
        }
    }

    static final class Body {
        final String json;
        private Body(String json){this.json=json;}
        private static String wire(Object value){
            if(value instanceof String)return quote((String)value);
            if(value instanceof Long)return Long.toString((Long)value);
            if(value instanceof String[])return array((String[])value);
            if(value instanceof Envelope){
                Envelope env=(Envelope)value;
                return body("version",1L,"iv",env.iv,"data",env.data).json;
            }
            require(value instanceof Body);
            return ((Body)value).json;
        }
    }
    static Body body(Object... fields){
        require(fields.length%2==0);
        StringJoiner joined=new StringJoiner(",","{","}");
        for(int i=0;i<fields.length;i+=2)joined.add(quote((String)fields[i])+":"+Body.wire(fields[i+1]));
        return new Body(joined.toString());
    }

    final String issuer,account;
    VaultChannel(String issuer,String account) throws Exception {
        ProtectedDevice.Bound.validate(issuer);
        decode(account,32);
        this.issuer=issuer;this.account=account;
    }
    abstract void check() throws Exception;
    abstract void close();
    abstract Reply post(Action action,byte[] body) throws Exception;

    final Reply call(Action action,Body body) throws Exception {
        check();
        byte[] bytes=body.json.getBytes(StandardCharsets.UTF_8);
        require(bytes.length<=(action==Action.STORE_OBJECT?134*1024:8192));
        Reply result=post(action,bytes);
        check();
        return result;
    }
}
