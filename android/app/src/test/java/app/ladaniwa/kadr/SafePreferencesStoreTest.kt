package app.ladaniwa.kadr

import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File
import java.util.concurrent.Callable
import java.util.concurrent.Executors

class SafePreferencesStoreTest {
    @get:Rule val folder = TemporaryFolder()
    private val target get() = File(folder.root, "kadr-preferences")
    private val next get() = File(folder.root, "kadr-preferences.next")
    private fun store() = SafePreferencesStore(folder.root)
    private val ru = "KADR-PREFS/1\nlanguage=ru\n"
    private val en = "KADR-PREFS/1\nlanguage=en\n"

    @Test fun unconfiguredFollowsSystemWithoutFreezingLocaleOnFirstRun() {
        val preference = store().read()
        assertEquals(LanguagePreference.SYSTEM, preference)
        assertTrue(preference.isRussian(true))
        assertFalse(preference.isRussian(false))
        assertFalse(target.exists())
    }

    @Test fun importsEitherExplicitLegacyBooleanOnceAndNeverReimportsStaleValue() {
        for (legacy in listOf(true, false)) {
            val dir = folder.newFolder()
            val migrated = SafePreferencesStore(dir).read(legacy)
            assertEquals(if (legacy) LanguagePreference.RU else LanguagePreference.EN, migrated)
            assertEquals(legacy, migrated.isRussian(!legacy))
            assertEquals(migrated, SafePreferencesStore(dir).read(!legacy))
            assertTrue(SafePreferencesStore(dir).save(LanguagePreference.SYSTEM))
            assertEquals(LanguagePreference.SYSTEM, SafePreferencesStore(dir).read(legacy))
        }
    }

    @Test fun coldReadUsesLastCommittedChoiceWithNoPlaybackOrSourcePayload() {
        for ((choice, wire) in listOf(LanguagePreference.RU to ru, LanguagePreference.EN to en)) {
            assertTrue(store().save(choice))
            assertEquals(choice, store().read())
            assertEquals(wire, target.readText())
            assertEquals(listOf(target.name), folder.root.list()!!.toList())
        }
    }

    @Test fun partialExtraOrOversizeCurrentStateIsNeverPartiallyApplied() {
        for (broken in listOf("", ru.dropLast(1), ru + "extra=value\n",
                "KADR-PREFS/1\nlanguage=other\n", en + "x".repeat(65_536))) {
            target.writeText(broken)
            assertEquals(LanguagePreference.SYSTEM, store().read(true))
            assertEquals(broken, target.readText()) // A read does not destroy evidence or adopt stale legacy data.
            assertTrue(store().save(LanguagePreference.RU))
            assertEquals(ru, target.readText())
        }
    }

    @Test fun newerSchemaIsNotDowngradedEvenWhenItsPayloadExceedsTheReadLimit() {
        val future = "KADR-PREFS/2\n" + "z".repeat(65_536)
        target.writeText(future)
        assertEquals(LanguagePreference.SYSTEM, store().read(false))
        assertFalse(store().save(LanguagePreference.RU))
        assertEquals(future, target.readText())
    }

    @Test fun tornStagingFileCannotBecomeACommittedPreference() {
        target.writeText(en)
        next.writeText(ru.dropLast(1))
        assertEquals(LanguagePreference.EN, store().read())
        assertTrue(store().save(LanguagePreference.RU))
        assertEquals(ru, target.readText())
        assertFalse(next.exists())
    }

    @Test fun failedReplacementKeepsPreviousChoiceAndReturnsFailure() {
        target.writeText(ru)
        assertTrue(next.mkdir())
        File(next, "block").createNewFile() // Deterministically fail opening the staging file, even as root.
        assertFalse(store().save(LanguagePreference.EN))
        assertEquals(LanguagePreference.RU, store().read())
        assertEquals(ru, target.readText())
    }

    @Test fun unavailableStorageIsNotTreatedAsAnAbsentLegacyStore() {
        val store = SafePreferencesStore(folder.newFile())
        assertEquals(LanguagePreference.SYSTEM, store.read(true))
        assertFalse(store.save(LanguagePreference.EN))
    }

    @Test fun failedLegacyMigrationKeepsChoiceForThisLaunchAndCanRetry() {
        assertTrue(next.mkdir())
        val blocker = File(next, "block").apply { createNewFile() }
        assertEquals(LanguagePreference.EN, store().read(false))
        assertFalse(target.exists())
        assertTrue(blocker.delete())
        assertTrue(next.delete())
        assertEquals(LanguagePreference.EN, store().read(false))
        assertEquals(en, target.readText())
    }

    @Test(timeout = 15000) fun separateStoreInstancesPublishOnlyCompleteRecords() {
        assertTrue(store().save(LanguagePreference.RU))
        val pool = Executors.newFixedThreadPool(4)
        try {
            val jobs = (0..3).map { worker ->
                Callable {
                    repeat(25) { iteration ->
                        val choice = if ((worker + iteration) % 2 == 0) LanguagePreference.RU else LanguagePreference.EN
                        assertTrue(store().save(choice))
                        assertTrue(target.readText() in listOf(ru, en))
                    }
                }
            }
            pool.invokeAll(jobs).forEach { it.get() }
            assertFalse(next.exists())
        } finally {
            pool.shutdownNow()
        }
    }
}
