package com.wisecatchess.app

import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.Typography
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathOperation
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.width
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.LineHeightStyle
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import com.wisecatchess.core.Player

/** The grown-up build (Edition.adult): a light classic look — warm paper, honey and moss, thin lines, no ink shadows.
 *  The children's build: the site's colours (styles.css :root). One build is one look, so these are plain values. */
private val GROWN = Edition.adult
val Ink = if (GROWN) Color(0xFF2E2A25) else Color(0xFF23264A)
val Muted = if (GROWN) Color(0xFF6F675C) else Color(0xFF555A8A)
val Sun = if (GROWN) Color(0xFFE8C27A) else Color(0xFFFFC83D)
val SunSoft = if (GROWN) Color(0xFFF4E5C3) else Color(0xFFFFE59A)
val Meadow = if (GROWN) Color(0xFF6B8F4E) else Color(0xFF5CC181)
val Berry = if (GROWN) Color(0xFFB5523B) else Color(0xFFFF5C7A)
val Grey = if (GROWN) Color(0xFFD9D1C3) else Color(0xFFC9CCDF)
val Paper = if (GROWN) Color(0xFFFFFDF8) else Color.White
val Paper2 = if (GROWN) Color(0xFFF3EDE2) else Color(0xFFEEF7FD)
val Sky = if (GROWN) Color(0xFFF4EFE6) else Color(0xFFA9E4F7)
/** The outlines: the children's — thick ink; the grown-ups' — a thin warm line. */
val Hairline = if (GROWN) Color(0xFFD4CABA) else Color(0xFF23264A)
val OutlineWidth: Dp = if (GROWN) 1.5.dp else 3.dp
val Wood = Color(0xFFC98A55)
val WoodDark = Color(0xFFA86B3C)
val WoodBack = Color(0xFF8A5934)
val Cream = Color(0xFFFFF3DD)
val AdultDark = Color(0xFF312E2B)

/**
 * The site's fonts (index.html loads them from Google Fonts; here they are res/font — SIL Open Font License,
 * assets/licenses): M PLUS Rounded 1c — every text, real weights 400 … 900 (the site's since v110; the files cut to the
 * app's alphabets — Latin with the Uzbek ʻ, Cyrillic with the Kazakh letters — by tools/subset-font.py; another script
 * falls back to the phone's fonts), Rubik Bubbles — the big bubbly words.
 */
val SiteFont = FontFamily(
    Font(R.font.mplus_rounded_400, FontWeight.Normal), Font(R.font.mplus_rounded_500, FontWeight.Medium),
    Font(R.font.mplus_rounded_700, FontWeight.Bold), Font(R.font.mplus_rounded_800, FontWeight.ExtraBold),
    Font(R.font.mplus_rounded_900, FontWeight.Black),
)
val Bubbles = FontFamily(Font(R.font.rubik_bubbles, FontWeight.Normal))

/** Every text: the site's font (the grown-up build — the phone's own font), the line height as on the site. */
private val BaseText = TextStyle(
    fontFamily = if (GROWN) FontFamily.Default else SiteFont,
    lineHeight = 1.4.em,   // the site's body line-height
    lineHeightStyle = LineHeightStyle(alignment = LineHeightStyle.Alignment.Center, trim = LineHeightStyle.Trim.None),
)

/** Material's own texts (dialogs, text fields) in the site's font too. */
private val AppTypography: Typography = Typography().run {
    Typography(
        displayLarge = displayLarge.copy(fontFamily = SiteFont), displayMedium = displayMedium.copy(fontFamily = SiteFont),
        displaySmall = displaySmall.copy(fontFamily = SiteFont), headlineLarge = headlineLarge.copy(fontFamily = SiteFont),
        headlineMedium = headlineMedium.copy(fontFamily = SiteFont), headlineSmall = headlineSmall.copy(fontFamily = SiteFont),
        titleLarge = titleLarge.copy(fontFamily = SiteFont, fontWeight = FontWeight.Bold), titleMedium = titleMedium.copy(fontFamily = SiteFont),
        titleSmall = titleSmall.copy(fontFamily = SiteFont), bodyLarge = bodyLarge.copy(fontFamily = SiteFont),
        bodyMedium = bodyMedium.copy(fontFamily = SiteFont), bodySmall = bodySmall.copy(fontFamily = SiteFont),
        labelLarge = labelLarge.copy(fontFamily = SiteFont, fontWeight = FontWeight.Bold), labelMedium = labelMedium.copy(fontFamily = SiteFont),
        labelSmall = labelSmall.copy(fontFamily = SiteFont),
    )
}

