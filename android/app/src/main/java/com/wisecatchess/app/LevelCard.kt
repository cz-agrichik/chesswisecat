package com.wisecatchess.app

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.wisecatchess.core.Levels

/*
 * The player's level by the puzzle rating — core/Levels (the site's game/levels.js), drawn as the site's
 * app/level-card.js: a badge (a colour level — a book spine of the shelf's colour; a piece level — the piece and its
 * Roman numeral: bronze IV for the pawn, silver for the junior ranks, gold for the adult ones; the top level — the gold
 * numeral alone), its words ("Синий уровень, до фиолетового уровня ещё 🏅 40", "Опытный Конь III, до Слона II ещё 🏅 20")
 * and the Lichess rapid of players who solve at this level. The rank it stands for is the site's hint (a tooltip):
 * here a tap on the card shows it under the card's line.
 * LevelPill — a small badge and the level's short name (the openings list: who a study is for).
 * GameRatingCard — the same for the game rating («Мои игры», the site's LevelCard.game): the level it stands for
 * (Levels.ofGame; how far the next one is — in game rating points, no 🏅) and the rating where the rapid is.
 */

private val BadgeInk = Color(0xFF23264A)
private val Metals = mapOf(
    "bronze" to listOf(Color(0xFFFFE2C4), Color(0xFFD08A4E), Color(0xFF8E5428)),
    "silver" to listOf(Color(0xFFFFFFFF), Color(0xFFC9CFDC), Color(0xFF9AA2B5)),
    "gold" to listOf(Color(0xFFFFF3B0), Color(0xFFF5C518), Color(0xFFC98A00)),
)
/** The site's linear-gradient(160deg, a, b 55%, c): from the top left to the bottom right. */
private fun metal(name: String?): Brush {
    val c = Metals[name] ?: Metals.getValue("gold")
    return Brush.linearGradient(0f to c[0], 0.55f to c[1], 1f to c[2])
}

/** "Синий уровень", "Конь III", "Чемпион I". */
fun levelName(w: Words, l: Levels.Level): String =
    if (l.isColour) w.map("lvColor")[l.id] ?: l.id else (w.map("lvName")[l.id] ?: l.id) + (l.num?.let { " $it" } ?: "")

/** "Синий", "Конь III" — a pill's. */
fun levelShort(w: Words, l: Levels.Level): String = if (l.isColour) w.map("lvShort")[l.id] ?: l.id else levelName(w, l)

/** «Beginner» / «Experienced» with a level's name: before it, or where the template puts it ({0} — es, id: «Caballo III
 *  principiante»), as app/level-card.js does. */
private fun withWord(word: String?, name: String): String =
    if (word == null) name else if ("{0}" in word) word.replace("{0}", name) else "$word $name".trim()

private fun levelTo(w: Words, l: Levels.Level): String = (w.map("lvTo")[l.id] ?: l.id) + (l.num?.let { " $it" } ?: "")

/** The card's words for a rating: the title and how far the next level is ("" — not said: a beginner's, the top). */
fun levelWords(w: Words, rating: Int): Pair<String, String> = levelWords(w, Levels.of(rating), "lvToNext")

/** The words for a level (Levels.of / ofGame); toKey — the words for how far the next one is. */
fun levelWords(w: Words, o: Levels.Of, toKey: String): Pair<String, String> {
    val l = o.level
    val to = if (o.next != null && o.toNext != null) w.t(toKey, levelTo(w, o.next!!), o.toNext!!) else ""
    return when (o.phase) {
        "colour", "mid" -> levelName(w, l) to to
        "begin" -> withWord(w.map("lvBegin")[l.id], levelName(w, l)) to ""
        else -> withWord(w.map("lvExp")[l.id], levelName(w, l)) to to
    }
}

