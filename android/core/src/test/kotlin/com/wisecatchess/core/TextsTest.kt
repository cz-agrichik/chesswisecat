package com.wisecatchess.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.random.Random

class TextsTest {
    private val T = Texts.shipped

    @Test fun everyLanguageHasEveryWord() {
        assertEquals(setOf("en", "ru", "el", "uz", "kk", "es", "id"), T.languages)
        for (key in listOf("solve", "correct", "wrong", "side", "doneClean", "helloName", "genders", "delWarn", "lessonN", "ofGoal", "pointsW"))
            for (l in T.languages) assertTrue("$l: $key", T.has(l, key))
    }

    @Test fun templates() {
        assertEquals("Ты играешь за белых.", T.t("ru", "side", "n", "w"))
        assertEquals("You play Black.", T.t("en", "side", "n", "b"))
        assertTrue(T.t("ru", "wrong", "n", 1).endsWith("Осталась последняя попытка."))
        assertFalse(T.t("ru", "wrong", "n", 2).contains("последняя"))
        assertEquals("Урок 3: 12 из 40 очков", T.t("ru", "lessonProgress", "n", 3, 12, 40))
        assertEquals("5 сек", T.t("ru", "sec", "n", 5))
        assertEquals("Мальчик", T.map("ru", "genders")["m"])
        // a gender choice with an argument inside
        assertEquals("Ознакомлена с 1…c5", T.t("ru", "histDrillShown", "f", "1…c5"))
        assertEquals("Знакомство с 1.e4", T.t("ru", "histDrillShown", "n", "1.e4"))
        assertEquals("Решено 3 из 10, без ошибок 2", T.t("ru", "volStats", "n", 3, 10, 2))
        assertEquals("1 задача · ★★ 1", T.t("ru", "histDay", "n", 1, 1))
        // plurals, ru: 1 / 3 / 5 / 11 / 21
        for ((n, w) in listOf(1 to "решённая задача", 3 to "решённые задачи", 5 to "решённых задач", 11 to "решённых задач", 21 to "решённая задача"))
            assertTrue(T.t("ru", "delWarn", "n", 100, n).contains("$n $w"))
        // nothing left unexpanded
        for (l in T.languages) for (k in listOf("correct", "doneClean", "welcomeBack", "hello")) {
            val s = T.t(l, k, "f", "Маша", 40, rnd = Random(7))
            assertFalse("$l $k: $s", Regex("""\{[LGP]?\d*[:}]""").containsMatchIn(s))
        }
        // a girl may get the girls' lines, never the boys'
        val girl = (0 until 200).map { T.t("ru", "correct", "f", rnd = Random(it)) }.toSet()
        assertTrue(girl.none { it.contains("угадал!") })
    }

    /** Uzbek and Kazakh: no gender, a noun after a number stays singular (both plural forms are the same word). */
    @Test fun uzbekAndKazakh() {
        assertEquals("Sen qoralar bilan oʻynaysan.", T.t("uz", "side", "n", "b"))
        assertEquals("Сен ақтармен ойнайсың.", T.t("kk", "side", "n", "w"))
        assertEquals("3-dars: 40 balldan 12", T.t("uz", "lessonProgress", "n", 3, 12, 40))
        assertEquals("3-сабақ: 40 ұпайдан 12", T.t("kk", "lessonProgress", "n", 3, 12, 40))
        assertEquals("5 ta masala · ★★ 2", T.t("uz", "histDay", "n", 5, 2))
        assertEquals("5 есеп · ★★ 2", T.t("kk", "histDay", "n", 5, 2))
        assertEquals("Oʻgʻil bola", T.map("uz", "genders")["m"])
        assertEquals("Қыз бала", T.map("kk", "genders")["f"])
        assertEquals("Шешу", T.t("kk", "solve"))
        // a boy and a girl get the same lines
        for (l in listOf("uz", "kk")) for (k in listOf("correct", "doneClean", "drillShown")) {
            val m = (0 until 50).map { T.t(l, k, "m", rnd = Random(it)) }.toSet()
            val f = (0 until 50).map { T.t(l, k, "f", rnd = Random(it)) }.toSet()
            assertEquals("$l $k", m, f)
        }
    }

