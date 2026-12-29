package com.wisecatchess.app

import android.content.Context
import android.content.SharedPreferences
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.wisecatchess.core.Chess
import com.wisecatchess.core.Config
import com.wisecatchess.core.Move
import com.wisecatchess.core.Player
import com.wisecatchess.core.Status
import kotlinx.coroutines.delay

/**
 * «How it works» — the app's own walkthrough (the site has none), short pages with the Cat:
 *  hello (and the language: a choice there is the player's language — onLang, as in the player's form);
 *  how to move — a real board: move the knight (taps or a drag); «Next» waits for the move;
 *  a puzzle — the opponent moves first, then a mate in one; «Next» waits for the mate (a wrong move is shaken off;
 *    after two, or after a while without a move, the arrow shows it);
 *  the hearts — a little film on a real board, once (then «↻ Once more»): three hearts; a mistake — a heart less, the
 *    board grey with the hourglass; the hearts spent — the green arrow, the move along it; each step with its caption;
 *  the stars — a table: no mistakes ⭐⭐, one or two mistakes ⭐, by the arrows none (the children's build — the
 *    stars only: the rating and the lessons are the grown-ups' business; the grown-up build — the points, the lesson,
 *    the rating);
 *  the grown-up build only — the players and the account (where to tap);
 *  let's go.
 * The openings are not here (the owner's decision, 11.12.2026). The children's build — the Cat-teacher on «ты», the
 * grown-up one — quiet, on «вы»; every language of the build (the children's ru, kk, uz — and for Google Play also en, el,
 * es, id; the grown-up one all seven). Upright — one column (the picture under the words); lying — the
 * picture on the left, the words and the buttons on the right.
 * Shown by itself once to each player on this phone (before the first shelf), and again from ❓ on the shelf.
 * What was seen — this phone's own (prefs settings/tutorialSeen: the players' ids), not the account's.
 */
object Tutorial {
    private var prefs: SharedPreferences? = null
    /** The players (ids) who have seen it on this phone. */
    var seenBy by mutableStateOf<Set<String>>(emptySet())
        private set

    fun init(ctx: Context) {
        val p = ctx.applicationContext.getSharedPreferences("settings", Context.MODE_PRIVATE)
        prefs = p
        seenBy = p.getStringSet("tutorialSeen", emptySet())?.toSet() ?: emptySet()
    }

    fun seen(playerId: String): Boolean = playerId in seenBy

    fun markSeen(playerId: String) {
        if (playerId in seenBy) return
        seenBy = seenBy + playerId
        prefs?.edit()?.putStringSet("tutorialSeen", seenBy)?.apply()
    }
}

private enum class Page { HELLO, MOVE, MATE, TRIES, STARS, ACCOUNT, DONE }

/** The words of the walkthrough in one language of one build: the Cat's words on each page ({name} — the player's
 *  name, {goal} — the points of a lesson), his answers on the boards, the film's captions (4: three tries, a mistake,
 *  the arrow, solved), the table's rows (4: no mistakes, one, two, by the arrows); account — null: no such page. */
private class TutWords(
    val title: String,
    val hello: String, val move: String, val mate: String, val tries: String, val stars: String, val account: String?, val done: String,
    val moveOk: String, val moveWrong: String,
    val mateOk: String, val mateWrong: String, val mateHint: String,
    val film: List<String>, val rows: List<String>,
    val next: String, val back: String, val skip: String, val start: String,
    /** The hearts film once more (it plays once and stops on «solved»). */
    val again: String,
)

