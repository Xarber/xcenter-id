// SPDX-License-Identifier: AGPL-3.0-only
package it.xcenter.pilot;

import static it.xcenter.pilot.AndroidCheck.*;
import static it.xcenter.pilot.VaultHost.*;
import static it.xcenter.pilot.VaultWire.*;
import java.util.*;
import java.io.IOException;
import java.security.GeneralSecurityException;
import java.nio.charset.StandardCharsets;

final class AndroidHostCheck {
    private static void rejects(Probe operation) throws Exception {
        try {operation.run();}
        catch(GeneralSecurityException | SecurityException | VaultChannel.Pending | IOException error){return;}
        throw new AssertionError("Unexpected approval");
    }
    private static Object read(String type) throws Exception {
        switch(type){
            case "null":return null;
            case "text":{
                String wire=next();
                return wire.equals("-")?"":new String(Base64.getUrlDecoder().decode(wire),StandardCharsets.UTF_8);
            }
            case "boolean":return Boolean.valueOf(next());
            case "number":return Long.valueOf(next());
            case "object":{
                Map<String,Object> fields=new LinkedHashMap<>();
                for(int n=Integer.parseInt(next());n>0;n--)fields.put(next(),read(next()));
                return fields;
            }
            case "list":{
                List<Object> items=new ArrayList<>();
                for(int n=Integer.parseInt(next());n>0;n--)items.add(read(next()));
                return items;
            }
            default:throw new AssertionError("Unknown reply");
        }
    }

    private static final class Pipe extends VaultChannel {
        private final String label;
        private boolean open=true;
        Pipe(String label,String issuer,String account) throws Exception {
            super(issuer,account);
            this.label=label;
        }
        void check(){require(open);}
        void close(){open=false;}
        Reply post(Action action,byte[] body) throws Exception {
            send(label,action.path,encode(body));
            String response=next();
            if("lost".equals(response))throw new IOException();
            if("pending".equals(response))throw new Pending();
            return new Reply(read(response));
        }
    }

    static void run() throws Exception {
        String issuer=next(),account=next();
        rejects(()->new Pipe("a",issuer+"/path",account));
        TemporaryStore firstStore=new TemporaryStore();
        VaultHost first=new VaultHost(new Pipe("a",issuer,account),firstStore);
        VaultHost phone=new VaultHost(new Pipe("b",issuer,account),new TemporaryStore());
        VaultHost last=new VaultHost(new Pipe("c",issuer,account),new TemporaryStore());
        require(first.open().access==Access.START);
        first.begin();
        first.cancel();
        rejects(()->first.finish("forgotten"));
        String saved=first.begin();
        rejects(()->first.finish(encode(new byte[32])));
        rejects(()->first.finish(saved));
        Home a=first.open();
        require(a.username.equals("demo") && a.access==Access.TRUSTED && a.devices.size()==1);
        firstStore.unavailable=true;
        rejects(first::open);
        firstStore.unavailable=false;
        byte[] source=new byte[VaultDocument.BLOCK+4];
        Arrays.fill(source,(byte)93);
        VaultDocument file=first.saveDocument("synthetic-file.bin",source.length,false,new java.io.ByteArrayInputStream(source));
        String pin=a.devices.get(0).code;
        require(phone.open().access==Access.CONNECT);
        rejects(()->phone.connect("wrong device"));
        Comparison pairing=phone.connect(pin);
        rejects(()->phone.accept(false));
        rejects(()->phone.accept(true));
        VaultReview review=first.open().requests.get(0);
        require(pairing.code.equals(review.comparison));
        rejects(()->first.decide(review,true,"x"));
        first.decide(review,true,pairing.code.substring(pairing.code.length()-4));
        Home b=phone.accept(true);
        VaultDocument.Page page=phone.documents(null);
        require(!page.more&&page.items.size()==1);
        file.matches(page.items.get(0));
        java.io.ByteArrayOutputStream copy=new java.io.ByteArrayOutputStream();
        phone.readDocument(file,copy);
        require(Arrays.equals(source,copy.toByteArray()));
        require(!b.me.equals(a.me) && b.access==Access.TRUSTED && b.devices.size()==2);
        rejects(()->phone.accept(true));
        require(last.open().access==Access.CONNECT);
        String sender=b.devices.stream().filter(m->m.signer.equals(b.me)).findFirst().orElseThrow().code;
        last.connect(sender);
        VaultReview rejected=phone.open().requests.get(0);
        require(phone.decide(rejected,false,"").requests.isEmpty());
        rejects(()->last.accept(true));
        last.cancel();
        require(last.open().access==Access.CONNECT);
        String comparison=last.connect(sender).code;
        VaultReview fresh=phone.open().requests.get(0);
        phone.decide(fresh,true,comparison.substring(comparison.length()-4));
        Home c=last.accept(true);
        require(c.devices.size()==3);
        rejects(()->last.remove(c.me));
        require(phone.remove(c.me).devices.size()==2);
        require(last.open().access==Access.REPLACE_LOCAL);
        rejects(()->last.recover(saved,false));
        rejects(()->last.recover(saved,true));
        Home recovered=last.open();
        require(recovered.access==Access.TRUSTED && recovered.devices.size()==1);
        file.matches(last.documents(null).items.get(0));
        last.removeDocument(file);
        require(last.documents(null).items.isEmpty());
        rejects(()->first.documents(null));
        require(first.open().access==Access.REPLACE_LOCAL);
        require(phone.open().access==Access.REPLACE_LOCAL);
        first.lock();phone.lock();last.lock();
        rejects(last::open);
        send("locked");
    }
}
