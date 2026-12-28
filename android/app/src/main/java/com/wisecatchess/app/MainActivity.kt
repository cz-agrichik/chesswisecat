package com.wisecatchess.app

import android.media.AudioManager
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.ui.graphics.toArgb
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner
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
        Fx.init(this)     // sounds (on / off — this phone's setting), vibration, confetti (Fx.kt)
        Tutorial.init(this)   // who has seen «How it works» on this phone (Tutorial.kt)
        Stockfish.init(this)  // the site's Stockfish, started when first asked (Stockfish.kt)
        volumeControlStream = AudioManager.STREAM_MUSIC   // the volume keys — the game's sounds (the media volume)
        // on screen — watch the account (another device became the main one → at once); gone — write what waits
        lifecycle.addObserver(object : DefaultLifecycleObserver {
            override fun onStart(owner: LifecycleOwner) = Sync.foreground(applicationContext)
            override fun onStop(owner: LifecycleOwner) = Sync.background(applicationContext)
        })
        val store = ContentStore(UrlHttp, FileStorage(File(filesDir, "data")))
        val players = FamilyStore(FileStorage(File(filesDir, "players")))
        setContent { App(store, players) }
    }
}