/** The badge (mini — the openings list's). */
@Composable
fun LevelBadge(l: Levels.Level, mini: Boolean = false) {
    val size = if (mini) 26.dp else 54.dp
    val line = if (Edition.adult) Hairline else Ink
    val lineW = if (Edition.adult) 1.5.dp else if (mini) 2.dp else 3.dp
    if (l.isColour) {
        // a book spine of the shelf's colour, two light bands as on the shelf
        val shape = RoundedCornerShape(if (mini) 4.dp else 7.dp)
        Box(
            Modifier.padding(horizontal = if (mini) 5.dp else 10.dp).size(if (mini) 16.dp else 34.dp, size).clip(shape)
                .background(Color(l.colour!!))
                .background(Brush.horizontalGradient(0f to Color.White.copy(alpha = 0.28f), 0.4f to Color.Transparent, 1f to Color.Black.copy(alpha = 0.12f)))
                .border(lineW, line, shape),
        ) {
            val band = Modifier.fillMaxWidth().height(if (mini) 2.dp else 4.dp).background(Color.White.copy(alpha = 0.55f))
            Box(band.align(Alignment.TopCenter).offset(y = if (mini) 5.dp else 11.dp))
            Box(band.align(Alignment.BottomCenter).offset(y = if (mini) (-5).dp else (-11).dp))
        }
        return
    }
    if (l.piece == null) {
        // the top level: the gold numeral alone, in a gold circle
        Box(Modifier.size(size).clip(CircleShape).background(metal(l.metal)).border(lineW, line, CircleShape), contentAlignment = Alignment.Center) {
            Text(l.num ?: "", color = BadgeInk, fontFamily = FontFamily.Serif, fontWeight = FontWeight.ExtraBold, fontSize = if (mini) 14.sp else 26.sp)
        }
        return
    }
    val shape = RoundedCornerShape(if (mini) 8.dp else 16.dp)
    Box(Modifier.size(size)) {
        Box(Modifier.fillMaxSize().clip(shape).background(Paper2).border(lineW, line, shape)) {
            Image(
                painterResource(pieceRes(l.piece!!.uppercaseChar())), contentDescription = null,
                modifier = Modifier.fillMaxSize().padding(start = lineW + (if (mini) 1.dp else 3.dp), top = lineW + (if (mini) 1.dp else 3.dp),
                    end = lineW + (if (mini) 4.dp else 7.dp), bottom = lineW + (if (mini) 4.dp else 7.dp)),
            )
        }
        // the numeral sticks out of the bottom right corner, as on the site
        val pill = CircleShape
        Text(
            l.num ?: "", color = BadgeInk, fontFamily = FontFamily.Serif, fontWeight = FontWeight.ExtraBold,
            fontSize = if (mini) 9.sp else 12.sp, letterSpacing = 0.5.sp, textAlign = TextAlign.Center, lineHeight = if (mini) 11.sp else 15.sp,
            modifier = Modifier.align(Alignment.BottomEnd).offset(x = if (mini) 7.dp else 9.dp, y = if (mini) 6.dp else 8.dp)
                .widthIn(min = if (mini) 0.dp else 26.dp).clip(pill).background(metal(l.metal))
                .border(if (mini) 1.5.dp else 2.dp, line, pill).padding(horizontal = if (mini) 3.dp else 5.dp, vertical = if (mini) 0.dp else 1.dp),
        )
    }
}

/** The card for a player's rating (home, history): the badge, the level and how far the next one is, the rapid.
 *  bare — no card of its own (inside the home's progress card, under the counters). */