private val KIDS = mapOf(
    "ru" to TutWords(
        title = "Как заниматься",
        hello = "Привет, {name}! Я Учёный Кот. Буду учить тебя шахматам — задачками. Сейчас покажу, как тут всё устроено.",
        move = "Сначала — как ходить. Нажми на коня 🐴, а потом на клетку, куда он пойдёт. Можно и просто перетащить его пальцем. Сходи конём — и пойдём дальше!",
        mate = "В задаче соперник всегда ходит первым — смотри! Теперь твой ход: поставь мат в один ход.",
        tries = "На задачу — три сердечка ❤️❤️❤️. Ошибка — минус сердечко, а доска ненадолго станет серой: подумай ⏳. Сердечки кончились — появится зелёная стрелка: ходи по ней. Смотри, как это бывает:",
        stars = "А это — звёздочки за задачу:",
        account = null,
        done = "Вот и всё! Начинаем?",
        moveOk = "Отлично! Так ходят все фигуры. Жми «Дальше».", moveWrong = "Это король. Нам нужен конь 🐴",
        mateOk = "Мат! Вот так и решаются задачи 🎉 Жми «Дальше».", mateWrong = "Не то. Попробуй ещё!",
        mateHint = "Подсказка: иди по стрелке ⬆️",
        film = listOf("Три сердечка — три попытки", "Ошибка — минус сердечко. Подумай ⏳", "Сердечки кончились — вот стрелка", "Ход по стрелке — задача решена!"),
        rows = listOf("Без ошибок", "Одна ошибка", "Две ошибки", "По стрелкам"),
        next = "Дальше", back = "Назад", skip = "Пропустить", start = "Начать!", again = "Ещё раз",
    ),
    "kk" to TutWords(
        title = "Қалай оқимыз",
        hello = "Сәлем, {name}! Мен — Ғалым Мысық. Саған шахматты есептер арқылы үйретемін. Қазір мұнда бәрі қалай істейтінін көрсетемін.",
        move = "Алдымен — қалай жүру керек. Атты 🐴 бас, сосын ол баратын торды бас. Оны саусақпен сүйреп апаруға да болады. Атпен жүр — сосын әрі қарай барамыз!",
        mate = "Есепте қарсылас әрқашан бірінші жүреді — қара! Енді сенің жүрісің: бір жүрісте мат қой.",
        tries = "Әр есепке үш жүрекше ❤️❤️❤️. Қате — бір жүрекше кетеді, ал тақта біраз уақыт сұр болады: ойлан ⏳. Жүрекшелер таусылса — жасыл жебе пайда болады: соның бойымен жүр. Қара, бұл қалай болады:",
        stars = "Ал бұл — есеп үшін жұлдызшалар:",
        account = null,
        done = "Міне, бәрі! Бастаймыз ба?",
        moveOk = "Керемет! Барлық фигуралар осылай жүреді. «Әрі қарай» бас.", moveWrong = "Бұл — патша. Бізге ат керек 🐴",
        mateOk = "Мат! Есептер осылай шешіледі 🎉 «Әрі қарай» бас.", mateWrong = "Бұл емес. Тағы байқап көр!",
        mateHint = "Кеңес: жебенің бойымен жүр ⬆️",
        film = listOf("Үш жүрекше — үш мүмкіндік", "Қате — бір жүрекше кетеді. Ойлан ⏳", "Жүрекшелер таусылды — міне, жебе", "Жебе бойынша жүріс — есеп шешілді!"),
        rows = listOf("Қатесіз", "Бір қате", "Екі қате", "Жебелер бойынша"),
        next = "Әрі қарай", back = "Артқа", skip = "Өткізу", start = "Бастау!", again = "Тағы бір рет",
    ),
    "uz" to TutWords(
        title = "Qanday shugʻullanamiz",
        hello = "Salom, {name}! Men — Olim Mushuk. Senga shaxmatni masalalar orqali oʻrgataman. Hozir bu yerda hammasi qanday ishlashini koʻrsataman.",
        move = "Avval — qanday yurish kerak. Otni 🐴 bos, keyin u boradigan katakni bos. Uni barmogʻing bilan sudrab olib borsang ham boʻladi. Ot bilan yur — keyin davom etamiz!",
        mate = "Masalada raqib doim birinchi yuradi — qara! Endi sening yurishing: bir yurishda mat qil.",
        tries = "Har bir masalaga uchta yurakcha ❤️❤️❤️. Xato — bitta yurakcha ketadi, taxta esa biroz kulrang boʻladi: oʻylab koʻr ⏳. Yurakchalar tugasa — yashil strelka paydo boʻladi: u boʻyicha yur. Qara, bu qanday boʻladi:",
        stars = "Bu esa — masala uchun yulduzchalar:",
        account = null,
        done = "Mana, hammasi! Boshlaymizmi?",
        moveOk = "Zoʻr! Barcha donalar shunday yuradi. «Keyingisi»ni bos.", moveWrong = "Bu — shoh. Bizga ot kerak 🐴",
        mateOk = "Mat! Masalalar mana shunday yechiladi 🎉 «Keyingisi»ni bos.", mateWrong = "Bu emas. Yana urinib koʻr!",
        mateHint = "Maslahat: strelka boʻyicha yur ⬆️",
        film = listOf("Uchta yurakcha — uchta urinish", "Xato — bitta yurakcha ketdi. Oʻylab koʻr ⏳", "Yurakchalar tugadi — mana strelka", "Strelka boʻyicha yurish — masala yechildi!"),
        rows = listOf("Xatosiz", "Bitta xato", "Ikkita xato", "Strelkalar boʻyicha"),
        next = "Keyingisi", back = "Orqaga", skip = "Oʻtkazib yuborish", start = "Boshlash!", again = "Yana bir marta",
    ),
    // en, el — for the build with all the site's languages (editions.json → play)
    "en" to TutWords(
        title = "How it works",
        hello = "Hi, {name}! I'm the Wise Chess Cat. I'll teach you chess with puzzles. Let me show you how everything works here.",
        move = "First — how to move. Tap the knight 🐴, then the square it goes to. You can also just drag it with your finger. Move the knight — and on we go!",
        mate = "In a puzzle the opponent always moves first — watch! Now it's your move: checkmate in one.",
        tries = "Each puzzle gives you three hearts ❤️❤️❤️. A mistake costs a heart, and the board turns grey for a moment: think ⏳. Out of hearts — a green arrow appears: move along it. Watch how it goes:",
        stars = "And these are the stars for a puzzle:",
        account = null,
        done = "That's all! Shall we start?",
        moveOk = "Great! That's how all the pieces move. Tap “Next”.", moveWrong = "That's the king. We need the knight 🐴",
        mateOk = "Checkmate! That's how puzzles are solved 🎉 Tap “Next”.", mateWrong = "Not that one. Try again!",
        mateHint = "Hint: follow the arrow ⬆️",
        film = listOf("Three hearts — three tries", "A mistake costs a heart. Think ⏳", "Out of hearts — here's the arrow", "A move along the arrow — solved!"),
        rows = listOf("No mistakes", "One mistake", "Two mistakes", "By the arrows"),
        next = "Next", back = "Back", skip = "Skip", start = "Start!", again = "Once more",
    ),
    "el" to TutWords(
        title = "Πώς μαθαίνουμε",
        hello = "Γεια σου, {name}! Είμαι ο Σοφός Γάτος του Σκακιού. Θα σου μάθω σκάκι με γρίφους. Τώρα θα σου δείξω πώς λειτουργούν όλα εδώ.",
        move = "Πρώτα — πώς παίζουμε μια κίνηση. Πάτα τον ίππο 🐴 και μετά το τετράγωνο όπου θα πάει. Μπορείς και να τον σύρεις με το δάχτυλο. Παίξε με τον ίππο — και συνεχίζουμε!",
        mate = "Στον γρίφο ο αντίπαλος παίζει πάντα πρώτος — κοίτα! Τώρα είναι η σειρά σου: κάνε ματ σε μία κίνηση.",
        tries = "Για κάθε γρίφο έχεις τρεις καρδούλες ❤️❤️❤️. Ένα λάθος — μία καρδούλα λιγότερη, και η σκακιέρα γίνεται για λίγο γκρι: σκέψου ⏳. Αν τελειώσουν οι καρδούλες, εμφανίζεται ένα πράσινο βέλος: παίξε όπως δείχνει. Κοίτα πώς γίνεται:",
        stars = "Κι αυτά είναι τα αστεράκια για έναν γρίφο:",
        account = null,
        done = "Αυτά ήταν! Ξεκινάμε;",
        moveOk = "Τέλεια! Έτσι κινούνται όλα τα κομμάτια. Πάτα «Επόμενο».", moveWrong = "Αυτός είναι ο βασιλιάς. Θέλουμε τον ίππο 🐴",
        mateOk = "Ματ! Έτσι λύνονται οι γρίφοι 🎉 Πάτα «Επόμενο».", mateWrong = "Όχι αυτή. Δοκίμασε ξανά!",
        mateHint = "Βοήθεια: ακολούθησε το βέλος ⬆️",
        film = listOf("Τρεις καρδούλες — τρεις προσπάθειες", "Λάθος — μία καρδούλα λιγότερη. Σκέψου ⏳", "Τελείωσαν οι καρδούλες — να το βέλος", "Κίνηση με το βέλος — ο γρίφος λύθηκε!"),
        rows = listOf("Χωρίς λάθη", "Ένα λάθος", "Δύο λάθη", "Με τα βέλη"),
        next = "Επόμενο", back = "Πίσω", skip = "Παράλειψη", start = "Ξεκινάμε!", again = "Ξανά",
    ),
    "es" to TutWords(
        title = "Cómo funciona",
        hello = "¡Hola, {name}! Soy el Gato Sabio del Ajedrez. Te voy a enseñar ajedrez con problemas. Ahora te muestro cómo funciona todo aquí.",
        move = "Primero, cómo mover. Toca el caballo 🐴 y después la casilla adonde va. También puedes arrastrarlo con el dedo. ¡Mueve el caballo y seguimos!",
        mate = "En un problema el rival siempre juega primero, ¡mira! Ahora te toca: da mate en una jugada.",
        tries = "Cada problema te da tres corazones ❤️❤️❤️. Un error cuesta un corazón y el tablero se pone gris un momento: piensa ⏳. Si se acaban los corazones, aparece una flecha verde: juega siguiéndola. Mira cómo es:",
        stars = "Y estas son las estrellas de un problema:",
        account = null,
        done = "¡Eso es todo! ¿Empezamos?",
        moveOk = "¡Muy bien! Así se mueven todas las piezas. Toca «Siguiente».", moveWrong = "Ese es el rey. Necesitamos el caballo 🐴",
        mateOk = "¡Mate! Así se resuelven los problemas 🎉 Toca «Siguiente».", mateWrong = "Esa no. ¡Intenta otra vez!",
        mateHint = "Pista: sigue la flecha ⬆️",
        film = listOf("Tres corazones, tres intentos", "Un error cuesta un corazón. Piensa ⏳", "Se acabaron los corazones: aquí está la flecha", "Una jugada por la flecha: ¡resuelto!"),
        rows = listOf("Sin errores", "Un error", "Dos errores", "Con las flechas"),
        next = "Siguiente", back = "Atrás", skip = "Saltar", start = "¡Empezar!", again = "Otra vez",
    ),
    "id" to TutWords(
        title = "Cara belajar",
        hello = "Halo, {name}! Aku Kucing Pintar Catur. Aku akan mengajarimu catur lewat soal. Sekarang aku tunjukkan cara kerja semuanya di sini.",
        move = "Pertama — cara melangkah. Ketuk kuda 🐴, lalu petak tujuannya. Kamu juga bisa menyeretnya dengan jari. Jalankan kudanya — lalu kita lanjut!",
        mate = "Dalam soal, lawan selalu jalan duluan — lihat! Sekarang giliranmu: skakmat dalam satu langkah.",
        tries = "Setiap soal memberimu tiga hati ❤️❤️❤️. Salah — satu hati hilang, dan papan menjadi abu-abu sebentar: pikirkan ⏳. Kalau hati habis, muncul panah hijau: jalankan sesuai panah. Lihat caranya:",
        stars = "Dan ini bintang untuk satu soal:",
        account = null,
        done = "Itu saja! Kita mulai?",
        moveOk = "Hebat! Begitulah semua bidak melangkah. Ketuk «Berikutnya».", moveWrong = "Itu raja. Kita perlu kuda 🐴",
        mateOk = "Skakmat! Begitulah soal dipecahkan 🎉 Ketuk «Berikutnya».", mateWrong = "Bukan yang itu. Coba lagi!",
        mateHint = "Petunjuk: ikuti panahnya ⬆️",
        film = listOf("Tiga hati — tiga percobaan", "Salah — satu hati hilang. Pikirkan ⏳", "Hati habis — ini panahnya", "Langkah sesuai panah — terpecahkan!"),
        rows = listOf("Tanpa kesalahan", "Satu kesalahan", "Dua kesalahan", "Dengan panah"),
        next = "Berikutnya", back = "Kembali", skip = "Lewati", start = "Mulai!", again = "Sekali lagi",
    ),
)

