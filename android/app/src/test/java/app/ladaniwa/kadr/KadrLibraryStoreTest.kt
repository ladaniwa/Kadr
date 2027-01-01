package app.ladaniwa.kadr

import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File
import java.io.IOException
import java.nio.ByteBuffer
import java.util.UUID
import java.util.concurrent.Callable
import java.util.concurrent.Executors
import java.util.zip.CRC32

class KadrLibraryStoreTest {
    @get:Rule val folder = TemporaryFolder()
    private fun store() = KadrLibraryStore(folder.root)
    private val target get() = File(folder.root, "kadr-library")
    private val stage get() = File(folder.root, "kadr-library.next")
    private val doc = "content://testdoc/document/films%2Fa"
    private fun add(uri: String = doc) = store().importDocument(uri, "фильм.mp4", "Кино", 100_000, 1234)

    @Test fun absentStoreDoesNotCreateOrMigrateAnythingAndRecordSurvivesColdOpen() {
        File(folder.root, "kadr-preferences").writeText("unrelated")
        assertTrue(store().list().isEmpty())
        assertFalse(target.exists())
        val item = add()
        assertEquals(item.id, UUID.fromString(item.id).toString())
        assertEquals("фильм.mp4", item.fileName)
        assertEquals("Кино", item.title)
        assertEquals(1234L, item.sizeBytes)
        assertEquals(0, item.positionMs)
        assertEquals(0, item.lastPlayedMs)
        assertEquals(listOf(item), store().list())
        assertEquals(doc, store().documentUri(item.id))
        assertFalse(item.toString().contains(doc))
        assertEquals("unrelated", File(folder.root, "kadr-preferences").readText())
    }

    @Test fun nativeSnapshotBatchesExactCommittedRecordsWithoutLeakingLocationInToString() {
        val a = add()
        val b = add(doc + "2")
        assertTrue(store().rename(b.id, "Избранное"))
        val snapshot = store().nativeSnapshot()
        assertTrue(store().remove(a.id))
        assertEquals(listOf(a.id, b.id), snapshot.map { it.item.id })
        assertEquals(listOf("Кино", "Избранное"), snapshot.map { it.item.title })
        assertEquals(listOf(doc, doc + "2"), snapshot.map { it.documentUri })
        assertFalse(snapshot.toString().contains(doc))
        assertFalse(snapshot.toString().contains("Избранное"))
        assertEquals(listOf(b.id), store().nativeSnapshot().map { it.item.id })
    }

    @Test fun repeatedSelectionKeepsIdentityUserEditsAndDoesNotCollapseDistinctProviderIds() {
        val first = add()
        assertTrue(store().rename(first.id, "  Мой фильм  "))
        assertTrue(store().setFavorite(first.id, true))
        assertTrue(store().checkpoint(first.id, 42_000, 100_000, 1_000, force = true))
        val duplicate = store().importDocument(doc.replaceFirst("content", "CONTENT"), "other.mp4", "new", 500)
        assertEquals(first.id, duplicate.id)
        assertEquals("Мой фильм", duplicate.title)
        assertEquals("фильм.mp4", duplicate.fileName)
        assertTrue(duplicate.favorite)
        assertEquals(42_000, duplicate.positionMs)
        assertEquals(first.id, store().idForUri(doc))
        for (distinct in listOf(doc.replace("%2F", "/"), doc + "?v=2", doc.replace("films", "Films"))) {
            assertNotEquals(first.id, add(distinct).id)
        }
        assertEquals(4, store().list().size)
    }

    @Test fun androidNumericCrossProfilePrefixIsPartOfExactDocumentIdentity() {
        val managed = "content://10@testdoc/document/films%2Fa"
        val item = add(managed)
        assertEquals(managed, store().documentUri(item.id))
        assertNotEquals(item.id, add().id)
        for (bad in listOf("content://10@/x", "content://2@3@provider/x", "content://owner@provider/x")) {
            assertThrows(IllegalArgumentException::class.java) { add(bad) }
        }
    }

    @Test fun validationKeepsDocumentReferencesAndUnsafeProviderTextOutOfLabels() {
        val fallback = store().importDocument(doc, "  Новый фильм.mp4  ", "content://provider/secret")
        assertEquals("Новый фильм.mp4", fallback.title)
        assertEquals("Новый фильм.mp4", fallback.fileName)
        val unknown = store().importDocument(doc + "2", "../private/secret.mp4", "hidden\u202eext")
        assertEquals("", unknown.title)
        assertEquals("", unknown.fileName)
        assertEquals(null, unknown.sizeBytes)
        assertEquals(0, unknown.durationMs)
        val before = target.readBytes()
        for (invalid in listOf("file:///private/movie.mp4", "https://host/v", "content:///document/1",
            "content://provider", "content://user:secret@provider/x", "content://p/" + "x".repeat(5000))) {
            assertThrows(IllegalArgumentException::class.java) { add(invalid) }
        }
        for (invalid in listOf("", " ", "a/b", "x\u0000y", "x\u202Ey", "x".repeat(201))) {
            assertThrows(IllegalArgumentException::class.java) { store().rename(fallback.id, invalid) }
        }
        assertThrows(IllegalArgumentException::class.java) { store().importDocument(doc+"3", "n", sizeBytes=-1) }
        assertArrayEquals(before, target.readBytes())
    }