/** The look of the whole app: the site's colours for Material's parts (dialogs, buttons in them), its fonts for every text. */
@Composable
fun WiseCatTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = lightColorScheme(
            primary = Ink, onPrimary = Paper, secondary = Sun, onSecondary = Ink,
            background = Sky, onBackground = Ink, surface = Paper, onSurface = Ink,
            surfaceVariant = Paper2, onSurfaceVariant = Muted, surfaceContainerHigh = Paper, outline = Ink, error = Berry,
        ),
        typography = if (GROWN) Typography() else AppTypography,
    ) {
        CompositionLocalProvider(LocalTextStyle provides BaseText, content = content)
    }
}

/** The site's chunky look: an ink outline and a solid ink shadow under it (.btn, .card). The grown-up build: the same
 *  shape quieter — smaller corners, a thin warm line, a soft shadow. */
fun Modifier.chunky(bg: Color, radius: Dp = 18.dp, shadow: Dp = 5.dp, border: Dp = 3.dp): Modifier {
    if (GROWN) {
        val soft = RoundedCornerShape(radius * 0.6f)
        return this.shadow(1.dp, soft, clip = false).clip(soft).background(bg).border(1.dp, Hairline, soft)
    }
    val shape = RoundedCornerShape(radius)
    return this
        .padding(bottom = shadow)
        .drawBehind {
            val r = radius.toPx()
            drawRoundRect(Ink, topLeft = Offset(0f, shadow.toPx()), size = size, cornerRadius = CornerRadius(r, r))
        }
        .clip(shape)
        .background(bg)
        .border(border, Ink, shape)
}

/** A button as on the site (.btn): sun by default; small — .btn.small. */
@Composable
fun ChunkyButton(
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    bg: Color = Sun,
    small: Boolean = false,
    enabled: Boolean = true,
    content: @Composable RowScope.() -> Unit,
) {
    Row(
        modifier
            .chunky(if (enabled) bg else bg.copy(alpha = 0.45f), radius = if (small) 14.dp else 18.dp, shadow = if (small) 3.dp else 5.dp)
            .clickable(enabled = enabled, onClick = onClick)
            .heightIn(min = if (small) 44.dp else 56.dp)
            .padding(horizontal = if (small) 14.dp else 20.dp, vertical = 8.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally),
        verticalAlignment = Alignment.CenterVertically,
        content = content,
    )
}

/** The way back from a screen: a small paper button, as the site's top bar buttons. */
@Composable
fun BackButton(label: String, onClick: () -> Unit) {
    ChunkyButton(onClick = onClick, bg = Paper, small = true) {
        Text(label, color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 16.sp)
    }
}

/** A square icon button as on the site (.icon-btn): 50 dp, an ink outline, a small ink shadow. */
@Composable
fun IconBtn(icon: String, onClick: () -> Unit, modifier: Modifier = Modifier, bg: Color = Paper, description: String? = null) {
    Box(
        modifier
            .chunky(bg, radius = 16.dp, shadow = 3.dp)
            .size(50.dp)
            .clickable(onClick = onClick)
            .semantics { if (description != null) contentDescription = description },
        contentAlignment = Alignment.Center,
    ) { Text(icon, fontSize = 22.sp, color = Ink) }
}

/** The player's avatar in a round sun-soft frame (the site's .av). */
@Composable
fun AvatarCircle(emoji: String, size: Dp = 42.dp) {
    Box(
        Modifier.size(size).clip(CircleShape).background(SunSoft).border(if (GROWN) 1.dp else 2.5.dp, if (GROWN) Hairline else Ink, CircleShape),
        contentAlignment = Alignment.Center,
    ) { Text(emoji, fontSize = (size.value * 0.56f).sp) }
}

