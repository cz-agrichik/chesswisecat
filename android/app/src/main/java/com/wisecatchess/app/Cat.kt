package com.wisecatchess.app

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/** The site's Cat (res/drawable/cat.xml — tools/export-art.js); the grown-up build — a pet, not a teacher
 *  (res/drawable/cat_home.xml, drawn for the app: android/art/cat_home.svg). */
@Composable
fun CatImage(size: Dp, modifier: Modifier = Modifier) =
    Image(painterResource(if (Edition.adult) R.drawable.cat_home else R.drawable.cat), contentDescription = null, modifier = modifier.size(size))

/** The Cat and his speech bubble, as on the site (.study: the Cat, the bubble's tail pointing at him, both at the bottom). */
@Composable
fun CatSays(text: String, catSize: Dp = 64.dp, minHeight: Dp = 56.dp) {
    if (Edition.adult) {
        // the grown-up build: the cat sits by a quiet line — he speaks, he doesn't lead
        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth()) {
            CatImage(minOf(catSize, 60.dp))
            Text(
                text, color = Ink, fontSize = 16.sp,
                modifier = Modifier.padding(start = 10.dp).weight(1f).heightIn(min = minOf(minHeight, 48.dp))
                    .clip(RoundedCornerShape(14.dp)).background(Paper2).padding(horizontal = 14.dp, vertical = 10.dp),
            )
        }
        return
    }
    Row(verticalAlignment = Alignment.Bottom, modifier = Modifier.fillMaxWidth()) {
        CatImage(catSize)
        Text(
            text, color = Ink, fontSize = 17.sp, fontWeight = FontWeight.Bold,
            modifier = Modifier.padding(start = 14.dp).weight(1f).speechBubble().heightIn(min = minHeight)
                .padding(horizontal = 14.dp, vertical = 10.dp),
        )
    }
}
