package app.ladaniwa.kadr

import android.content.Context
import android.content.res.Configuration

/** Durable app-local setting. Call the application-private I/O methods off the main thread. */
internal object ThemePreferenceStore {
    private const val STORE="kadr_appearance_options"
    private const val KEY="theme"

    fun read(context:Context):ThemePreference = try {
        ThemePreference.fromWire(context.applicationContext.getSharedPreferences(STORE,Context.MODE_PRIVATE)
            .getString(KEY,null))
    } catch(_:RuntimeException) { ThemePreference.SYSTEM }

    /** The UI must not report durable success until the write is committed. */
    fun save(context:Context,value:ThemePreference):Boolean = try {
        context.applicationContext.getSharedPreferences(STORE,Context.MODE_PRIVATE).edit()
            .putString(KEY,value.wire).commit()
    } catch(_:RuntimeException) { false }
}

internal fun ThemePreference.isDark(context:Context):Boolean = isDark(
    context.applicationContext.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK ==
        Configuration.UI_MODE_NIGHT_YES)

/** For native widgets, not for changing the device, Activity, locale or video lifecycle. */
internal fun ThemePreference.themedContext(context:Context):Context {
    val desired=if(isDark(context)) Configuration.UI_MODE_NIGHT_YES else Configuration.UI_MODE_NIGHT_NO
    val current=context.resources.configuration
    if(current.uiMode and Configuration.UI_MODE_NIGHT_MASK==desired) return context
    val config=Configuration(current).apply { uiMode=(uiMode and Configuration.UI_MODE_NIGHT_MASK.inv()) or desired }
    return context.createConfigurationContext(config)
}
