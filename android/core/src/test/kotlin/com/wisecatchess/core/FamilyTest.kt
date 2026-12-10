package com.wisecatchess.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class FamilyTest {
    /** A family as the site writes it to the account (game/progress.js → family()): fields the app doesn't know too. */
    private val site = """{"players":[{"id":"pm","v":2,"name":"Маша","avatar":"🦄","rating":431,"bestRating":450,"points":120,"played":70,
        "clean":40,"best":{"GmUzF":2,"abc":1},"recent":["GmUzF"],"lesson":{"num":4,"pts":12,"n":7,"clean":3,"r0":420},"lessonsDone":3,
        "pauseSec":3,"lang":"ru","gender":"f","history":[{"t":1796000000000,"id":"GmUzF","v":"fork","r":564,"s":2,"d":9,"R":431},
        {"t":1795000000000,"id":"italian","v":"rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1","m":"1.e4","x":"ok","r":3,"s":1,"d":0,"R":422,"k":"d"}],
        "openings":{"italian":{"n":2,"best":9,"t0":0,"got":0}},"level":null,"openingShare":20,
        "drill":{"on":{"italian":true},"mv":{"rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - e2e4":5}},"createdAt":1,"updatedAt":2}]}"""

    @Test fun readsTheSitesFamily() {
        val f = familyFromAccount(site)
        val p = f.players.single()
        assertEquals("Маша", p.name)
        assertEquals(431, p.rating)
        assertEquals("f", p.gender)
        assertEquals(2, p.best["GmUzF"])
        assertEquals(4, p.lesson!!.num)
        assertEquals(2, p.history.size)
        assertEquals(431, p.history[0].ratingAfter)
        assertEquals("d", p.history[1].k)
        assertNull(p.level)
        assertEquals(p, f.current)
    }
}