private val GROWN_UP = mapOf(
    "ru" to TutWords(
        title = "Как здесь заниматься",
        hello = "Здравствуйте, {name}. Это тренажёр шахматных задач. Коротко покажу, как всё устроено.",
        move = "Ход: нажмите на фигуру, затем на клетку — или перетащите фигуру. Сделайте ход конём, чтобы продолжить.",
        mate = "Задача всегда начинается с хода соперника. Ваша цель — сильнейший ответ. Здесь — мат в один ход.",
        tries = "На задачу три попытки. После ошибки — короткая пауза на размышление. Попытки кончились — решение покажет стрелка, по ней задачу можно довести до конца.",
        stars = "Очки за задачу — в таблице. Урок — {goal} очков; рейтинг растёт с решёнными задачами, по нему подбирается уровень задач (его можно задать и вручную — в настройках игрока).",
        account = "Игроков может быть несколько — нажмите на имя вверху. Там же вход через Google: прогресс сохраняется в аккаунте, тот же аккаунт работает на сайте wisecatchess.com.",
        done = "Готово. Начнём?",
        moveOk = "Верно. Так ходят все фигуры.", moveWrong = "Это король — сделайте ход конём.",
        mateOk = "Мат. Так решаются задачи.", mateWrong = "Не то. Попробуйте ещё.",
        mateHint = "Подсказка — стрелка.",
        film = listOf("Три попытки", "Ошибка — минус попытка и пауза", "Попытки кончились — стрелка", "Ход по стрелке — решено"),
        rows = listOf("Без ошибок · 2 очка", "Одна ошибка · 1 очко", "Две ошибки · 1 очко", "По стрелкам · 0"),
        next = "Дальше", back = "Назад", skip = "Пропустить", start = "Начать", again = "Повторить",
    ),
    "kk" to TutWords(
        title = "Мұнда қалай оқу керек",
        hello = "Сәлеметсіз бе, {name}. Бұл — шахмат есептерінің жаттықтырғышы. Бәрі қалай істейтінін қысқаша көрсетейін.",
        move = "Жүріс: фигураны, сосын торды басыңыз — немесе фигураны сүйреп апарыңыз. Жалғастыру үшін атпен жүріңіз.",
        mate = "Есеп әрқашан қарсыластың жүрісінен басталады. Сіздің мақсатыңыз — ең күшті жауап. Мұнда — бір жүрісте мат.",
        tries = "Әр есепке үш мүмкіндік. Қатеден кейін — ойлануға қысқа үзіліс. Мүмкіндіктер біткенде, шешімді жебе көрсетеді — оның бойымен есепті соңына дейін жеткізуге болады.",
        stars = "Есеп үшін ұпайлар — кестеде. Сабақ — {goal} ұпай; рейтинг шешілген есептермен өседі, есептердің деңгейі соған қарай таңдалады (оны ойыншы баптауларында қолмен де қоюға болады).",
        account = "Ойыншылар бірнешеу болуы мүмкін — жоғарыдағы атты басыңыз. Сол жерде Google арқылы кіру бар: нәтижелер аккаунтта сақталады, сол аккаунт wisecatchess.com сайтында да жұмыс істейді.",
        done = "Дайын. Бастаймыз ба?",
        moveOk = "Дұрыс. Барлық фигуралар осылай жүреді.", moveWrong = "Бұл — патша. Атпен жүріңіз.",
        mateOk = "Мат. Есептер осылай шешіледі.", mateWrong = "Бұл емес. Тағы байқап көріңіз.",
        mateHint = "Кеңес — жебе.",
        film = listOf("Үш мүмкіндік", "Қате — бір мүмкіндік кетеді, үзіліс", "Мүмкіндіктер бітті — жебе", "Жебе бойынша жүріс — шешілді"),
        rows = listOf("Қатесіз · 2 ұпай", "Бір қате · 1 ұпай", "Екі қате · 1 ұпай", "Жебелер бойынша · 0"),
        next = "Әрі қарай", back = "Артқа", skip = "Өткізу", start = "Бастау", again = "Қайталау",
    ),
    "uz" to TutWords(
        title = "Bu yerda qanday shugʻullanish",
        hello = "Assalomu alaykum, {name}. Bu — shaxmat masalalari trenajyori. Hammasi qanday ishlashini qisqacha koʻrsataman.",
        move = "Yurish: donani, keyin katakni bosing — yoki donani sudrab olib boring. Davom etish uchun ot bilan yuring.",
        mate = "Masala doim raqibning yurishidan boshlanadi. Maqsadingiz — eng kuchli javob. Bu yerda — bir yurishda mat.",
        tries = "Har bir masalaga uchta urinish. Xatodan keyin — oʻylash uchun qisqa tanaffus. Urinishlar tugasa, yechimni strelka koʻrsatadi — u boʻyicha masalani oxirigacha yetkazish mumkin.",
        stars = "Masala uchun ballar — jadvalda. Dars — {goal} ball; reyting yechilgan masalalar bilan oshadi va masalalar darajasi shunga qarab tanlanadi (uni oʻyinchi sozlamalarida qoʻlda ham belgilash mumkin).",
        account = "Oʻyinchilar bir nechta boʻlishi mumkin — yuqoridagi ismni bosing. Oʻsha yerda Google orqali kirish bor: natijalar akkauntda saqlanadi, xuddi shu akkaunt wisecatchess.com saytida ham ishlaydi.",
        done = "Tayyor. Boshlaymizmi?",
        moveOk = "Toʻgʻri. Barcha donalar shunday yuradi.", moveWrong = "Bu — shoh. Ot bilan yuring.",
        mateOk = "Mat. Masalalar shunday yechiladi.", mateWrong = "Bu emas. Yana urinib koʻring.",
        mateHint = "Maslahat — strelka.",
        film = listOf("Uchta urinish", "Xato — bitta urinish ketdi, tanaffus", "Urinishlar tugadi — strelka", "Strelka boʻyicha yurish — yechildi"),
        rows = listOf("Xatosiz · 2 ball", "Bitta xato · 1 ball", "Ikkita xato · 1 ball", "Strelkalar boʻyicha · 0"),
        next = "Keyingisi", back = "Orqaga", skip = "Oʻtkazib yuborish", start = "Boshlash", again = "Takrorlash",
    ),
    "en" to TutWords(
        title = "How it works here",
        hello = "Hello, {name}. This is a chess puzzle trainer. Let me briefly show how everything works.",
        move = "A move: tap a piece, then a square — or drag the piece. Make a knight move to go on.",
        mate = "A puzzle always starts with the opponent's move. Your aim is the strongest reply. Here it is mate in one.",
        tries = "Each puzzle gives three tries. After a mistake — a short pause to think. Out of tries — an arrow shows the solution, and you can finish the puzzle along it.",
        stars = "The points for a puzzle are in the table. A lesson is {goal} points; the rating grows with the puzzles solved, and the puzzles' level follows it (you can also set the level by hand in the player's settings).",
        account = "There can be several players — tap the name at the top. Signing in with Google is there too: the progress is kept in the account, and the same account works on wisecatchess.com.",
        done = "Ready. Shall we start?",
        moveOk = "Correct. That is how all the pieces move.", moveWrong = "That is the king — make a knight move.",
        mateOk = "Mate. That is how puzzles are solved.", mateWrong = "Not that one. Try again.",
        mateHint = "Hint — the arrow.",
        film = listOf("Three tries", "A mistake — one try less, and a pause", "Out of tries — the arrow", "A move along the arrow — solved"),
        rows = listOf("No mistakes · 2 points", "One mistake · 1 point", "Two mistakes · 1 point", "By the arrows · 0"),
        next = "Next", back = "Back", skip = "Skip", start = "Start", again = "Repeat",
    ),
    "el" to TutWords(
        title = "Πώς λειτουργεί",
        hello = "Καλώς ήρθατε, {name}. Αυτός είναι ένας προπονητής σκακιστικών γρίφων. Θα σας δείξω σύντομα πώς λειτουργούν όλα.",
        move = "Κίνηση: πατήστε ένα κομμάτι και μετά ένα τετράγωνο — ή σύρετε το κομμάτι. Κάντε μια κίνηση με τον ίππο για να συνεχίσετε.",
        mate = "Ο γρίφος ξεκινά πάντα με την κίνηση του αντιπάλου. Ο στόχος σας είναι η ισχυρότερη απάντηση. Εδώ — ματ σε μία κίνηση.",
        tries = "Για κάθε γρίφο έχετε τρεις προσπάθειες. Μετά από λάθος — μια σύντομη παύση για σκέψη. Αν τελειώσουν οι προσπάθειες, η λύση φαίνεται με βέλος και μπορείτε να ολοκληρώσετε τον γρίφο με αυτό.",
        stars = "Οι πόντοι για έναν γρίφο είναι στον πίνακα. Ένα μάθημα είναι {goal} πόντοι· η βαθμολογία ανεβαίνει με τους λυμένους γρίφους και με βάση αυτήν επιλέγεται το επίπεδο των γρίφων (μπορείτε να το ορίσετε και χειροκίνητα στις ρυθμίσεις του παίκτη).",
        account = "Οι παίκτες μπορεί να είναι πολλοί — πατήστε το όνομα επάνω. Εκεί υπάρχει και η σύνδεση με Google: η πρόοδος αποθηκεύεται στον λογαριασμό, και ο ίδιος λογαριασμός λειτουργεί στο wisecatchess.com.",
        done = "Έτοιμοι. Ξεκινάμε;",
        moveOk = "Σωστά. Έτσι κινούνται όλα τα κομμάτια.", moveWrong = "Αυτός είναι ο βασιλιάς — κάντε κίνηση με τον ίππο.",
        mateOk = "Ματ. Έτσι λύνονται οι γρίφοι.", mateWrong = "Όχι αυτή. Δοκιμάστε ξανά.",
        mateHint = "Βοήθεια — το βέλος.",
        film = listOf("Τρεις προσπάθειες", "Λάθος — μία προσπάθεια λιγότερη και παύση", "Τέλος οι προσπάθειες — το βέλος", "Κίνηση με το βέλος — λύθηκε"),
        rows = listOf("Χωρίς λάθη · 2 πόντοι", "Ένα λάθος · 1 πόντος", "Δύο λάθη · 1 πόντος", "Με τα βέλη · 0"),
        next = "Επόμενο", back = "Πίσω", skip = "Παράλειψη", start = "Ξεκινάμε", again = "Επανάληψη",
    ),
    "es" to TutWords(
        title = "Cómo funciona",
        hello = "Hola, {name}. Este es un entrenador de problemas de ajedrez. Le muestro en breve cómo funciona todo.",
        move = "Una jugada: toque una pieza y luego una casilla, o arrastre la pieza. Haga una jugada de caballo para continuar.",
        mate = "Un problema siempre empieza con la jugada del rival. Su objetivo es la respuesta más fuerte. Aquí, mate en una.",
        tries = "Cada problema tiene tres intentos. Después de un error, una pausa corta para pensar. Si se acaban los intentos, una flecha muestra la solución y puede terminar el problema siguiéndola.",
        stars = "Los puntos de un problema están en la tabla. Una lección son {goal} puntos; el rating sube con los problemas resueltos y el nivel de los problemas lo sigue (también puede fijar el nivel a mano en la configuración del jugador).",
        account = "Puede haber varios jugadores: toque el nombre arriba. Ahí también está el inicio de sesión con Google: el progreso se guarda en la cuenta, y la misma cuenta funciona en wisecatchess.com.",
        done = "Listo. ¿Empezamos?",
        moveOk = "Correcto. Así se mueven todas las piezas.", moveWrong = "Ese es el rey: haga una jugada de caballo.",
        mateOk = "Mate. Así se resuelven los problemas.", mateWrong = "No es esa. Intente otra vez.",
        mateHint = "Pista: la flecha.",
        film = listOf("Tres intentos", "Un error: un intento menos y una pausa", "Sin intentos: la flecha", "Una jugada por la flecha: resuelto"),
        rows = listOf("Sin errores · 2 puntos", "Un error · 1 punto", "Dos errores · 1 punto", "Con las flechas · 0"),
        next = "Siguiente", back = "Atrás", skip = "Saltar", start = "Empezar", again = "Repetir",
    ),
    "id" to TutWords(
        title = "Cara kerjanya",
        hello = "Halo, {name}. Ini adalah pelatih soal catur. Saya tunjukkan singkat cara kerja semuanya.",
        move = "Langkah: ketuk bidak, lalu petak — atau seret bidaknya. Jalankan kuda untuk melanjutkan.",
        mate = "Soal selalu dimulai dengan langkah lawan. Tujuan Anda adalah jawaban terkuat. Di sini — skakmat dalam satu langkah.",
        tries = "Setiap soal punya tiga percobaan. Setelah salah — jeda singkat untuk berpikir. Kalau percobaan habis, panah menunjukkan solusinya dan soal bisa diselesaikan dengan mengikutinya.",
        stars = "Poin untuk satu soal ada di tabel. Satu pelajaran bernilai {goal} poin; rating naik dengan soal yang dipecahkan, dan tingkat soal mengikutinya (tingkatnya juga bisa diatur manual di pengaturan pemain).",
        account = "Pemain bisa lebih dari satu — ketuk nama di atas. Di sana juga ada masuk dengan Google: kemajuan disimpan di akun, dan akun yang sama berlaku di wisecatchess.com.",
        done = "Siap. Kita mulai?",
        moveOk = "Benar. Begitulah semua bidak melangkah.", moveWrong = "Itu raja — jalankan kuda.",
        mateOk = "Skakmat. Begitulah soal dipecahkan.", mateWrong = "Bukan itu. Coba lagi.",
        mateHint = "Petunjuk — panah.",
        film = listOf("Tiga percobaan", "Salah — satu percobaan berkurang, lalu jeda", "Percobaan habis — panah", "Langkah sesuai panah — terpecahkan"),
        rows = listOf("Tanpa kesalahan · 2 poin", "Satu kesalahan · 1 poin", "Dua kesalahan · 1 poin", "Dengan panah · 0"),
        next = "Berikutnya", back = "Kembali", skip = "Lewati", start = "Mulai", again = "Ulangi",
    ),
)

