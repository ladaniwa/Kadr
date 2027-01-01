package app.ladaniwa.kadr;

import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;
import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.Arrays;
import java.util.Collections;
import static org.junit.Assert.*;

public class SavedSiteOriginsTest {
    @Rule public TemporaryFolder tmp = new TemporaryFolder();

    @Test public void acceptOnlyPublicHttpsOrigins() {
        assertEquals("https://example.org/", SavedSiteOrigins.canonical(" example.org "));
        assertEquals("https://example.org/", SavedSiteOrigins.canonical("HTTPS://Example.ORG:443/"));
        assertEquals("https://media.example.org/", SavedSiteOrigins.canonical("https://media.example.org"));
        for (String bad: new String[] { "", "http://example.org", "https://example.org:444",
            "https://u:p@example.org/", "https://example.org/video.mp4", "https://example.org/?token=internal",
            "https://example.org/#auth", "https://example.org//", "https://example.org/%2e",
            "https://127.0.0.1", "https://[::1]", "https://a.local/", "https://a.localhost/",
            "https://appassets.androidplatform.net", "https://example.org\u202e", "javascript:foo"})
            assertNull(bad, SavedSiteOrigins.canonical(bad));
    }

    @Test public void persistenceIndependentOfInstancesNoDuplicateOrOrderLoss() throws Exception {
        File dir = tmp.newFolder("saved");
        SavedSiteOrigins one = new SavedSiteOrigins(dir);
        assertTrue(one.read().writable);
        assertTrue(one.add("https://example.org/"));
        assertTrue(one.add("example.net"));
        assertTrue(one.add("EXAMPLE.ORG"));
        SavedSiteOrigins two = new SavedSiteOrigins(dir);
        assertEquals(Arrays.asList("https://example.org/", "https://example.net/"), two.read().origins);
        assertTrue(two.remove("example.org"));
        assertEquals(Collections.singletonList("https://example.net/"), one.read().origins);
    }
    @Test public void damagedAndFutureRecordsRemainUntouched() throws Exception {
        File dir = tmp.newFolder("broken");
        File target = new File(dir, "kadr-saved-origins");
        SavedSiteOrigins shelf = new SavedSiteOrigins(dir);
        for (String contents : new String[]{
            "KADR-SAVED-ORIGINS/2\nfuture\n", "KADR-SAVED-ORIGINS/1\nhttps://example.org/path?secret=x\n",
            "KADR-SAVED-ORIGINS/1\nhttps://example.org/\nhttps://example.org/\n", "garbage"}) {
            byte[] bytes = contents.getBytes(StandardCharsets.US_ASCII);
            Files.write(target.toPath(), bytes);
            assertFalse(shelf.read().writable);
            assertFalse(shelf.add("example.com"));
            assertFalse(shelf.remove("example.org"));
            assertArrayEquals(bytes, Files.readAllBytes(target.toPath()));
        }
    }

    @Test public void oversizedFileAndSymlinksFailClosed() throws Exception {
        File dir=tmp.newFolder("bounds");
        File target=new File(dir,"kadr-saved-origins");
        SavedSiteOrigins shelf=new SavedSiteOrigins(dir);
        byte[] oversized=new byte[8193];
        Arrays.fill(oversized,(byte)'x');
        Files.write(target.toPath(),oversized);
        assertFalse(shelf.read().writable);
        assertFalse(shelf.add("example.org"));
        assertArrayEquals(oversized,Files.readAllBytes(target.toPath()));
        Files.delete(target.toPath());

        File protectedFile=tmp.newFile("outside");
        Files.write(protectedFile.toPath(),"another record".getBytes(StandardCharsets.US_ASCII));
        try { Files.createSymbolicLink(target.toPath(),protectedFile.toPath()); }
        catch (UnsupportedOperationException | java.io.IOException | SecurityException unavailable) { return; }
        assertFalse(shelf.add("example.org"));
        assertTrue(Files.isSymbolicLink(target.toPath()));
        Files.delete(target.toPath());
        Files.createSymbolicLink(new File(dir,"kadr-saved-origins.next").toPath(),protectedFile.toPath());
        assertFalse(shelf.add("example.org"));
        assertFalse(target.exists());
        assertEquals("another record",new String(Files.readAllBytes(protectedFile.toPath()),StandardCharsets.US_ASCII));
    }

    @Test public void boundedAt24AndMalformedInputNeverWrites() throws Exception {
        SavedSiteOrigins shelf = new SavedSiteOrigins(tmp.newFolder("bounded"));
        assertFalse(shelf.add("https://example.org/?token=x"));
        for (int i=0;i<24;i++) assertTrue(shelf.add("site"+i+".example.org"));
        assertFalse(shelf.add("overflow.example.org"));
        assertTrue(shelf.add("site0.example.org"));
        assertEquals(24, shelf.read().origins.size());
        assertTrue(shelf.remove("site3.example.org"));
        assertTrue(shelf.add("overflow.example.org"));
        assertEquals(24, shelf.read().origins.size());
    }
}
