package app.ladaniwa.kadr

import org.junit.Assert.*
import org.junit.Test

class ThemePreferenceTest {
    @Test fun forcedThemesOverrideSystemWithoutChangingIt() {
        for(systemDark in listOf(false,true)) {
            assertEquals(systemDark,ThemePreference.SYSTEM.isDark(systemDark))
            assertFalse(ThemePreference.LIGHT.isDark(systemDark))
            assertTrue(ThemePreference.DARK.isDark(systemDark))
        }
    }

    @Test fun onlyStableKnownWireValuesCanBeRestored() {
        for(theme in ThemePreference.entries) assertEquals(theme,ThemePreference.fromWire(theme.wire))
        assertEquals(listOf("system","light","dark"),ThemePreference.entries.map { it.wire })
        for(invalid in listOf(null,"","Dark","false","1","night","dark\n","light ","future"))
            assertEquals(ThemePreference.SYSTEM,ThemePreference.fromWire(invalid))
    }
}
