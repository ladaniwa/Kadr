package app.ladaniwa.kadr

import org.junit.Assert.*
import org.junit.Test
import java.io.File
import java.io.IOException
import java.nio.file.Files

class LibraryImportPolicyTest {
    @Test fun onlyConcreteVideoMimeAndSingleDocumentAreAccepted() {
        for(mime in listOf("VIDEO/MP4", "video/x-matroska", "video/3gpp2")) assertTrue(LibraryImportPolicy.videoMime(mime))
        for(mime in listOf(null, "video/*", "video/mp4; cod=x","video//mp4", "video/mp4\n", "audio/mp4"))
            assertFalse(LibraryImportPolicy.videoMime(mime))
    }

    @Test fun thumbnailBudgetAccountsForDecodedPixelsAndOlderApis() {
        assertFalse(LibraryImportPolicy.mayDecodeFrame(26, 1280, 720))
        assertTrue(LibraryImportPolicy.mayDecodeFrame(27, 1080, 1920))
        assertFalse(LibraryImportPolicy.mayDecodeFrame(35, 7680, 4320))
        assertFalse(LibraryImportPolicy.mayDecodeFrame(35, Int.MAX_VALUE, Int.MAX_VALUE))
        assertFalse(LibraryImportPolicy.mayDecodeFrame(35, 0, 1080))
    }

    @Test fun rollbackOnlyReleasesANewUnreferencedReadGrant() {
        for (alreadyHeld in listOf(false,true)) for (owned in listOf(false,true)) {
            var held = alreadyHeld; var releases = 0
            assertThrows(IOException::class.java) {
                withDocumentGrant(true, {held}, {held=true}, {releases++; held=false}, {owned}) {
                    throw IOException("commit failed")
                }
            }
            assertEquals(if(!alreadyHeld && !owned) 1 else 0,releases)
            assertEquals(alreadyHeld || owned,held)
        }
    }

    @Test fun rollbackKeepsGrantIfIndexCannotConfirmOrphan() {
        var held = false
        assertThrows(IOException::class.java) {
            withDocumentGrant(true, {held}, {held=true}, {held=false}, {throw IOException("index unavailable")}) {
                throw IOException("index unavailable")
            }
        }
        assertTrue(held)
    }

    @Test fun noDurableGrantMeansNoCommitAndNoSilentTemporaryImport() {
        for (offered in listOf(false, true)) {
            var taken = 0; var committed = false
            val e = assertThrows(DocumentImportException::class.java) {
                withDocumentGrant(offered, {false}, {taken++}, {fail("nothing was held")}, {false}) { committed=true }
            }
            assertEquals(ImportIssue.NOT_DURABLE,e.issue)
            assertEquals(if(offered) 1 else 0,taken)
            assertFalse(committed)
        }
    }

    @Test fun successfulAndDuplicateImportsDoNotReleaseAnyGrant() {
        var held = false; var taken = 0
        repeat(2) { count ->
            assertEquals("row", withDocumentGrant(count==0, {held}, {taken++;held=true}, {fail("release")}, {false}) { "row" })
        }
        assertEquals(1,taken)
        assertTrue(held)
    }

    @Test fun privateDerivativeCacheRejectsTraversalAndOversizedWritesAndSupportsEviction() {
        val dir=Files.createTempDirectory("kadr-import").toFile()
        try {
            val cache=LibraryCoverCache(dir)
            val id="1f4bb9bc-0d30-4ecb-b324-29621affb61b"
            val jpeg=byteArrayOf(0xff.toByte(),0xd8.toByte(),0xff.toByte(),0xd9.toByte())
            cache.put("../escape",jpeg)
            assertNull(cache.get("../escape"))
            assertFalse(File(dir.parentFile,"escape.jpg").exists())
            cache.put(id,jpeg); assertArrayEquals(jpeg,cache.get(id)?.readBytes())
            cache.put(id,ByteArray(65537)); assertArrayEquals(jpeg,cache.get(id)?.readBytes())
            cache.remove(id); assertNull(cache.get(id))
        } finally { dir.deleteRecursively() }
    }
}
