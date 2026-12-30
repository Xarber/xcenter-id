// SPDX-License-Identifier: AGPL-3.0-only
package it.xcenter.pilot;

import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.util.List;
import static it.xcenter.pilot.VaultWire.*;

// The descriptor, including the original filename and SHA-256, is inside
// the sealed header. Only a random identifier and part count are public.
final class VaultDocument {
    static final int BLOCK=96*1024-16;
    static final class Page {
        final List<VaultDocument> items;
        final boolean more;
        Page(List<VaultDocument> items,boolean more){
            this.items=java.util.Collections.unmodifiableList(items);
            this.more=more;
        }
    }
    final String id,name,digest;
    final boolean text;
    final long size;
    static int blocks(long size){
        require(size>=0&&size<=999999L*BLOCK);
        return (int)(size/BLOCK)+(size%BLOCK==0?0:1);
    }
    static String part(String id,int index){return "blk_"+id.substring(4)+"_"+index;}
    static void validate(String name){
        require(name!=null&&!name.trim().isEmpty()&&name.getBytes(StandardCharsets.UTF_8).length<=255
            &&!name.equals(".")&&!name.equals("..")&&!name.contains("/")&&!name.contains("\\")
            &&name.codePoints().noneMatch(c->Character.isISOControl(c)||Character.getType(c)==Character.FORMAT));
    }
    static byte[] descriptor(long size,String digest,boolean text,String name){
        return ("XID1\n"+size+"\n"+digest+"\n"+(text?"text":"binary")+"\n"+name).getBytes(StandardCharsets.UTF_8);
    }
    VaultDocument(String id,byte[] descriptor) throws Exception {
        require(descriptor.length<=1008);
        String[] parts=StandardCharsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(descriptor)).toString().split("\n",-1);
        require(parts.length==5&&"XID1".equals(parts[0]));
        size=Long.parseLong(parts[1]);
        require(Long.toString(size).equals(parts[1])&&id.matches("doc_[0-9a-f]{32}_"+blocks(size)));
        this.id=id;
        digest=parts[2];
        decode(digest,32);
        text=parts[3].equals("text");
        require(text||parts[3].equals("binary"));
        name=parts[4];
        validate(name);
    }
    void matches(VaultDocument other){
        require(other.id.equals(id)&&other.name.equals(name)&&other.size==size&&other.text==text&&other.digest.equals(digest));
    }
}