    /** Spanish (es-419: a boy's and a girl's extras; one / other) and Indonesian (no gender, the same word after a
     *  number); «beginner» / «experienced» come after the level's name — a template with {0}. */
    @Test fun spanishAndIndonesian() {
        assertEquals("Juegas con negras.", T.t("es", "side", "n", "b"))
        assertEquals("Kamu bermain dengan Putih.", T.t("id", "side", "n", "w"))
        assertEquals("Lección 3: 12 de 40 puntos", T.t("es", "lessonProgress", "n", 3, 12, 40))
        assertEquals("1 problema · ★★ 1", T.t("es", "histDay", "n", 1, 1))
        assertEquals("5 problemas · ★★ 2", T.t("es", "histDay", "n", 5, 2))
        assertEquals("5 soal · ★★ 2", T.t("id", "histDay", "n", 5, 2))
        assertEquals("Niña", T.map("es", "genders")["f"])
        assertEquals("Pecahkan", T.t("id", "solve"))
        assertEquals("{0} principiante", T.map("es", "lvBegin")["n"])
        assertEquals("{0} berpengalaman", T.map("id", "lvExp")["k"])
        val boy = (0 until 200).map { T.t("es", "correct", "m", rnd = Random(it)) }.toSet()
        assertTrue(boy.any { it.contains("campeón") } && boy.none { it.contains("campeona") })
        val n = (0 until 200).map { T.t("es", "correct", "n", rnd = Random(it)) }.toSet()
        assertTrue(n.none { it.contains("campe") })
    }

    /** The end of a lesson, leaving it, a promotion, the puzzle level in the player's form. */
    @Test fun lessonEndAndForm() {
        assertEquals("Урок 3 пройден!", T.t("ru", "lessonPassed", "n", 3))
        assertEquals(mapOf("0" to "задача", "1" to "задачи", "2" to "задач"), T.map("ru", "puzzlesW"))
        assertEquals("Во что превратится пешка?", T.t("ru", "promoAsk"))
        assertEquals("Ферзь", T.map("ru", "pieceName")["q"])
        assertTrue(T.t("ru", "levelHint", "n", 350).contains("🏅 350"))
        for (l in listOf("ru", "kk", "uz", "es", "id")) for (k in listOf("lessonPassed", "resAllClean", "resUp", "resGood", "quitConfirm", "stay", "levelLabel", "levelAuto"))
            assertTrue("$l: $k", T.has(l, k))
        // the grown-up build: its own words at the end of a lesson, without the Cat's purring
        val A = Texts.adultShipped
        for (l in A.languages) for (k in listOf("resAllClean", "resUp", "resGood")) for (s in 0 until 10) {
            val x = A.t(l, k, "m", rnd = Random(s))
            assertFalse("$l $k: $x", Regex("(?i)мур|мырр|mrr").containsMatchIn(x))
        }
    }

    /** The grown-up build's own lines (android/i18n-adult → texts-adult.json): every language; only the words that change. */
    @Test fun grownUpLines() {
        val A = Texts.adultShipped
        assertEquals(setOf("en", "ru", "el", "uz", "kk", "es", "id"), A.languages)
        assertEquals("Шахматы с Учёным Котом", A.t("ru", "appName"))
        assertEquals("Usted juega con blancas.", A.t("es", "side", "n", "w"))
        assertEquals("Вы играете белыми.", A.t("ru", "side", "n", "w"))
        assertEquals("Сіз қаралармен ойнайсыз.", A.t("kk", "side", "n", "b"))
        assertEquals("Дебют «Итальянская». Вы играете чёрными.", A.tv("ru", "opStart", "b", "n", "Итальянская"))
        assertTrue(A.has("uz", "hello") && !A.has("uz", "solve"))
        for (l in A.languages) for (k in listOf("correct", "doneClean", "welcomeBack", "hello", "drillShown")) {
            val s = A.t(l, k, "m", "Андрей", 40, rnd = Random(3))
            assertFalse("$l $k: $s", Regex("""\{[LGP]?\d*[:}]""").containsMatchIn(s))
        }
    }

    @Test fun unknownLanguageFallsBackToEnglish() {
        assertEquals(T.t("en", "solve"), T.t("de", "solve"))
        assertEquals("noSuchKey", T.t("ru", "noSuchKey"))
    }

    @Test fun variants() {
        assertEquals("Учим дебют «Итальянская»! Ты играешь за чёрных.", T.tv("ru", "opStart", "b", "n", "Итальянская"))
        assertEquals("Выучено ходов: 5 из 26, твёрдо: 3 · учим: 1", T.tv("ru", "opMastery", "sg", "n", 5, 26, 1, 3))
        assertEquals("Выучено ходов: 5 из 26", T.tv("ru", "opMastery", "", "n", 5, 26, 0, 0))
        assertEquals("И эта линия пройдена! Возвращаемся чуть назад.", T.t("ru", "opLineDone", "n", 0))
        assertEquals("И эта линия выучена! +1 ⭐ Возвращаемся чуть назад.", T.t("ru", "opLineDone", "n", 1))
        assertEquals("Потихоньку", T.map("ru", "drillShares")["1"])
    }
}
