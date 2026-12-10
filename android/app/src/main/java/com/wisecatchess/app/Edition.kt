package com.wisecatchess.app

import androidx.compose.runtime.compositionLocalOf
import com.wisecatchess.core.Player
import com.wisecatchess.core.Texts
import java.util.Locale

/**
 * What differs between the builds of the app (app/build.gradle.kts → productFlavors; Android Studio → Build
 * Variants): the languages, the default one, and whether "doesn't matter" is offered next to boy / girl (without it a
 * new player is a boy until changed).
 */
object Edition {
    /** The grown-up build (audience "adult"): the grown-up openings, a light classic look, grown-up lines;
     *  else the children's: the children's openings and the site's look. Not «Папакот» — the build decides. */
    val adult: Boolean = BuildConfig.AUDIENCE == "adult"
    /** The openings of this build (the catalog's kind). */
    val openingsKind: String get() = if (adult) "adult" else "kids"
    val langs: List<String> = BuildConfig.LANGS.split(',').map { it.trim() }.filter { it.isNotEmpty() }
    val genderNeutral: Boolean = BuildConfig.GENDER_NEUTRAL
    /** The language of a new player and of the screens before anyone is chosen: the build's, else the phone's. */
    val defaultLang: String
        get() {
            val l = BuildConfig.DEFAULT_LANG.ifEmpty { Locale.getDefault().language }
            return if (l in langs) l else if ("en" in langs) "en" else langs.first()
        }
    fun langOf(p: Player?): String = p?.lang?.takeIf { it in langs } ?: defaultLang
    val flags = mapOf("ru" to "🇷🇺", "en" to "🇬🇧", "el" to "🇬🇷", "uz" to "🇺🇿", "kk" to "🇰🇿")
    val names = mapOf("ru" to "Русский", "en" to "English", "el" to "Ελληνικά", "uz" to "Oʻzbekcha", "kk" to "Қазақша")
    /** The gender of a new player: "doesn't matter" where the build offers it, else a boy. */
    val defaultGender: String get() = if (genderNeutral) "n" else "m"
}

/** The words for the screens: the site's (Texts — the Cat's lines, labels; the grown-up build's own where it has
 *  them) and the few only the app has. */
class Words(val lang: String, val gender: String) {
    /** Where a word comes from: in the grown-up build its own line if it has one (android/i18n-adult), else the site's. */
    private fun src(key: String): Texts = if (Edition.adult && Texts.adultShipped.has(lang, key)) Texts.adultShipped else Texts.shipped
    fun t(key: String, vararg args: Any): String = src(key).t(lang, key, gender, *args)
    /** A text with variants (see Texts.tv). */
    fun tv(key: String, variant: String, vararg args: Any): String = src(key).tv(lang, key, variant, gender, *args)
    fun map(key: String): Map<String, String> = src(key).map(lang, key)
    /** A word by a number (the site's Texts.word): word("pointsW", 5) → "очков". */
    fun word(key: String, n: Int): String {
        val forms = map(key).entries.sortedBy { it.key.toIntOrNull() ?: 0 }.map { it.value }
        return if (forms.isEmpty()) key else Texts.plural(n, forms)
    }
    fun app(key: String): String = (APP[lang] ?: APP.getValue("en"))[key] ?: APP.getValue("en")[key] ?: key

