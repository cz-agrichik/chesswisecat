// made by tools/export-art.js from the site's src/ui/opening-art.js — do not edit
package com.wisecatchess.app

/** An opening's picture (the catalog's `art`) → its drawable (res/drawable/op_*.xml); null — none, or a name this
 *  build doesn't know yet (the emoji `icon` then). */
fun openingArtRes(art: String?): Int? = when (art) {
    "pan" -> R.drawable.op_pan
    "ship" -> R.drawable.op_ship
    "volcano" -> R.drawable.op_volcano
    "elephant" -> R.drawable.op_elephant
    "center" -> R.drawable.op_center
    "eiffel" -> R.drawable.op_eiffel
    "shield" -> R.drawable.op_shield
    "hedgehog" -> R.drawable.op_hedgehog
    "knight" -> R.drawable.op_knight
    "notes" -> R.drawable.op_notes
    "matryoshka" -> R.drawable.op_matryoshka
    "compass" -> R.drawable.op_compass
    else -> null
}