    @Test fun checkpointIsThrottledAndClampedAndLateWorkCannotOverwriteNewerProgressOrResurrect() {
        val id = add().id
        assertTrue(store().checkpoint(id, 1_234, 100_000, 100_000))
        val prior = target.readBytes()
        assertFalse(store().checkpoint(id, 1_235, 100_000, 100_001))
        assertArrayEquals(prior, target.readBytes())
        assertTrue(store().checkpoint(id, 15_000, 0, 120_000))
        assertEquals(100_000, store().get(id)!!.durationMs) // an unknown later sample doesn't erase known duration
        assertTrue(store().checkpoint(id, 9_000, 100_000, 120_001, force = true)) // deliberate backward seek
        assertFalse(store().checkpoint(id, 80_000, 100_000, 119_999, force = true))
        assertEquals(9_000, store().get(id)!!.positionMs)
        assertTrue(store().checkpoint(id, 200_000, 100_000, 120_002, force = true))
        assertEquals(100_000, store().get(id)!!.positionMs)
        assertTrue(store().remove(id))
        assertFalse(store().checkpoint(id, 8_000, 100_000, 150_000, force = true))
        assertFalse(store().rename(id, "late"))
        assertFalse(store().remove(id))
        assertNull(store().documentUri(id))
        assertNull(store().idForUri(doc))
        assertTrue(store().list().isEmpty())
    }

    @Test fun metadataRemovalNeverTouchesOriginalOrUnrelatedFiles() {
        val sentinel = File(folder.root, "protected.mp4").apply { writeText("not store-owned") }
        val id = store().importDocument(doc, sentinel.name).id
        assertTrue(store().remove(id))
        assertEquals("not store-owned", sentinel.readText())
        assertTrue(store().list().isEmpty())
    }

    @Test fun damagedOversizeTrailingAndFutureStateNeverBecomesAnEmptyWritableLibrary() {
        val id = add().id
        val good = target.readBytes()
        val changed = good.clone().apply { this[size / 2] = (this[size / 2].toInt() xor 1).toByte() }
        for (bad in listOf(byteArrayOf(), good.copyOf(3), good.copyOf(good.size - 1), changed,
            good + 1, ByteArray(1_048_577), reframe(good, version = 2), reframe(good, count = Int.MAX_VALUE))) {
            target.writeBytes(bad)
            assertThrows(IOException::class.java) { store().list() }
            assertThrows(IOException::class.java) { store().rename(id, "new") }
            assertThrows(IOException::class.java) { add() }
            assertArrayEquals(bad, target.readBytes())
        }
    }

    @Test fun validChecksumAloneDoesNotAdmitDuplicateRowsOrMalformedVariableFields() {
        val id = add().id
        val original = target.readBytes()
        val row = original.copyOfRange(12, original.size - 4)
        val duplicate = original.copyOfRange(0, 12) + row + row + ByteArray(4)
        val badLength = original.clone().also { ByteBuffer.wrap(it).putInt(12, Int.MAX_VALUE) }
        val badUtf8 = original.clone().also { it[16] = 0xff.toByte() }
        for (bad in listOf(reframe(duplicate, count = 2), reframe(badLength), reframe(badUtf8))) {
            target.writeBytes(bad)
            assertThrows(IOException::class.java) { store().remove(id) }
            assertArrayEquals(bad, target.readBytes())
        }
    }

    private fun reframe(input: ByteArray, version: Int? = null, count: Int? = null): ByteArray {
        val bytes = input.clone()
        val fields = ByteBuffer.wrap(bytes)
        version?.let { fields.putInt(4, it) }
        count?.let { fields.putInt(8, it) }
        fields.putInt(bytes.size - 4, CRC32().apply { update(bytes, 0, bytes.size - 4) }.value.toInt())
        return bytes
    }

    @Test fun interruptedAndFailedWritePreservePriorLiveBytesAndCanRetry() {
        val id = add().id
        val before = target.readBytes()
        stage.writeText("interrupted before atomic move")
        assertEquals("Кино", store().get(id)!!.title)
        assertTrue(stage.delete())
        assertTrue(stage.mkdir())
        assertThrows(IOException::class.java) { store().rename(id, "replacement") }
        assertArrayEquals(before, target.readBytes())
        assertTrue(stage.delete())
        assertTrue(store().rename(id, "replacement"))
        assertEquals("replacement", store().get(id)!!.title)
    }

    @Test fun fullStoreStillAcceptsDuplicatesWithoutEvictingAnyItem() {
        repeat(KadrLibraryStore.MAX_ITEMS) { add(doc + it) }
        val prior = target.readBytes()
        assertThrows(IOException::class.java) { add(doc + "overflow") }
        assertEquals(store().idForUri(doc + "0"), add(doc + "0").id)
        assertArrayEquals(prior, target.readBytes())
    }

    @Test(timeout = 15000) fun concurrentFreshInstancesDeduplicateAndNeverLoseOtherRows() {
        val pool = Executors.newFixedThreadPool(5)
        try {
            val results = pool.invokeAll((0..39).map { i -> Callable { add(doc + (i % 10)).id } }).map { it.get() }
            assertEquals(10, results.toSet().size)
            assertEquals(10, store().list().size)
            assertFalse(stage.exists())
        } finally { pool.shutdownNow() }
    }
}