/** The walkthrough's words for this build and language (English where a language has none, then Russian). */
private fun tutWords(lang: String): TutWords {
    val m = if (Edition.adult) GROWN_UP else KIDS
    return m[lang] ?: m["en"] ?: m.getValue("ru")
}

/** The walkthrough's name in this build and language (❓ on the shelf). */
fun tutorialTitle(lang: String): String = tutWords(lang).title

/** The position after the opponent's move in the «first puzzle» and in the film: Ra8 is mate. */
private const val MATE_FEN = "6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1"

/** The «move the knight» board: the white king and knight, the black king; any move of the knight is right. */
private class KnightTry {
    var position by mutableStateOf(Chess.parseFEN("4k3/8/8/8/8/8/8/4K1N1 w - - 0 1"))
    var last by mutableStateOf<Move?>(null)
    var done by mutableStateOf(false)
    val tap = TapMove()

    fun onTap(sq: Int, t: TutWords, say: (String) -> Unit) {
        if (done) return
        val m = tap.tap(position, 'w', sq) ?: return
        play(m, t, say)
    }

    fun onPromo(m: Move?, t: TutWords, say: (String) -> Unit) { tap.picked(m)?.let { play(it, t, say) } }

    private fun play(m: Move, t: TutWords, say: (String) -> Unit) {
        if (m.piece.uppercaseChar() == 'N') {
            position = Chess.make(position, m); last = m; done = true
            say(t.moveOk); Fx.good()
        } else {
            tap.reject(m); say(t.moveWrong); Fx.bad()
        }
    }
}

