package com.wisecatchess.app

import androidx.compose.runtime.compositionLocalOf
import com.wisecatchess.core.Player
import com.wisecatchess.core.Texts
import java.util.Locale

/**
 * What differs between the builds of the app (app/build.gradle.kts → productFlavors; Android Studio → Build
 * Variants): the languages, the default one, and whether "doesn't matter" is offered next to boy / girl (without it a
 * new player is a boy until changed; with it — as on the site, «doesn't matter» by default: the build `play`).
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
            // the phone's language; Java and older Android call Indonesian by its old code "in"
            val l = BuildConfig.DEFAULT_LANG.ifEmpty { Locale.getDefault().language.let { if (it == "in") "id" else it } }
            return if (l in langs) l else if ("en" in langs) "en" else langs.first()
        }
    fun langOf(p: Player?): String = p?.lang?.takeIf { it in langs } ?: defaultLang
    val flags = mapOf("ru" to "🇷🇺", "en" to "🇬🇧", "el" to "🇬🇷", "uz" to "🇺🇿", "kk" to "🇰🇿", "es" to "🇪🇸", "id" to "🇮🇩")
    val names = mapOf("ru" to "Русский", "en" to "English", "el" to "Ελληνικά", "uz" to "Oʻzbekcha", "kk" to "Қазақша", "es" to "Español", "id" to "Indonesia")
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
                "accIntro" to "Войдите через Google — тем же аккаунтом, что на сайте: семья и прогресс будут общими.",
                "accSyncOn" to "✅ Прогресс этого телефона сохраняется в аккаунт.",
                "accPushHere" to "Сохранить семью этого телефона в аккаунт",
                "accLoadNote" to "После этого прогресс телефона будет сохраняться в аккаунт. Главное устройство одно: сайт тогда предложит загрузить свежий прогресс.",
                "accChanged" to "В аккаунте только что что-то изменилось — посмотрите ещё раз.",
                "accNoNet" to "Нет связи — попробуйте ещё раз.",
                "accSetupFail" to "Google не пустил эту версию приложения — это наша недоработка, не ваша. Напишите нам на support@wisecatchess.com и приложите текст в скобках — починим.",
                "accNoAccount" to "На телефоне нет аккаунта Google. Добавьте его в настройках телефона и попробуйте ещё раз.",
                "accSignInFail" to "Не получилось войти через Google. Попробуйте ещё раз.",
                "back" to "← Полка", "shelfTap" to "Полка задач — нажми на книгу",
                "offline" to "Нет связи — показываю то, что уже скачано.",
                "appTooOld" to "На сайте новые данные — обновите приложение.", "updateApp" to "Обновите приложение.",
                "accSignIn" to "Войти через Google", "accRead" to "Посмотреть, что в аккаунте", "accEmpty" to "В аккаунте пока ничего нет.",
                "accMain" to "Главное устройство:", "accLoad" to "Загрузить семью на этот телефон",
                "accLoadWarn" to "Игроки этого телефона заменятся игроками из аккаунта. То, что решали только в приложении, пропадёт. Продолжить?",
                "accLoadYes" to "Заменить", "accLoaded" to "Семья из аккаунта на телефоне.",
            ),
            "en" to mapOf(
                "accIntro" to "Sign in with Google — the same account as on the site: the family and the progress will be shared.",
                "accSyncOn" to "✅ This phone's progress is saved to the account.",
                "accPushHere" to "Save this phone's family to the account",
                "accLoadNote" to "Then this phone's progress will be saved to the account. One device is the main one: the site will offer to load the latest progress.",
                "accChanged" to "Something just changed in the account — have another look.",
                "accNoNet" to "No connection — try again.",
                "accSetupFail" to "Google didn't let this version of the app in — it's our mistake, not yours. Write to us at support@wisecatchess.com with the text in brackets and we'll fix it.",
                "accNoAccount" to "There's no Google account on this phone. Add one in the phone's settings and try again.",
                "accSignInFail" to "Couldn't sign in with Google. Try again.",
                "back" to "← Shelf", "shelfTap" to "Puzzle shelf — tap a book",
                "offline" to "No internet — showing what is already downloaded.",
                "appTooOld" to "The site has newer data — update the app.", "updateApp" to "Update the app.",
                "accSignIn" to "Sign in with Google", "accRead" to "See what the account has", "accEmpty" to "Nothing in the account yet.",
                "accMain" to "Main device:", "accLoad" to "Put the family on this phone",
                "accLoadWarn" to "This phone's players will be replaced by the account's. What was solved only in the app will be lost. Go on?",
                "accLoadYes" to "Replace", "accLoaded" to "The account's family is on this phone.",
            ),
            "el" to mapOf(
                "accIntro" to "Συνδεθείτε με Google — με τον ίδιο λογαριασμό όπως στον ιστότοπο: η οικογένεια και η πρόοδος θα είναι κοινές.",
                "accSyncOn" to "✅ Η πρόοδος αυτού του τηλεφώνου αποθηκεύεται στον λογαριασμό.",
                "accPushHere" to "Αποθήκευση της οικογένειας αυτού του τηλεφώνου στον λογαριασμό",
                "accLoadNote" to "Μετά η πρόοδος του τηλεφώνου θα αποθηκεύεται στον λογαριασμό. Κύρια συσκευή είναι μία: ο ιστότοπος θα προτείνει να φορτώσετε την πιο πρόσφατη πρόοδο.",
                "accChanged" to "Κάτι μόλις άλλαξε στον λογαριασμό — δείτε ξανά.",
                "accNoNet" to "Δεν υπάρχει σύνδεση — δοκιμάστε ξανά.",
                "accSetupFail" to "Η Google δεν επέτρεψε τη σύνδεση σε αυτή την έκδοση της εφαρμογής — είναι δικό μας λάθος, όχι δικό σας. Γράψτε μας στο support@wisecatchess.com με το κείμενο στην παρένθεση και θα το διορθώσουμε.",
                "accNoAccount" to "Δεν υπάρχει λογαριασμός Google σε αυτό το τηλέφωνο. Προσθέστε έναν στις ρυθμίσεις του τηλεφώνου και δοκιμάστε ξανά.",
                "accSignInFail" to "Η σύνδεση με Google δεν πέτυχε. Δοκιμάστε ξανά.",
                "back" to "← Ράφι", "shelfTap" to "Ράφι γρίφων — πάτα ένα βιβλίο",
                "offline" to "Χωρίς σύνδεση — δείχνω ό,τι έχει ήδη κατέβει.",
                "appTooOld" to "Υπάρχουν νεότερα δεδομένα — ενημερώστε την εφαρμογή.", "updateApp" to "Ενημερώστε την εφαρμογή.",
                "accSignIn" to "Σύνδεση με Google", "accRead" to "Τι έχει ο λογαριασμός", "accEmpty" to "Ο λογαριασμός είναι ακόμη άδειος.",
                "accMain" to "Κύρια συσκευή:", "accLoad" to "Φόρτωση της οικογένειας σε αυτό το τηλέφωνο",
                "accLoadWarn" to "Οι παίκτες αυτού του τηλεφώνου θα αντικατασταθούν από τους παίκτες του λογαριασμού. Συνέχεια;",
                "accLoadYes" to "Αντικατάσταση", "accLoaded" to "Η οικογένεια του λογαριασμού είναι στο τηλέφωνο.",
            ),
            "uz" to mapOf(
                "accIntro" to "Google orqali kiring — saytdagi akkaunt bilan: oila va natijalar umumiy boʻladi.",
                "accSyncOn" to "✅ Bu telefondagi natijalar akkauntga saqlanadi.",
                "accPushHere" to "Bu telefondagi oilani akkauntga saqlash",
                "accLoadNote" to "Shundan soʻng telefondagi natijalar akkauntga saqlanadi. Asosiy qurilma bitta: sayt yangi natijalarni yuklashni taklif qiladi.",
                "accChanged" to "Akkauntda hozirgina nimadir oʻzgardi — yana bir qarang.",
                "accNoNet" to "Aloqa yoʻq — yana urinib koʻring.",
                "accSetupFail" to "Google ilovaning bu versiyasini kiritmadi — bu bizning xatoimiz, sizniki emas. support@wisecatchess.com manziliga qavs ichidagi matn bilan yozing — tuzatamiz.",
                "accNoAccount" to "Telefonda Google akkaunti yoʻq. Uni telefon sozlamalarida qoʻshing va yana urinib koʻring.",
                "accSignInFail" to "Google orqali kirib boʻlmadi. Yana urinib koʻring.",
                "back" to "← Javon", "shelfTap" to "Masalalar javoni — kitobni bos",
                "offline" to "Internet yoʻq — yuklab olinganini koʻrsatyapman.",
                "appTooOld" to "Saytda yangi maʼlumotlar bor — ilovani yangilang.", "updateApp" to "Ilovani yangilang.",
                "accSignIn" to "Google orqali kirish", "accRead" to "Akkauntda nima borligini koʻrish", "accEmpty" to "Akkauntda hozircha hech narsa yoʻq.",
                "accMain" to "Asosiy qurilma:", "accLoad" to "Oilani shu telefonga yuklash",
                "accLoadWarn" to "Bu telefondagi oʻyinchilar akkauntdagi oʻyinchilar bilan almashtiriladi. Faqat ilovada yechilganlar yoʻqoladi. Davom etilsinmi?",
                "accLoadYes" to "Almashtirish", "accLoaded" to "Akkauntdagi oila endi shu telefonda.",
            ),
            "kk" to mapOf(
                "accIntro" to "Google арқылы кіріңіз — сайттағы аккаунтпен: отбасы мен нәтижелер ортақ болады.",
                "accSyncOn" to "✅ Осы телефонның нәтижелері аккаунтқа сақталады.",
                "accPushHere" to "Осы телефондағы отбасын аккаунтқа сақтау",
                "accLoadNote" to "Осыдан кейін телефонның нәтижелері аккаунтқа сақталады. Негізгі құрылғы біреу: сайт жаңа нәтижелерді жүктеуді ұсынады.",
                "accChanged" to "Аккаунтта жаңа ғана бірдеңе өзгерді — тағы бір қараңыз.",
                "accNoNet" to "Байланыс жоқ — қайталап көріңіз.",
                "accSetupFail" to "Google қолданбаның бұл нұсқасын кіргізбеді — бұл біздің қатеміз, сіздікі емес. support@wisecatchess.com поштасына жақша ішіндегі мәтінмен жазыңыз — түзетеміз.",
                "accNoAccount" to "Телефонда Google аккаунты жоқ. Оны телефон баптауларында қосып, қайталап көріңіз.",
                "accSignInFail" to "Google арқылы кіру сәтсіз аяқталды. Қайталап көріңіз.",
                "back" to "← Сөре", "shelfTap" to "Есептер сөресі — кітапты бас",
                "offline" to "Байланыс жоқ — жүктелгенін көрсетіп тұрмын.",
                "appTooOld" to "Сайтта жаңа деректер бар — қолданбаны жаңартыңыз.", "updateApp" to "Қолданбаны жаңартыңыз.",
                "accSignIn" to "Google арқылы кіру", "accRead" to "Аккаунтта не бар екенін көру", "accEmpty" to "Аккаунтта әзірге ештеңе жоқ.",
                "accMain" to "Негізгі құрылғы:", "accLoad" to "Отбасын осы телефонға жүктеу",
                "accLoadWarn" to "Осы телефондағы ойыншылар аккаунттағы ойыншылармен алмастырылады. Тек қолданбада шешілгендер жоғалады. Жалғастырамыз ба?",
                "accLoadYes" to "Алмастыру", "accLoaded" to "Аккаунттағы отбасы енді осы телефонда.",
            ),
            "es" to mapOf(
                "accIntro" to "Inicia sesión con Google, con la misma cuenta que en el sitio: la familia y el progreso serán compartidos.",
                "accSyncOn" to "✅ El progreso de este teléfono se guarda en la cuenta.",
                "accPushHere" to "Guardar la familia de este teléfono en la cuenta",
                "accLoadNote" to "Después, el progreso del teléfono se guardará en la cuenta. Hay un solo dispositivo principal: el sitio ofrecerá cargar el progreso más reciente.",
                "accChanged" to "Algo acaba de cambiar en la cuenta: vuelve a mirar.",
                "accNoNet" to "Sin conexión: intenta de nuevo.",
                "accSetupFail" to "Google no dejó entrar a esta versión de la app: es un error nuestro, no tuyo. Escríbenos a support@wisecatchess.com con el texto entre paréntesis y lo arreglamos.",
                "accNoAccount" to "No hay ninguna cuenta de Google en este teléfono. Agrégala en la configuración del teléfono e intenta de nuevo.",
                "accSignInFail" to "No se pudo iniciar sesión con Google. Intenta de nuevo.",
                "back" to "← Estante", "shelfTap" to "Estante de problemas: toca un libro",
                "offline" to "Sin internet: muestro lo que ya está descargado.",
                "appTooOld" to "El sitio tiene datos más nuevos: actualiza la app.", "updateApp" to "Actualiza la app.",
                "accSignIn" to "Iniciar sesión con Google", "accRead" to "Ver qué hay en la cuenta", "accEmpty" to "Todavía no hay nada en la cuenta.",
                "accMain" to "Dispositivo principal:", "accLoad" to "Cargar la familia en este teléfono",
                "accLoadWarn" to "Los jugadores de este teléfono se reemplazarán por los de la cuenta. Lo que se resolvió solo en la app se perderá. ¿Continuar?",
                "accLoadYes" to "Reemplazar", "accLoaded" to "La familia de la cuenta ya está en este teléfono.",
            ),
            "id" to mapOf(
                "accIntro" to "Masuk dengan Google — akun yang sama seperti di situs: keluarga dan kemajuan akan sama.",
                "accSyncOn" to "✅ Kemajuan ponsel ini disimpan ke akun.",
                "accPushHere" to "Simpan keluarga di ponsel ini ke akun",
                "accLoadNote" to "Setelah itu kemajuan ponsel akan disimpan ke akun. Hanya ada satu perangkat utama: situs akan menawarkan untuk memuat kemajuan terbaru.",
                "accChanged" to "Baru saja ada yang berubah di akun — lihat lagi.",
                "accNoNet" to "Tidak ada koneksi — coba lagi.",
                "accSetupFail" to "Google tidak mengizinkan versi aplikasi ini — ini kesalahan kami, bukan Anda. Tulis ke support@wisecatchess.com beserta teks dalam kurung, kami akan memperbaikinya.",
                "accNoAccount" to "Tidak ada akun Google di ponsel ini. Tambahkan di pengaturan ponsel lalu coba lagi.",
                "accSignInFail" to "Tidak bisa masuk dengan Google. Coba lagi.",
                "back" to "← Rak", "shelfTap" to "Rak soal — ketuk sebuah buku",
                "offline" to "Tidak ada internet — menampilkan yang sudah diunduh.",
                "appTooOld" to "Situs punya data yang lebih baru — perbarui aplikasi.", "updateApp" to "Perbarui aplikasi.",
                "accSignIn" to "Masuk dengan Google", "accRead" to "Lihat isi akun", "accEmpty" to "Akun masih kosong.",
                "accMain" to "Perangkat utama:", "accLoad" to "Muat keluarga ke ponsel ini",
                "accLoadWarn" to "Pemain di ponsel ini akan diganti dengan pemain dari akun. Yang hanya dipecahkan di aplikasi akan hilang. Lanjutkan?",
                "accLoadYes" to "Ganti", "accLoaded" to "Keluarga dari akun sudah ada di ponsel ini.",
            ),
        )
    }
}

val LocalWords = compositionLocalOf { Words(Edition.defaultLang, "n") }