/** The chosen player at the top of a screen (the site's .chip): avatar and name in a pill; a tap — the players. */
@Composable
fun PlayerChip(player: Player, onClick: () -> Unit, modifier: Modifier = Modifier) {
    Row(
        modifier
            .chunky(Paper, radius = 26.dp, shadow = 3.dp)
            .clickable(onClick = onClick)
            .padding(start = 4.dp, end = 16.dp, top = 4.dp, bottom = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        AvatarCircle(player.avatar)
        Text(player.name, color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 17.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

/** The site's top bar on a page (app/app.js topbar): the player (a tap — the players), 🏠 — the home screen, the sound.
 *  On every page but the home screen, a lesson, an opening gone through and a game (those have ✕). */
@Composable
fun PageBar(player: Player, onPlayers: () -> Unit, onHome: () -> Unit) {
    val w = LocalWords.current
    Row(Modifier.fillMaxWidth().padding(top = 8.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        Box(Modifier.weight(1f)) { PlayerChip(player, onClick = onPlayers) }
        IconBtn("🏠", onClick = onHome, description = w.t("home"))
        IconBtn(if (Fx.muted) "🔇" else "🔊", onClick = Fx::toggleMuted, description = w.t("sound"))
    }
}

/** A progress bar as on the site (.bar, .boot-bar): paper, an ink outline, filled with the sun. */
@Composable
fun ChunkyBar(progress: Float, modifier: Modifier = Modifier, color: Color = Sun, height: Dp = 14.dp) {
    val shape = RoundedCornerShape(50)
    Box(modifier.height(height).clip(shape).background(if (GROWN) Paper2 else Paper).border(if (GROWN) 1.dp else 2.5.dp, if (GROWN) Hairline else Ink, shape)) {
        Box(Modifier.fillMaxHeight().fillMaxWidth(progress.coerceIn(0f, 1f)).background(color))
    }
}

/**
 * A title as on the site (.title, .cta-txt b, .cover span): Rubik Bubbles, a fill, an ink outline around the letters
 * and a solid ink shadow under them (-webkit-text-stroke + text-shadow): the same text drawn four times.
 * The grown-up build: plain serif letters — ink, or white where the fill is white (on a coloured button or cover).
 */
@Composable
fun BubbleText(
    text: String,
    fontSize: TextUnit,
    modifier: Modifier = Modifier,
    fill: Color = Sun,
    outline: Dp = 3.dp,
    shadow: Dp = 4.dp,
    textAlign: TextAlign = TextAlign.Start,
    lineHeight: TextUnit = 1.1.em,
) {
    if (GROWN) {
        Text(
            text, modifier = modifier, color = if (fill == Paper || fill == Color.White) fill else Ink,
            fontFamily = FontFamily.Serif, fontWeight = FontWeight.SemiBold, fontSize = fontSize * 0.85f,
            lineHeight = lineHeight, textAlign = textAlign,
        )
        return
    }
    val stroke = with(LocalDensity.current) { Stroke(width = outline.toPx(), join = StrokeJoin.Round) }
    val base = LocalTextStyle.current.merge(
        TextStyle(fontFamily = Bubbles, fontWeight = FontWeight.Normal, fontSize = fontSize, lineHeight = lineHeight, textAlign = textAlign),
    )
    Box(modifier.padding(bottom = shadow), contentAlignment = if (textAlign == TextAlign.Center) Alignment.TopCenter else Alignment.TopStart) {
        val down = Modifier.offset(y = shadow)
        Text(text, style = base.merge(TextStyle(color = Ink)), modifier = down)
        Text(text, style = base.merge(TextStyle(color = Ink, drawStyle = stroke)), modifier = down)
        Text(text, style = base.merge(TextStyle(color = Ink, drawStyle = stroke)))
        Text(text, style = base.merge(TextStyle(color = fill)))
    }
}

/**
 * The site's speech bubble (.bubble): paper, a 3 dp ink outline, a 4 dp ink shadow and a tail on the left near the
 * bottom, towards the Cat. Leave room for the tail on the left (about 12 dp) and pad the text inside.
 */
fun Modifier.speechBubble(): Modifier = this
    .padding(bottom = 4.dp)
    .drawBehind {
        val r = 20.dp.toPx()
        val tailW = 12.dp.toPx()
        val tailH = 20.dp.toPx()
        val fromBottom = 14.dp.toPx()
        val bottom = size.height - fromBottom
        val body = Path().apply { addRoundRect(RoundRect(0f, 0f, size.width, size.height, CornerRadius(r, r))) }
        val tail = Path().apply {
            moveTo(2f, bottom - tailH)
            lineTo(-tailW, bottom - tailH * 0.3f)
            lineTo(2f, bottom)
            close()
        }
        val shape = Path().apply { op(body, tail, PathOperation.Union) }
        translate(top = 4.dp.toPx()) { drawPath(shape, Ink) }
        drawPath(shape, Paper)
        drawPath(shape, Ink, style = Stroke(width = 3.dp.toPx(), join = StrokeJoin.Round))
    }

/** A card as on the site (.card). */
@Composable
fun SiteCard(modifier: Modifier = Modifier, bg: Color = Paper, content: @Composable ColumnScope.() -> Unit) {
    Column(modifier.chunky(bg, radius = 24.dp).padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp), content = content)
}

/** White or dark ink for text on a colour, whichever reads better (the site's App.spineInk, WCAG contrast). */
fun inkOn(c: Color): Color {
    fun lin(x: Float) = if (x <= 0.03928f) x / 12.92f else Math.pow((x + 0.055) / 1.055, 2.4).toFloat()
    val l = 0.2126f * lin(c.red) + 0.7152f * lin(c.green) + 0.0722f * lin(c.blue)
    return if (1.05f / (l + 0.05f) >= (l + 0.05f) / 0.0687f) Color.White else Ink
}


/** "#RRGGBB" → a colour (null — not one). */
fun hexColor(s: String): Color? {
    val h = s.removePrefix("#")
    if (h.length != 6) return null
    return h.toLongOrNull(16)?.let { Color(0xFF000000 or it) }
}


/** A number with its sign, as the site's Texts.signed: +12, −8, ±0. */
fun signed(n: Int): String = if (n > 0) "+$n" else if (n < 0) "−${-n}" else "±0"

/** The colour of a change (the site's .up / .down): green up, red down, muted none. */
fun deltaColor(d: Int): Color = if (d > 0) Color(0xFF23874A) else if (d < 0) Color(0xFFC8324F) else Muted

/** The site's question in a card (UI.confirm): the question, "stay" on the left, the action on the right. A tap beside
 *  it or Back — stay. */
@Composable
fun ConfirmDialog(text: String, yes: String, no: String, onYes: () -> Unit, onNo: () -> Unit) {
    AlertDialog(
        onDismissRequest = onNo,
        containerColor = Paper,
        shape = RoundedCornerShape(if (GROWN) 14.dp else 24.dp),
        text = { Text(text, color = Ink, fontSize = 19.sp, fontWeight = FontWeight.ExtraBold) },
        confirmButton = {
            Row {
                ChunkyButton(onClick = onNo, bg = Paper, small = true) { Text(no, color = Ink, fontWeight = FontWeight.ExtraBold) }
                Spacer(Modifier.width(10.dp))
                ChunkyButton(onClick = onYes, small = true) { Text(yes, color = Ink, fontWeight = FontWeight.ExtraBold) }
            }
        },
    )
}


/** The side margin of a page (the site's .page / .home { max-width: 560px; margin: 0 auto }): on a phone 16 dp, on a
 *  tablet as much as keeps the page `max` wide in the middle. */
fun pageSide(width: Dp, max: Dp = 560.dp): Dp = maxOf(16.dp, (width - max) / 2)

/** The screen's shape (this window, from the configuration): lying — wider than tall and at least 600 dp wide (a phone
 *  on its side, a tablet lying): the screens put two panes side by side instead of one long column; low — lying and
 *  less than 520 dp high (a phone on its side): titles and the Cat get smaller, and every pane scrolls by itself. */
data class ScreenShape(val width: Dp, val height: Dp) {
    val lying: Boolean get() = width > height && width >= 600.dp
    val low: Boolean get() = lying && height < 520.dp
}

@Composable
fun screenShape(): ScreenShape {
    val c = LocalConfiguration.current
    return ScreenShape(c.screenWidthDp.dp, c.screenHeightDp.dp)
}

/**
 * The play screen's layout — the site's .play / .arena with its board size (--bs):
 * upright — the bar on top, the Cat's words, the board, the rest under it, all as wide as the board
 *   (the board: the width less 32 dp, at most 560 dp and the height less 340 dp, at least 250 dp);
 * lying (ScreenShape.lying) — the board on the left, fixed, as big as the height allows; on the right a column that
 *   scrolls by itself: the Cat and the rest. High enough (a tablet) — the bar stays on top as on the site; low
 *   (a phone on its side) — the bar goes into the right column too (no height for it on top).
 */
@Composable
fun PlayLayout(
    header: @Composable ColumnScope.() -> Unit,
    cat: @Composable ColumnScope.() -> Unit,
    board: @Composable () -> Unit,
    below: @Composable ColumnScope.() -> Unit,
) {
    BoxWithConstraints(Modifier.fillMaxSize()) {
        val w = maxWidth; val h = maxHeight
        val lying = w > h && w >= 600.dp
        val low = lying && h < 560.dp
        when {
            lying -> {
                val pad = if (low) 8.dp else 16.dp
                val gap = if (low) 18.dp else 28.dp
                val top = if (low) 0.dp else 90.dp                  // the bar on top (a tablet)
                // the board: the height less the margins (and the bar), leaving the right column at least 300 dp
                val bs = maxOf(220.dp, minOf(h - pad * 2 - top - (if (low) 0.dp else 10.dp), 680.dp, w - 32.dp - gap - 300.dp))
                val side = (w - 32.dp - gap - bs).coerceIn(300.dp, 440.dp)
                Column(Modifier.fillMaxSize().padding(horizontal = 16.dp, vertical = pad), horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    if (!low) Column(Modifier.widthIn(max = bs + gap + side).fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(6.dp), content = header)
                    Row(Modifier.weight(1f), horizontalArrangement = Arrangement.spacedBy(gap), verticalAlignment = Alignment.Top) {
                        Box(Modifier.size(bs)) { board() }
                        Column(Modifier.width(side).fillMaxHeight().verticalScroll(rememberScrollState()).padding(top = if (low) 0.dp else 6.dp, bottom = 8.dp),
                            verticalArrangement = Arrangement.spacedBy(if (low) 8.dp else 10.dp)) {
                            if (low) header()
                            cat(); below()
                        }
                    }
                }
            }
            else -> Column(
                Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Column(Modifier.widthIn(max = 980.dp).fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(6.dp), content = header)
                val bs = maxOf(250.dp, minOf(w - 32.dp, 560.dp, h - 340.dp))
                Column(Modifier.width(bs), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    cat()
                    Box(Modifier.size(bs)) { board() }
                    below()
                }
            }
        }
    }
}

/** Two panes side by side when lying (ScreenShape.lying), each scrolling by itself, both together at most `wideMax`
 *  wide in the middle (the site's #app: 1100 px); upright — one page (PageColumn, `max` wide): the left, then the right. */
@Composable
fun TwoPanePage(
    max: Dp = 560.dp, wideMax: Dp = 1100.dp, leftWeight: Float = 1f, rightWeight: Float = 1f, spacing: Dp = 14.dp, center: Boolean = false,
    left: @Composable ColumnScope.() -> Unit, right: @Composable ColumnScope.() -> Unit,
) {
    val sc = screenShape()
    if (!sc.lying) { PageColumn(max = max, spacing = spacing, center = center) { left(); right() }; return }
    val align = if (center) Alignment.CenterHorizontally else Alignment.Start
    val pad = if (sc.low) 10.dp else 16.dp
    Row(Modifier.fillMaxSize().padding(horizontal = pageSide(sc.width, wideMax)), horizontalArrangement = Arrangement.spacedBy(24.dp)) {
        Column(Modifier.weight(leftWeight).fillMaxHeight().verticalScroll(rememberScrollState()).padding(vertical = pad),
            verticalArrangement = Arrangement.spacedBy(spacing), horizontalAlignment = align, content = left)
        Column(Modifier.weight(rightWeight).fillMaxHeight().verticalScroll(rememberScrollState()).padding(vertical = pad),
            verticalArrangement = Arrangement.spacedBy(spacing), horizontalAlignment = align, content = right)
    }
}

/** A page that scrolls, as the site's .page: at most `max` wide in the middle of a tablet (pageSide), 16 dp from the
 *  edges of a phone. */
@Composable
fun PageColumn(max: Dp = 560.dp, spacing: Dp = 14.dp, center: Boolean = false, content: @Composable ColumnScope.() -> Unit) {
    BoxWithConstraints(Modifier.fillMaxSize()) {
        Column(
            Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = pageSide(maxWidth, max), vertical = 16.dp),
            verticalArrangement = Arrangement.spacedBy(spacing),
            horizontalAlignment = if (center) Alignment.CenterHorizontally else Alignment.Start,
            content = content,
        )
    }
}
