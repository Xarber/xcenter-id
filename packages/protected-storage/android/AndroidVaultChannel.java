// SPDX-License-Identifier: AGPL-3.0-only
package it.xcenter.pilot;

import android.os.Looper;
import android.os.SystemClock;
import android.util.JsonReader;
import android.util.JsonToken;
import java.io.*;
import java.util.*;
import java.net.*;
import javax.net.ssl.HttpsURLConnection;
import java.nio.charset.StandardCharsets;
import static it.xcenter.pilot.VaultWire.*;

// The signed app supplies the fixed issuer and newly confirmed native
// account. No URL, credential or account may come from a script or Intent.
// Runs in a private process without a shared HTTP cookie jar or cache.
final class AndroidVaultChannel extends VaultChannel {
    interface Session { boolean current(); }
    private final long deadline=SystemClock.elapsedRealtime()+240_000;
    private final Session active;
    private volatile String credential;

    AndroidVaultChannel(String issuer,String owner,String token,Session active) throws Exception {
        super(issuer,accountId(owner));
        decode(token,32);
        this.active=active;
        credential=token;
    }

    private static String accountId(String owner) throws Exception {
        require(owner.length()<=128);
        return encode(hash(array("vault-account-v1",owner).getBytes(StandardCharsets.UTF_8)));
    }
    @Override void check() throws Expired {
        if(credential==null || SystemClock.elapsedRealtime()>=deadline || !active.current())throw new Expired();
    }
    @Override void close(){credential=null;}
    @Override Reply post(Action action,byte[] body) throws Exception {
        require(Looper.getMainLooper()!=Looper.myLooper() && CookieHandler.getDefault()==null);
        check();
        String token=credential;
        require(token!=null);
        String endpoint=issuer+"/account/protected-vault/"+action.path;
        HttpsURLConnection http=(HttpsURLConnection)new URL(endpoint).openConnection();
        try {
            http.setInstanceFollowRedirects(false);
            http.setUseCaches(false);
            http.setAllowUserInteraction(false);
            http.setConnectTimeout(10_000);
            http.setReadTimeout(10_000);
            http.setRequestMethod("POST");
            http.setDoOutput(true);
            // Do not automatically replay a body after a redirect or challenge.
            http.setFixedLengthStreamingMode(body.length);
            http.setRequestProperty("Content-Type","application/json");
            http.setRequestProperty("Accept-Encoding","identity");
            http.setRequestProperty("Cache-Control","no-store");
            http.setRequestProperty("Authorization","Bearer "+token);
            http.setRequestProperty("X-AuthNJS-Native","account-manager");
            http.setRequestProperty("X-AuthNJS-Request","account-consent");
            http.setRequestProperty("X-XID-Vault-Account",account);
            check();
            long until=SystemClock.elapsedRealtime()+15_000;
            try(OutputStream output=http.getOutputStream()){
                check();
                output.write(body);
            }
            int status=http.getResponseCode();
            check();
            require(endpoint.equals(http.getURL().toExternalForm()));
            if(status==404 && action==Action.RECEIVE)throw new Pending();
            if(status==401 || status==403)throw new Expired();
            if(status!=200 && status!=201)throw new IOException();
            String type=http.getContentType();
            require(type!=null && type.split(";",2)[0].trim().equalsIgnoreCase("application/json")
                && http.getContentLengthLong()<=32768L);
            ByteArrayOutputStream data=new ByteArrayOutputStream();
            try(InputStream input=http.getInputStream()){
                byte[] buffer=new byte[4096];
                for(int n;(n=input.read(buffer))!=-1;){
                    check();
                    require(SystemClock.elapsedRealtime()<until && data.size()+n<=32768);
                    data.write(buffer,0,n);
                }
            }
            return parse(data.toByteArray());
        } finally {http.disconnect();}
    }

    static Reply parse(byte[] data) throws IOException {
        require(data.length>0&&data.length<=32768);
        try(JsonReader reader=new JsonReader(new InputStreamReader(new ByteArrayInputStream(data),
                StandardCharsets.UTF_8.newDecoder()))){
            reader.setLenient(false);
            Reply reply=new Reply(value(reader,0));
            require(reader.peek()==JsonToken.END_DOCUMENT);
            return reply;
        }
    }

    private static Object value(JsonReader reader,int depth) throws IOException {
        require(depth<=6);
        switch(reader.peek()){
            case BEGIN_OBJECT:
                Map<String,Object> fields=new HashMap<>();
                reader.beginObject();
                while(reader.hasNext()){
                    String name=reader.nextName();
                    require(name.length()<=64 && !fields.containsKey(name) && fields.size()<32);
                    fields.put(name,value(reader,depth+1));
                }
                reader.endObject();
                return fields;
            case BEGIN_ARRAY:
                List<Object> parts=new ArrayList<>();
                reader.beginArray();
                while(reader.hasNext()){
                    require(parts.size()<16);
                    parts.add(value(reader,depth+1));
                }
                reader.endArray();
                return parts;
            case STRING:return reader.nextString();
            case NUMBER:return Long.valueOf(reader.nextString());
            case BOOLEAN:return reader.nextBoolean();
            case NULL:reader.nextNull();return null;
            default:throw new IOException();
        }
    }
}