/** The «first puzzle» board: Black's king steps to g8 (the opponent's move, as in every puzzle), then Ra8 is mate;
 *  any mate counts. A wrong move is shaken off; after the second — or after 15 s without a move — the arrow. */
private class MateTry {
    var position by mutableStateOf(Chess.parseFEN("7k/5ppp/8/8/8/8/5PPP/R5K1 b - - 0 1"))
    var last by mutableStateOf<Move?>(null)
    var arrow by mutableStateOf<Move?>(null)
    var ready by mutableStateOf(false)            // the opponent has moved: the child's turn
    var done by mutableStateOf(false)
    private var wrong = 0
    val tap = TapMove()

    /** The opponent's move; then, if nothing happens for a while, the arrow. */
    suspend fun run(t: TutWords, say: (String) -> Unit) {
        if (!ready) {
            delay(900)
            val m = Chess.findMove(position, "h8g8") ?: return
            position = Chess.make(position, m); last = m; ready = true
        }
        delay(15_000)
        if (!done && arrow == null) showArrow(t, say)
    }

    private fun showArrow(t: TutWords, say: (String) -> Unit) { arrow = Chess.findMove(position, "a1a8"); say(t.mateHint) }

    fun onTap(sq: Int, t: TutWords, say: (String) -> Unit) {
        if (!ready || done) return
        val m = tap.tap(position, 'w', sq) ?: return
        play(m, t, say)
    }

