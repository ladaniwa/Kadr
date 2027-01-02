package app.ladaniwa.kadr

import android.content.Context

/** One private boolean, not a site preference, a site history or permission to use a network. */
internal object BrowserAdPreference {
    private const val STORE = "kadr_browser_options"
    private const val KEY = "block_intrusive_ads"

    fun enabled(context: Context): Boolean = try {
        context.getSharedPreferences(STORE, Context.MODE_PRIVATE).getBoolean(KEY, false)
    } catch (_: RuntimeException) {
        false // Missing/unreadable/wrong-typed data is never an opt-in.
    }

    /** Disk operation: commit on the settings I/O coroutine, never on the UI thread. */
    fun setEnabled(context: Context, value: Boolean): Boolean = try {
        context.getSharedPreferences(STORE, Context.MODE_PRIVATE).edit().putBoolean(KEY, value).commit()
    } catch (_: RuntimeException) {
        false
    }
}