@Composable
fun LevelCard(rating: Int, modifier: Modifier = Modifier, bare: Boolean = false) {
    val w = LocalWords.current
    val o = remember(rating) { Levels.of(rating) }
    val (title, sub) = remember(rating, w.lang) { levelWords(w, rating) }
    val rapid = remember(rating) { Levels.rapidOf(rating) }
    var hint by remember { mutableStateOf(false) }
    Column(modifier.fillMaxWidth().let { if (bare) it else it.chunky(Paper, radius = 24.dp) }.clickable { hint = !hint }.padding(horizontal = 14.dp, vertical = 12.dp)) {
        BoxWithConstraints(Modifier.fillMaxWidth()) {
            val rapidMax = maxWidth * 0.4f
            Row(verticalAlignment = Alignment.CenterVertically) {
                LevelBadge(o.level)
                Column(Modifier.weight(1f).padding(start = 14.dp, end = 10.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(title, color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 17.sp, lineHeight = 20.sp)
                    if (sub.isNotEmpty()) Text(sub, color = Muted, fontWeight = FontWeight.Bold, fontSize = 13.5.sp, lineHeight = 17.sp)
                }
                // the rapid, behind a dashed line (the site's .lvrapid)
                Column(
                    Modifier.widthIn(max = rapidMax).drawBehind {
                        drawLine(Grey, Offset(0f, 0f), Offset(0f, size.height), strokeWidth = 2.dp.toPx(), pathEffect = PathEffect.dashPathEffect(floatArrayOf(6f, 6f)))
                    }.padding(start = 12.dp),
                    horizontalAlignment = Alignment.End,
                ) {
                    Text(w.t("lvRapid"), color = Muted, fontWeight = FontWeight.Bold, fontSize = 12.sp, maxLines = 1, softWrap = false)
                    Text(rapid?.let { "≈ $it" } ?: w.t("lvRapidLow"), color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 20.sp, maxLines = 1, softWrap = false)
                    Text(w.t("lvRapidNote"), color = Muted, fontSize = 10.5.sp, lineHeight = 12.5.sp, textAlign = TextAlign.End)
                }
            }
        }
        if (hint) Text(
            if (o.level.hasRank) w.t("lvRankHint", w.map("lvRank")[o.level.id] ?: "") else w.t("lvRankNone"),
            color = Muted, fontWeight = FontWeight.Bold, fontSize = 13.sp, modifier = Modifier.padding(top = 10.dp),
        )
    }
}

/** The game rating as the puzzle one's card, inside the new game's card («Мои игры»; the site's LevelCard.game): on a
 *  light panel — the badge and the words of the level the rating stands for, the rating at the right behind a dashed
 *  line; a tap — the rank it stands for (as LevelCard). */
@Composable
fun GameRatingCard(rating: Int, modifier: Modifier = Modifier) {
    val w = LocalWords.current
    val o = remember(rating) { Levels.ofGame(rating) }
    val (title, sub) = remember(rating, w.lang) { levelWords(w, o, "gamesToNext") }
    var hint by remember { mutableStateOf(false) }
    Column(modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp)).background(Paper2).clickable { hint = !hint }.padding(horizontal = 12.dp, vertical = 10.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            LevelBadge(o.level)
            Column(Modifier.weight(1f).padding(start = 14.dp, end = 10.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(title, color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 17.sp, lineHeight = 20.sp)
                if (sub.isNotEmpty()) Text(sub, color = Muted, fontWeight = FontWeight.Bold, fontSize = 13.5.sp, lineHeight = 17.sp)
            }
            Column(
                Modifier.widthIn(max = 124.dp).drawBehind {
                    drawLine(Grey, Offset(0f, 0f), Offset(0f, size.height), strokeWidth = 2.dp.toPx(), pathEffect = PathEffect.dashPathEffect(floatArrayOf(6f, 6f)))
                }.padding(start = 12.dp),
                horizontalAlignment = Alignment.End,
            ) {
                Text(w.t("gamesRating"), color = Muted, fontWeight = FontWeight.Bold, fontSize = 12.sp, lineHeight = 14.sp, textAlign = TextAlign.End)
                Text("$rating", color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 26.sp, lineHeight = 29.sp, maxLines = 1, softWrap = false)
            }
        }
        if (hint) Text(
            if (o.level.hasRank) w.t("lvRankHint", w.map("lvRank")[o.level.id] ?: "") else w.t("lvRankNone"),
            color = Muted, fontWeight = FontWeight.Bold, fontSize = 13.sp, modifier = Modifier.padding(top = 10.dp),
        )
    }
}

/** A small badge and the level's short name: who an opening study is for (the site's LevelCard.pill). */
@Composable
fun LevelPill(l: Levels.Level, modifier: Modifier = Modifier) {
    val w = LocalWords.current
    Row(
        modifier.clip(CircleShape).background(Color.White).border(2.dp, if (Edition.adult) Hairline else BadgeInk, CircleShape)
            .padding(start = 2.dp, top = 2.dp, bottom = 2.dp, end = 10.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(9.dp),
    ) {
        LevelBadge(l, mini = true)
        Text(levelShort(w, l), color = BadgeInk, fontWeight = FontWeight.ExtraBold, fontSize = 12.sp, maxLines = 1, softWrap = false)
    }
}