    fun onPromo(m: Move?, t: TutWords, say: (String) -> Unit) { tap.picked(m)?.let { play(it, t, say) } }

    private fun play(m: Move, t: TutWords, say: (String) -> Unit) {
        val after = Chess.make(position, m)
        if (Chess.status(after) == Status.MATE) {
            position = after; last = m; arrow = null; done = true
            say(t.mateOk); Fx.win(); Fx.confetti(60); Fx.vibrate(40)
        } else {
            tap.reject(m); wrong++; Fx.bad(); Fx.vibrate(90)
            if (wrong >= 2) showArrow(t, say) else say(t.mateWrong)
        }
    }
}

/**
 * The walkthrough's screen: the title and «Skip», the dots of the pages, the Cat's words, the page's picture (a board,
 * the film, the table, the Cat), «Back» / «Next» («Start!» on the last page; on the boards «Next» waits for the move).
 * Upright — one column; lying — the picture on the left, the rest on the right. The phone's Back — the page before
 * (on the first — done, as «Skip»). onDone — seen (Tutorial.markSeen is the caller's).
 */
@Composable
fun TutorialScreen(player: Player, onLang: (String) -> Unit, onDone: () -> Unit) {
    val w = LocalWords.current
    val t = remember(w.lang) { tutWords(w.lang) }
    val pages = remember(t) { Page.entries.filter { it != Page.ACCOUNT || t.account != null } }
    val last = pages.size - 1
    var step by remember { mutableStateOf(0) }
    var said by remember { mutableStateOf<String?>(null) }       // the Cat's answer to a move on this page
    val knight = remember { KnightTry() }
    val mate = remember { MateTry() }
    val page = pages[step.coerceIn(0, last)]
    val say: (String) -> Unit = { said = it }
    BackHandler { if (step > 0) { step--; said = null } else onDone() }
    LaunchedEffect(page) { if (page == Page.MATE && !mate.done) mate.run(t, say) }
    val text = said ?: when (page) {
        Page.HELLO -> t.hello; Page.MOVE -> t.move; Page.MATE -> t.mate; Page.TRIES -> t.tries
        Page.STARS -> t.stars; Page.ACCOUNT -> t.account ?: ""; Page.DONE -> t.done
    }.replace("{name}", player.name).replace("{goal}", Config.LESSON_GOAL.toString())
    // the boards wait for their move
    val canGo = when (page) { Page.MOVE -> knight.done; Page.MATE -> mate.done; else -> true }

    BoxWithConstraints(Modifier.fillMaxSize()) {
        val lying = maxWidth > maxHeight && maxWidth >= 600.dp
        val bigCat = page == Page.HELLO || page == Page.DONE

        // the title, the pages, the language (the first page)
        val head: @Composable ColumnScope.() -> Unit = {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Text(t.title, color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 22.sp, modifier = Modifier.weight(1f))
                if (step < last) Text(t.skip, color = Muted, fontWeight = FontWeight.Bold, fontSize = 15.sp,
                    modifier = Modifier.clip(CircleShape).clickable(onClick = onDone).padding(horizontal = 10.dp, vertical = 6.dp))
            }
            // the pages: done — filled, this one — wider
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                for (i in 0..last) Box(
                    Modifier.size(if (i == step) 22.dp else 10.dp, 10.dp).clip(CircleShape).background(if (i <= step) Sun else Grey),
                )
            }
            // the first page: the language first (the player's — the whole app follows it)
            // more than three languages: three in a row, the flag above the name (as in the player's form)
            val many = Edition.langs.size > 3
            if (page == Page.HELLO && Edition.langs.size > 1) Segments(
                Edition.langs.map { it to "${Edition.flags[it] ?: ""}${if (many) "\n" else " "}${Edition.names[it] ?: it}" }, w.lang,
                columns = if (many) 3 else Edition.langs.size,
            ) { if (it != w.lang) onLang(it) }
        }
        // the Cat's words: beside the big Cat (or lying) — a card; by a board — the Cat with his bubble
        val talk: @Composable ColumnScope.() -> Unit = {
            if (bigCat || lying) Text(text, color = Ink, fontSize = 18.sp, fontWeight = if (Edition.adult) FontWeight.Normal else FontWeight.Bold,
                lineHeight = 25.sp, modifier = Modifier.fillMaxWidth().chunky(Paper, radius = 22.dp).padding(16.dp))
            else CatSays(text, minHeight = 64.dp)
        }
        val buttons: @Composable ColumnScope.() -> Unit = {
            Row(Modifier.fillMaxWidth().padding(top = 4.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                if (step > 0) ChunkyButton(onClick = { step--; said = null }, bg = Paper, modifier = Modifier.weight(1f)) {
                    Text(t.back, color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 17.sp)
                }
                ChunkyButton(onClick = { if (step < last) { step++; said = null } else onDone() }, enabled = canGo, modifier = Modifier.weight(1f)) {
                    Text(if (step < last) t.next else t.start, color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 17.sp)
                }
            }
        }
        // the picture of the page, `size` big
        val picture: @Composable (Dp) -> Unit = { size ->
            when (page) {
                Page.HELLO, Page.DONE -> CatImage(minOf(size, if (Edition.adult) 140.dp else 170.dp))
                Page.MOVE -> Box(Modifier.size(size)) {
                    Board(
                        position = knight.position, flip = false, selected = knight.tap.selected,
                        targets = knight.tap.targets(knight.position, !knight.done), lastMove = knight.last,
                        arrow = null, arrowColor = ArrowGreen, dimmed = false,
                        onTap = { sq -> knight.onTap(sq, t, say) },
                        mover = if (knight.done) null else 'w',
                        promo = knight.tap.promo, onPromo = { m -> knight.onPromo(m, t, say) },
                        rejected = knight.tap.rejected,
                    )
                }
                Page.MATE -> Box(Modifier.size(size)) {
                    Board(
                        position = mate.position, flip = false, selected = mate.tap.selected,
                        targets = mate.tap.targets(mate.position, mate.ready && !mate.done), lastMove = mate.last,
                        arrow = mate.arrow, arrowColor = ArrowGreen, dimmed = false,
                        onTap = { sq -> mate.onTap(sq, t, say) },
                        mover = if (mate.ready && !mate.done) 'w' else null,
                        promo = mate.tap.promo, onPromo = { m -> mate.onPromo(m, t, say) },
                        rejected = mate.tap.rejected,
                    )
                }
                Page.TRIES -> TriesFilm(t, size)
                Page.STARS -> StarsTable(t)
                Page.ACCOUNT -> AccountHint(player, w)
            }
        }

        if (lying) {
            // lying: the picture on the left (as big as the height allows), the words and the buttons on the right
            val pad = if (maxHeight < 520.dp) 10.dp else 16.dp
            val pic = minOf(maxHeight - pad * 2 - (if (page == Page.TRIES) 160.dp else 0.dp), (maxWidth - 32.dp) * 0.5f)
            Row(Modifier.fillMaxSize().padding(horizontal = pageSide(maxWidth, 1060.dp), vertical = pad), horizontalArrangement = Arrangement.spacedBy(24.dp)) {
                Column(Modifier.weight(1f).fillMaxHeight().verticalScroll(rememberScrollState()),
                    horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) { picture(pic) }
                Column(Modifier.weight(1f).fillMaxHeight().verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    head(); talk(); buttons()
                }
            }
        } else {
            val side = pageSide(maxWidth)
            // the board: as wide as the page, at most 380 dp, and leaving room for the words and the buttons
            val bs = maxOf(200.dp, minOf(maxWidth - side * 2, 380.dp, maxHeight - 330.dp))
            Column(
                Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = side, vertical = 16.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                head()
                if (bigCat) { picture(bs); talk() } else { talk(); picture(bs) }
                buttons()
            }
        }
    }
}

