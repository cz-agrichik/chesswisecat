package com.wisecatchess.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.ui.graphics.toArgb
import com.wisecatchess.core.ContentStore
import com.wisecatchess.core.FamilyStore
import java.io.File

/** The one activity: the content store (data/ from the site) and the players on this phone; the screens — App.kt. */
class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // the background (the sky; the grown-up build — warm paper) shows under the status bar: dark icons on it,
        // also when the phone is in the dark theme
        val sky = Sky.toArgb()
        enableEdgeToEdge(statusBarStyle = SystemBarStyle.light(sky, sky), navigationBarStyle = SystemBarStyle.light(sky, sky))
        Sync.init(this)   // the account: linked, pending (Sync.kt)
        val store = ContentStore(UrlHttp, FileStorage(File(filesDir, "data")))
        val players = FamilyStore(FileStorage(File(filesDir, "players")))
        setContent { App(store, players) }
    }
}
