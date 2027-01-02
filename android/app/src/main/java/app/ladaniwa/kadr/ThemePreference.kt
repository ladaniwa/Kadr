package app.ladaniwa.kadr

/** App-local appearance override; independent of language, account, media and network grants. */
internal enum class ThemePreference(val wire:String) {
    SYSTEM("system"), LIGHT("light"), DARK("dark");

    fun isDark(systemDark:Boolean):Boolean = this==DARK || (this==SYSTEM && systemDark)

    companion object {
        fun fromWire(value:String?):ThemePreference = entries.firstOrNull { it.wire==value } ?: SYSTEM
    }
}