/**
 * The hearts, as a little film on a real board: three hearts; a wrong move (the piece shakes, the square flashes red) —
 * a heart less, the board grey with the hourglass; again; the last heart — the green arrow, and the move along it:
 * solved. Each step with its caption under the board. Silent. It plays ONCE and stops on «solved» (round and round
 * it looked stuck — the owner, 22.12.2026); then «↻ Once more» under it (its place is kept while it plays — nothing jumps).
 */
@Composable
private fun TriesFilm(t: TutWords, size: Dp) {
    val start = remember { Chess.parseFEN(MATE_FEN) }
    var position by remember { mutableStateOf(start) }
    var last by remember { mutableStateOf<Move?>(null) }
    var hearts by remember { mutableStateOf(3) }
    var caption by remember { mutableStateOf(0) }
    var rejected by remember { mutableStateOf<Rejected?>(null) }
    var pause by remember { mutableStateOf<Pause?>(null) }
    var arrow by remember { mutableStateOf<Move?>(null) }
    var round by remember { mutableStateOf(0) }          // «↻ Once more» — the film again
    var playing by remember { mutableStateOf(true) }
    LaunchedEffect(round) {
        val wrongs = listOf("a1a5", "g2g3", "a1c1").mapNotNull { Chess.findMove(start, it) }
        val right = Chess.findMove(start, "a1a8")
        playing = true
        position = start; last = null; hearts = 3; caption = 0; arrow = null; pause = null; rejected = null
        delay(1800)
        for ((i, m) in wrongs.withIndex()) {
            rejected = Rejected(m); hearts = 2 - i
            if (i < 2) {
                caption = 1; delay(500)
                pause = Pause(2000); delay(2000); pause = null; delay(500)
            } else {
                caption = 2; delay(600); arrow = right; delay(1800)
            }
        }
        arrow = null
        if (right != null) { position = Chess.make(start, right); last = right }
        caption = 3
        delay(800)
        playing = false
    }
    Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(10.dp)) {
        // the hearts, as in the lesson's bar
        Text((0 until 3).joinToString(" ") { if (it < hearts) "❤️" else "🤍" }, fontSize = 30.sp)
        Box(Modifier.size(size)) {
            Board(
                position = position, flip = false, selected = null, targets = emptySet(), lastMove = last,
                arrow = arrow, arrowColor = ArrowGreen, dimmed = pause != null, onTap = {},
                rejected = rejected, pause = pause, sounds = false,
            )
        }
        Text(t.film[caption.coerceIn(0, t.film.size - 1)], color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 17.sp, textAlign = TextAlign.Center,
            modifier = Modifier.width(size).chunky(if (caption == 3) Meadow.copy(alpha = 0.35f) else SunSoft, radius = 16.dp, shadow = 3.dp)
                .padding(horizontal = 12.dp, vertical = 10.dp))
        // the film once more: its place is there all along (invisible while it plays), so nothing below moves
        Text("↻ ${t.again}", color = Ink, fontWeight = FontWeight.Bold, fontSize = 15.sp,
            modifier = Modifier.alpha(if (playing) 0f else 1f).clip(CircleShape)
                .clickable(enabled = !playing) { round++ }.padding(horizontal = 12.dp, vertical = 6.dp))
    }
}

