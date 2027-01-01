package app.ladaniwa.kadr

import java.util.Locale
import java.util.concurrent.atomic.AtomicLong
import kotlin.math.abs

/** The native UI receives display text and a short-lived receipt, never a URI or format ID. */
internal data class PlayerTrackChoice(
    val id:String, val label:String, val detail:String?, val selected:Boolean, val enabled:Boolean=true
)
internal data class PlayerTrackSnapshot(
    val audio:List<PlayerTrackChoice> = emptyList(),
    val subtitles:List<PlayerTrackChoice> = emptyList(),
    val quality:List<PlayerTrackChoice> = emptyList()
)

internal object PlayerSpeed {
    val choices:List<Float> = listOf(.5f,.75f,1f,1.25f,1.5f,1.75f,2f)
    fun accepts(speed:Float)=speed in choices
}

internal enum class TrackRole(val ru:String,val en:String) {
    MAIN("Основная","Main"), ALTERNATE("Альтернативная","Alternate"),
    DUB("Дубляж","Dubbed"), TRANSLATED("Перевод","Translated"), COMMENTARY("Комментарий","Commentary"),
    DESCRIPTION("Описание изображения","Video description"), CAPTIONS("Субтитры с пояснениями","Captions"),
    SOUNDS("Описание звуков","Sound descriptions"), FORCED("Принудительные","Forced")
}

internal data class TrackDescription(
    val id:String, val label:String?, val language:String?, val roles:List<TrackRole> = emptyList(),
    val channels:Int=0, val selected:Boolean=false
)

private val spaces=Regex("\\s+")
private val privateLocator=Regex("""(?i)(?:[a-z][a-z0-9+.-]*://|(?:content|file|https?|data|android\.resource):|(?:^|\s)(?:/\S|[a-z]:[\\/]|\\\\))""")
private val tag=Regex("""[a-zA-Z]{2,3}(?:[-_][a-zA-Z0-9]{1,8}){0,4}""")
private val ruLocale=Locale.forLanguageTag("ru")
// ISO-639-2 aliases commonly supplied by older containers. Most tags have
// already been normalized by Media3; the platform supplies the localized names.
private val oldCodes=mapOf("rus" to "ru","eng" to "en","kaz" to "kk","ukr" to "uk","deu" to "de",
    "ger" to "de","fra" to "fr","fre" to "fr","zho" to "zh","chi" to "zh","jpn" to "ja",
    "spa" to "es","por" to "pt","ita" to "it","kor" to "ko","nld" to "nl","dut" to "nl")

internal fun safeTrackLabel(raw:String?):String? {
    if(raw==null || raw.length>256 || raw.isBlank()) return null
    val clean=raw.filter { Character.getType(it)!=Character.FORMAT.toInt() && (!it.isISOControl() || it.isWhitespace()) }
        .replace(spaces," ").trim()
    if(clean.isEmpty() || privateLocator.containsMatchIn(clean)) return null
    val end=clean.offsetByCodePoints(0,minOf(clean.codePointCount(0,clean.length),72))
    return clean.substring(0,end).trimEnd()
}

private fun languageName(raw:String?, target:Locale):String? {
    if(raw==null || !tag.matches(raw)) return null
    val parts=raw.lowercase(Locale.ROOT).replace('_','-').split('-')
    if(parts[0] in listOf("und","zxx","mis","mul")) return null
    val locale=Locale.forLanguageTag((listOf(oldCodes[parts[0]] ?: parts[0])+parts.drop(1)).joinToString("-"))
    if(locale.language.isEmpty() || locale.getDisplayLanguage(target).equals(locale.language,true)) return null
    // A private-use extension is not a public track description. Preserve semantic script/region only.
    val display=Locale.Builder().setLanguage(locale.language).setScript(locale.script).setRegion(locale.country)
        .build().getDisplayName(target)
    return display.replaceFirstChar { it.titlecase(target) }
}

private fun channelText(n:Int,ru:Boolean):String?=when(n) {
    1 -> if(ru) "Моно" else "Mono"
    2 -> if(ru) "Стерео" else "Stereo"
    in 3..64 -> if(!ru) "$n channels" else when {
        n%100 in 11..14 -> "$n каналов"
        n%10==1 -> "$n канал"
        n%10 in 2..4 -> "$n канала"
        else -> "$n каналов"
    }
    else -> null
}

internal fun describeTracks(input:List<TrackDescription>,russian:Boolean,text:Boolean):List<PlayerTrackChoice> {
    val locale=if(russian) ruLocale else Locale.ENGLISH
    val fallback=if(text) (if(russian) "Субтитры" else "Subtitles") else (if(russian) "Аудиодорожка" else "Audio track")
    val rows=input.map { track ->
        val label=safeTrackLabel(track.label)
        val language=languageName(track.language,locale)
        val title=label ?: language ?: fallback
        val details=buildList {
            if(language!=null && !title.equals(language,true)) add(language)
            for(role in track.roles) add(if(russian) role.ru else role.en)
            if(!text) channelText(track.channels,russian)?.let(::add)
        }.filterNot { it.equals(title,true) }.distinct()
        PlayerTrackChoice(track.id,title,details.joinToString(" · ").ifEmpty { null },track.selected)
    }
    // Number only rows that otherwise announce the exact same information.
    fun key(row:PlayerTrackChoice)=row.label.lowercase(locale) to row.detail?.lowercase(locale)
    val counts=rows.groupingBy(::key).eachCount()
    val seen=mutableMapOf<Pair<String,String?>,Int>()
    val reserved=counts.keys.toMutableSet()
    return rows.map { row ->
        val k=key(row)
        if(counts[k]==1) row else {
            var n=seen[k] ?: 0
            var named:PlayerTrackChoice
            do { n++; named=row.copy(label="${row.label} $n") } while(!reserved.add(key(named)))
            seen[k]=n
            named
        }
    }
}

/** Identity, not value equality: two successive media/groups can have identical descriptions. */
internal class TrackEpoch(
    private val owner:Long, private val decoder:Any, private val item:Any?, private val tracks:Any,
    private val commands:Int, private val metadata:Any?=null
) {
    fun same(other:TrackEpoch?)=other!=null && other.owner==owner && other.decoder===decoder &&
        other.item===item && other.tracks===tracks && other.commands==commands && other.metadata===metadata
}

internal class TrackTickets<T:Any> {
    private var scope:TrackEpoch?=null
    private val ids=mutableMapOf<T,String>()
    private val values=mutableMapOf<String,T>()
    fun bind(current:TrackEpoch):Boolean {
        if(current.same(scope)) return false
        scope=current; ids.clear(); values.clear()
        return true
    }
    fun token(action:T):String=ids.getOrPut(action) {
        // Global monotonic receipts cannot collide when Activity-local owner counters restart.
        val id="k"+next.incrementAndGet().toString(36)
        values[id]=action; id
    }
    fun resolve(current:TrackEpoch,id:String):T?=
        if(current.same(scope)) values[id] else null
    private companion object { val next=AtomicLong() }
}

/** Only advertise supported, dimensioned variants actually present in an eligible local/HLS source. */
internal fun videoLadder(eligible:Boolean,adaptive:Boolean,dimensions:List<Pair<Int,Int>>):Boolean {
    if(!eligible || !adaptive || dimensions.size<2 || dimensions.size!=dimensions.distinct().size ||
        dimensions.any { (w,h) -> w<=0 || h<=0 }) return false
    val (w,h)=dimensions.first()
    val aspect=w.toDouble()/h
    return dimensions.all { (width,height) -> abs(width.toDouble()/height/aspect-1.0)<.03 }
}
