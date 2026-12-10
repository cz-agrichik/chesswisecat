package com.wisecatchess.app

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.wisecatchess.core.Lesson

/**
 * The end of a lesson — the site's results screen (app/results.js): "Lesson N passed!", the Cat's word (every puzzle
 * clean / the rating went up / good work), points, puzzles, the clean ones, the rating from the lesson's start to now;
 * "To the shelf" and "Next lesson" (the same books: a book's lesson — that book again, "Solve" — all of them).
 * The fanfare and the confetti on the way in, as on the site.
 */
@Composable
fun ResultsScreen(lesson: Lesson, onShelf: () -> Unit, onNext: () -> Unit) {
    BackHandler(onBack = onShelf)
    val w = LocalWords.current
    val r1 = lesson.r1 ?: lesson.r0
    val d = r1 - lesson.r0
    val line = remember(lesson) { w.t(if (lesson.clean == lesson.n) "resAllClean" else if (d > 0) "resUp" else "resGood") }
    LaunchedEffect(lesson) { Fx.big(); Fx.confetti(150) }
    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        BubbleText(w.t("lessonPassed", lesson.num), 34.sp, Modifier.fillMaxWidth().padding(top = 8.dp), outline = 4.dp, shadow = 5.dp, textAlign = TextAlign.Center)
        CatSays(line, catSize = 96.dp)
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth().height(IntrinsicSize.Min)) {
            Stat("⭐ ${lesson.pts}", w.word("pointsW", lesson.pts), Modifier.weight(1f).fillMaxHeight())
            Stat("${lesson.n}", w.word("puzzlesW", lesson.n), Modifier.weight(1f).fillMaxHeight())
            Stat("${lesson.clean}", w.t("noMistakes"), Modifier.weight(1f).fillMaxHeight())
        }
        SiteCard(Modifier.fillMaxWidth()) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp, Alignment.CenterHorizontally), verticalAlignment = Alignment.CenterVertically) {
                Text("🏅 ${w.t("ratingCap")}", color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 17.sp)
                Text("${lesson.r0} → $r1", color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 18.sp)
                Text(signed(d), color = deltaColor(d), fontWeight = FontWeight.ExtraBold, fontSize = 18.sp)
            }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth().padding(top = 4.dp)) {
            ChunkyButton(onClick = onShelf, bg = Paper, modifier = Modifier.weight(1f)) {
                Text(w.t("toShelf"), color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 16.sp, textAlign = TextAlign.Center)
            }
            ChunkyButton(onClick = onNext, modifier = Modifier.weight(1f)) {
                Text(w.t("nextLesson"), color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 16.sp, textAlign = TextAlign.Center)
            }
        }
    }
}

/** One number of the lesson in its card (the site's .stat): the number big, what it counts under it. */
@Composable
private fun Stat(value: String, label: String, modifier: Modifier) {
    Column(modifier.chunky(Paper, radius = 24.dp).padding(vertical = 12.dp, horizontal = 6.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Text(value, color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 26.sp, maxLines = 1)
        Text(label, color = Muted, fontWeight = FontWeight.Bold, fontSize = 13.sp, textAlign = TextAlign.Center)
    }
}
