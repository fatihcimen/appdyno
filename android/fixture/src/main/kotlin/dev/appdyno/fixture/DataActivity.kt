package dev.appdyno.fixture

import android.app.Activity
import android.database.sqlite.SQLiteDatabase
import android.os.Bundle
import androidx.core.content.edit
import java.io.File

/**
 * An app's data to read and write: preferences of each kind, a token-like one among them; a file, and one kept from
 * backups; and a row of a database each time, which stays in its write-ahead log while the screen is open.
 * `appdyno-fixture://open/data?<key>=<value>` sets each as a preference by `apply`, left for the system to write down,
 * as an app does. The screen shows the greeting as the app reads it, which `transfer_files prefs` sets.
 */
class DataActivity : Activity() {
    private var database: SQLiteDatabase? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val prefs = getSharedPreferences("settings", MODE_PRIVATE)
        val link = intent?.data
        prefs.edit {
            if (!prefs.contains("greeting")) {
                putString("greeting", "hello")
                putFloat("ratio", 0.5f)
                putBoolean("onboarded", true)
                putString("auth_token", "fixture-not-a-secret")
                putLong("installed_at", 1_700_000_000_000L)
                putStringSet("tags", setOf("a", "b"))
            }
            putInt("launches", prefs.getInt("launches", 0) + 1)
            link?.queryParameterNames?.forEach { putString(it, link.getQueryParameter(it)) }
        }
        File(filesDir, "notes.json").takeUnless { it.exists() }?.writeText("""{"notes":["milk","bread"]}""")
        File(noBackupFilesDir, "install_id").takeUnless { it.exists() }?.writeText("fixture")
        database =
            openOrCreateDatabase("fixture.db", MODE_PRIVATE, null).apply {
                enableWriteAheadLogging()
                execSQL("CREATE TABLE IF NOT EXISTS notes (id INTEGER PRIMARY KEY, title TEXT, session_token TEXT)")
                execSQL("INSERT INTO notes (title, session_token) VALUES ('opened', 'fixture-not-a-secret')")
            }
        column { label("greeting: ${prefs.getString("greeting", "")}", R.id.result) }
    }

    override fun onDestroy() {
        database?.close()
        super.onDestroy()
    }
}