    companion object {
        fun of(p: Player?) = Words(Edition.langOf(p), p?.gender ?: "n")
        private val APP = mapOf(
            "ru" to mapOf(
                "back" to "← Полка", "shelfTap" to "Полка задач — нажми на книгу",
                "offline" to "Нет связи — показываю то, что уже скачано.",
                "appTooOld" to "На сайте новые данные — обновите приложение.", "updateApp" to "Обновите приложение.",
                "accReadOnly" to "Пока только чтение: приложение может взять семью из аккаунта, но ничего туда не пишет — прогресс с телефона на сайт не попадёт.",
                "accSignIn" to "Войти через Google", "accRead" to "Посмотреть, что в аккаунте", "accEmpty" to "В аккаунте пока ничего нет.",
                "accMain" to "Главное устройство:", "accLoad" to "Загрузить семью на этот телефон",
                "accLoadWarn" to "Игроки этого телефона заменятся игроками из аккаунта. То, что решали только в приложении, пропадёт. Продолжить?",
                "accLoadYes" to "Заменить", "accLoaded" to "Семья из аккаунта на телефоне.",
            ),
            "en" to mapOf(
                "back" to "← Shelf", "shelfTap" to "Puzzle shelf — tap a book",
                "offline" to "No internet — showing what is already downloaded.",
                "appTooOld" to "The site has newer data — update the app.", "updateApp" to "Update the app.",
                "accReadOnly" to "Read only for now: the app can take the family from the account but writes nothing there — progress made here won't reach the site.",
                "accSignIn" to "Sign in with Google", "accRead" to "See what the account has", "accEmpty" to "Nothing in the account yet.",
                "accMain" to "Main device:", "accLoad" to "Put the family on this phone",
                "accLoadWarn" to "This phone's players will be replaced by the account's. What was solved only in the app will be lost. Go on?",
                "accLoadYes" to "Replace", "accLoaded" to "The account's family is on this phone.",
            ),
            "el" to mapOf(
                "back" to "← Ράφι", "shelfTap" to "Ράφι γρίφων — πάτα ένα βιβλίο",
                "offline" to "Χωρίς σύνδεση — δείχνω ό,τι έχει ήδη κατέβει.",
                "appTooOld" to "Υπάρχουν νεότερα δεδομένα — ενημερώστε την εφαρμογή.", "updateApp" to "Ενημερώστε την εφαρμογή.",
                "accReadOnly" to "Μόνο ανάγνωση προς το παρόν: η εφαρμογή παίρνει την οικογένεια από τον λογαριασμό αλλά δεν γράφει τίποτα εκεί.",
                "accSignIn" to "Σύνδεση με Google", "accRead" to "Τι έχει ο λογαριασμός", "accEmpty" to "Ο λογαριασμός είναι ακόμη άδειος.",
                "accMain" to "Κύρια συσκευή:", "accLoad" to "Φόρτωση της οικογένειας σε αυτό το τηλέφωνο",
                "accLoadWarn" to "Οι παίκτες αυτού του τηλεφώνου θα αντικατασταθούν από τους παίκτες του λογαριασμού. Συνέχεια;",
                "accLoadYes" to "Αντικατάσταση", "accLoaded" to "Η οικογένεια του λογαριασμού είναι στο τηλέφωνο.",
            ),
            "uz" to mapOf(
                "back" to "← Javon", "shelfTap" to "Masalalar javoni — kitobni bos",
                "offline" to "Internet yoʻq — yuklab olinganini koʻrsatyapman.",
                "appTooOld" to "Saytda yangi maʼlumotlar bor — ilovani yangilang.", "updateApp" to "Ilovani yangilang.",
                "accReadOnly" to "Hozircha faqat oʻqish: ilova oilani akkauntdan olishi mumkin, lekin u yerga hech narsa yozmaydi — telefondagi natijalar saytga oʻtmaydi.",
                "accSignIn" to "Google orqali kirish", "accRead" to "Akkauntda nima borligini koʻrish", "accEmpty" to "Akkauntda hozircha hech narsa yoʻq.",
                "accMain" to "Asosiy qurilma:", "accLoad" to "Oilani shu telefonga yuklash",
                "accLoadWarn" to "Bu telefondagi oʻyinchilar akkauntdagi oʻyinchilar bilan almashtiriladi. Faqat ilovada yechilganlar yoʻqoladi. Davom etilsinmi?",
                "accLoadYes" to "Almashtirish", "accLoaded" to "Akkauntdagi oila endi shu telefonda.",
            ),
            "kk" to mapOf(
                "back" to "← Сөре", "shelfTap" to "Есептер сөресі — кітапты бас",
                "offline" to "Байланыс жоқ — жүктелгенін көрсетіп тұрмын.",
                "appTooOld" to "Сайтта жаңа деректер бар — қолданбаны жаңартыңыз.", "updateApp" to "Қолданбаны жаңартыңыз.",
                "accReadOnly" to "Әзірге тек оқу: қолданба отбасын аккаунттан ала алады, бірақ онда ештеңе жазбайды — телефондағы нәтижелер сайтқа түспейді.",
                "accSignIn" to "Google арқылы кіру", "accRead" to "Аккаунтта не бар екенін көру", "accEmpty" to "Аккаунтта әзірге ештеңе жоқ.",
                "accMain" to "Негізгі құрылғы:", "accLoad" to "Отбасын осы телефонға жүктеу",
                "accLoadWarn" to "Осы телефондағы ойыншылар аккаунттағы ойыншылармен алмастырылады. Тек қолданбада шешілгендер жоғалады. Жалғастырамыз ба?",
                "accLoadYes" to "Алмастыру", "accLoaded" to "Аккаунттағы отбасы енді осы телефонда.",
            ),
        )
    }
}

val LocalWords = compositionLocalOf { Words(Edition.defaultLang, "n") }
