// SPDX-License-Identifier: AGPL-3.0-only
package it.xcenter.pilot;

import static it.xcenter.pilot.VaultWire.*;
import java.nio.ByteBuffer;
import java.nio.channels.FileChannel;
import java.nio.file.*;
import java.security.MessageDigest;
import java.util.Arrays;
import javax.crypto.SecretKey;

// A single trusted process serializes commits. Store an encrypted revision
// and sealed-object fingerprint under an opaque per-device index. Drafts
// never advance a floor. A successful write must be read back and opened.
final class RevisionFiles {
    private static final long MAX=9_007_199_254_740_991L;
    private static final String PENDING="pending-";

    private RevisionFiles(){}

    private static Path directory(Path base,String binding) {
        decode(binding,32);
        require(Files.isDirectory(base,LinkOption.NOFOLLOW_LINKS));
        return base.resolve(binding+".revisions");
    }

    static synchronized void apply(Path base,String binding,String index,SecretKey localKey,
                                   long revision,Envelope observed) throws Exception {
        Path dir=directory(base,binding);
        decode(index,32);
        require(revision>=0 && revision<=MAX && (observed==null || revision!=0));
        if(Files.notExists(dir,LinkOption.NOFOLLOW_LINKS)) Files.createDirectory(dir);
        require(Files.isDirectory(dir,LinkOption.NOFOLLOW_LINKS));
        Path file=dir.resolve(index);
        byte[] aad=context("native floor",binding,index);
        long floor=0;
        byte[] fingerprint=new byte[32];
        if(!Files.notExists(file,LinkOption.NOFOLLOW_LINKS)){
            require(Files.isRegularFile(file,LinkOption.NOFOLLOW_LINKS));
            ByteBuffer bytes=ByteBuffer.allocate(69);
            try(FileChannel in=FileChannel.open(file,StandardOpenOption.READ,LinkOption.NOFOLLOW_LINKS)){
                require(in.size()==bytes.capacity());
                while(bytes.hasRemaining()) require(in.read(bytes)>0);
            }
            byte[] raw=bytes.array();
            Envelope sealed=new Envelope(raw[0],encode(Arrays.copyOfRange(raw,1,13)),
                                         encode(Arrays.copyOfRange(raw,13,69)));
            ByteBuffer saved=ByteBuffer.wrap(sealed.open(localKey,aad));
            floor=saved.getLong();
            saved.get(fingerprint);
            require(floor>0 && floor<=MAX);
        }
        if(observed==null){
            require(revision==0 ? floor==0 : revision==floor+1);
            return;
        }
        byte[] mark=hash(context("native sealed object",observed.iv,observed.data));
        require(revision>floor || (revision==floor && MessageDigest.isEqual(mark,fingerprint)));
        if(revision==floor) return;
        byte[] body=ByteBuffer.allocate(40).putLong(revision).put(mark).array();
        Envelope sealed=seal(localKey,body,aad);
        ByteBuffer bytes=ByteBuffer.allocate(69);
        bytes.put((byte)1).put(decode(sealed.iv,12)).put(decode(sealed.data,56)).flip();
        Path pending=Files.createTempFile(dir,PENDING,".tmp");
        try {
            try(FileChannel out=FileChannel.open(pending,StandardOpenOption.WRITE,LinkOption.NOFOLLOW_LINKS)){
                while(bytes.hasRemaining()) require(out.write(bytes)>0);
                out.force(true);
            }
            Files.move(pending,file,StandardCopyOption.ATOMIC_MOVE,StandardCopyOption.REPLACE_EXISTING);
        } finally { Files.deleteIfExists(pending); }
    }

    static synchronized void forget(Path base,String binding) throws Exception {
        Path dir=directory(base,binding);
        if(Files.notExists(dir,LinkOption.NOFOLLOW_LINKS)) return;
        require(Files.isDirectory(dir,LinkOption.NOFOLLOW_LINKS));
        try(DirectoryStream<Path> entries=Files.newDirectoryStream(dir)){
            for(Path file:entries){
                String name=file.getFileName().toString();
                if(!name.startsWith(PENDING) || !name.endsWith(".tmp")) decode(name,32);
                require(Files.isRegularFile(file,LinkOption.NOFOLLOW_LINKS));
                Files.delete(file);
            }
        }
        Files.delete(dir);
    }
}