/** The stars (points) for a puzzle, as a table: the hearts left → the stars. By the arrows — the hearts spent and the
 *  green arrow: no stars. */
@Composable
private fun StarsTable(t: TutWords) {
    val rows = listOf(
        Triple("❤️❤️❤️", false, 2),
        Triple("❤️❤️🤍", false, 1),
        Triple("❤️🤍🤍", false, 1),
        Triple("🤍🤍🤍", true, 0),
    )
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        rows.forEachIndexed { i, (hearts, byArrow, stars) ->
            Row(
                Modifier.fillMaxWidth().chunky(Paper, radius = 18.dp, shadow = 3.dp).padding(horizontal = 12.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(hearts, fontSize = 20.sp)
                    if (byArrow) { Box(Modifier.width(6.dp)); GreenArrow(Modifier.size(34.dp, 20.dp)) }
                }
                Text(t.rows[i], color = Ink, fontWeight = FontWeight.Bold, fontSize = 15.sp, modifier = Modifier.weight(1f))
                Text(if (stars > 0) "⭐".repeat(stars) else "☆☆", fontSize = 22.sp, color = if (stars > 0) Ink else Muted)
            }
        }
    }
}

/** A small green arrow, as on the board (the same colour and outline): «by the arrows». */
@Composable
private fun GreenArrow(modifier: Modifier) {
    Canvas(modifier) {
        val h = size.height; val w = size.width
        val path = Path().apply {
            moveTo(0f, h * 0.36f); lineTo(w * 0.6f, h * 0.36f); lineTo(w * 0.6f, h * 0.08f); lineTo(w, h * 0.5f)
            lineTo(w * 0.6f, h * 0.92f); lineTo(w * 0.6f, h * 0.64f); lineTo(0f, h * 0.64f); close()
        }
        drawPath(path, ArrowGreen)
        if (!Edition.adult) drawPath(path, Ink, style = androidx.compose.ui.graphics.drawscope.Stroke(width = 2.dp.toPx()))
    }
}

/** Where the players and the account are: the player's chip as on the shelf, a hand pointing at it, and what's
 *  behind it — the players and «Sign in with Google». Nothing here is tapped. */
@Composable
private fun AccountHint(player: Player, w: Words) {
    Column(Modifier.fillMaxWidth().chunky(Paper2, radius = 22.dp).padding(16.dp), horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            PlayerChip(player, onClick = {})
            Text("👈", fontSize = 30.sp)
        }
        Text("⬇", fontSize = 26.sp, color = Muted)
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
            Text("👨‍👩‍👧", fontSize = 30.sp)
            Text("+", fontSize = 22.sp, color = Muted, fontWeight = FontWeight.Bold)
            Text(w.app("accSignIn"), color = Ink, fontWeight = FontWeight.Bold, fontSize = 15.sp,
                modifier = Modifier.chunky(Paper, radius = 14.dp, shadow = 3.dp).padding(horizontal = 12.dp, vertical = 8.dp))
        }
    }
}
