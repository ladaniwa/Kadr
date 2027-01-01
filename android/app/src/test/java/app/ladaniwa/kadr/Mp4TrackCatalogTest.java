package app.ladaniwa.kadr;

import org.junit.Test;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import static org.junit.Assert.*;

/** Synthetic ISO-BMFF box fixtures, not excerpts of user media. */
public final class Mp4TrackCatalogTest {
    private static byte[] bytes(String s) { return s.getBytes(StandardCharsets.ISO_8859_1); }
    private static byte[] num(int i) { return ByteBuffer.allocate(4).putInt(i).array(); }
    private static byte[] cat(byte[]... chunks) {
        ByteArrayOutputStream out=new ByteArrayOutputStream();
        for (byte[] c:chunks) out.write(c,0,c.length);
        return out.toByteArray();
    }
    private static byte[] box(String type, byte[]... chunks) {
        byte[] b=cat(chunks); return cat(num(b.length+8),bytes(type),b);
    }
    private static byte[] track(int id, String type, String handler, byte[]... extra) {
        return box("trak",box("tkhd",new byte[12],num(id),new byte[68]),
            box("mdia",box("hdlr",new byte[8],bytes(type),new byte[12],bytes(handler+"\0"))),cat(extra));
    }
    private static byte[] name(String label) { return box("udta",box("name",label.getBytes(StandardCharsets.UTF_8))); }
    private static Mp4TrackCatalog parse(byte[] b) {
        return Mp4TrackCatalog.read(b.length,(p,d)-> {
            if(p<0 || p>b.length-d.length) throw new IOException();
            System.arraycopy(b,(int)p,d,0,d.length);
        });
    }
    @Test public void realSilentFileHasFourTrackTitlesAndSeparateChapterReference() throws IOException {
        try(java.io.RandomAccessFile f=new java.io.RandomAccessFile("src/androidTest/assets/track-names-chapters-probe.mp4","r")) {
            Mp4TrackCatalog c=Mp4TrackCatalog.read(f.length(),(p,d)->{ f.seek(p); f.readFully(d); });
            assertEquals("Kravec",c.audioTitle("2",1)); assertEquals("NovaFilm",c.audioTitle("3",1));
            assertEquals("LostFilm",c.audioTitle("4",1)); assertEquals("Original",c.audioTitle("5",1));
            assertTrue(c.isChapter("6",1)); assertFalse(c.isChapter("4",1));
        }
    }

    @Test public void exactContainerIdentityNotLanguageOrOrder() {
        // The chapter target is a real timed-text track; another genuine subtitle remains selectable.
        Mp4TrackCatalog c=parse(box("moov",track(41,"vide","VideoHandler",box("tref",box("chap",num(99)))),
            track(3,"soun","SoundHandler",name("NovaFilm")),track(15,"soun","LostFilm"),track(7,"soun","SoundHandler",name("Kravec")),
            track(69,"soun","Original"),track(5,"sbtl","SubtitleHandler"),track(99,"text","Chapters")));
        assertEquals("Original", c.audioTitle("69",1));
        assertEquals("Kravec",c.audioTitle("7",1)); assertEquals("LostFilm",c.audioTitle("15",1));
        assertEquals("NovaFilm",c.audioTitle("3",1));
        assertTrue(c.isChapter("99",1)); assertFalse(c.isChapter("5",1));
        assertFalse(c.isChapter("99",2)); assertNull(c.audioTitle("3",2));
        for(String id:new String[]{"03","3.0","#3","ru","0","99999999999999",null})
            assertNull(c.audioTitle(id,1));
    }
    @Test public void trackScopedNameWinsOverGenericHandlerAndMovieTitle() {
        Mp4TrackCatalog c=parse(box("moov",box("udta",box("name",bytes("Movie title"))),
            track(1,"soun","SoundHandler"),track(2,"soun","Commentary",name("Студия")),track(3,"vide","Should not leak")));
        assertNull(c.audioTitle("1",1)); assertEquals("Студия",c.audioTitle("2",1)); assertNull(c.audioTitle("3",1));
    }
    @Test public void duplicateOrMalformedIdAndAmbiguousTitlesDoNotCrossTracks() {
        assertNull(parse(box("moov",track(2,"soun","A"),track(2,"soun","B"))).audioTitle("2",1));
        assertNull(parse(box("moov",track(1,"soun","A",box("udta",box("name",bytes("A")),box("name",bytes("B"))))))
            .audioTitle("1",1));
        assertNull(parse(box("moov",track(1,"soun","SoundHandler",box("udta",box("name",new byte[]{(byte)0xff}))))).audioTitle("1",1));
        assertNull(parse(cat(box("moov",track(1,"soun","A")),bytes("x"))).audioTitle("1",1));
        assertNull(parse(cat(box("moov",track(1,"soun","A")),box("moov",track(2,"soun","B")))).audioTitle("1",1));
        assertNull(parse(box("moov",track(1,"soun","SoundHandler",box("udta",box("name",new byte[5000]))))).audioTitle("1",1));
    }
    @Test public void skipsMultiGigabyteMediaWithoutReadingSamples() {
        byte[] moov=box("moov",track(2,"soun","SoundHandler",name("Voice")));
        long end=5L<<30;
        byte[] header=cat(num(1),bytes("mdat"),ByteBuffer.allocate(8).putLong(end).array());
        int[] bytes={0}; Mp4TrackCatalog c=Mp4TrackCatalog.read(end+moov.length,(p,b)-> {
            bytes[0]+=b.length;
            if(p>=0 && p<=header.length-b.length) System.arraycopy(header,(int)p,b,0,b.length);
            else if(p>=end && p-end<=moov.length-b.length) System.arraycopy(moov,(int)(p-end),b,0,b.length);
            else throw new AssertionError("read media payload");
        });
        assertEquals("Voice",c.audioTitle("2",1)); assertTrue(bytes[0]<512);
    }
    @Test public void badLargeSizeAndExcessiveBoxesFailClosed() {
        assertNull(parse(cat(num(1),bytes("moov"),ByteBuffer.allocate(8).putLong(-2L).array())).audioTitle("1",1));
        byte[][] noise=new byte[3000][]; Arrays.fill(noise,box("free"));
        assertNull(parse(box("moov",track(1,"soun","A"),cat(noise))).audioTitle("1",1));
    }
}
