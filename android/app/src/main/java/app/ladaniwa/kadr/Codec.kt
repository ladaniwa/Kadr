package app.ladaniwa.kadr

import com.google.gson.*
import com.google.gson.stream.JsonReader
import com.google.gson.stream.JsonToken
import java.io.StringReader
import java.net.URI

internal fun JsonObject.obj(key:String) = getAsJsonObject(key)
internal fun JsonObject.str(key:String) = get(key).asString
internal fun JsonObject.num(key:String) = get(key).asLong
internal fun json(vararg args: Pair<String, Any>) = JsonObject().apply {
    for ((k,v) in args) when(v) {
        is Number -> addProperty(k,v)
        is Boolean -> addProperty(k,v)
        is String -> addProperty(k,v)
        is JsonElement -> add(k,v)
        else -> error(k)
    }
}

// Do not use Gson's coercing getters until the complete shape has matched.
internal fun parse(text:String): JsonElement {
    require(text.length <= 4_000_000)
    val r = JsonReader(StringReader(text)).apply { strictness = Strictness.STRICT }
    fun read(depth:Int): JsonElement {
        require(depth <= 24)
        return when(r.peek()) {
            JsonToken.BEGIN_OBJECT -> JsonObject().apply {
                r.beginObject()
                while(r.hasNext()) {
                    val k = r.nextName()
                    require(!has(k))
                    add(k,read(depth+1))
                }
                r.endObject()
            }
            JsonToken.BEGIN_ARRAY -> JsonArray().apply {
                r.beginArray()
                while(r.hasNext()) add(read(depth+1))
                r.endArray()
            }
            JsonToken.STRING -> JsonPrimitive(r.nextString())
            JsonToken.NUMBER -> {
                val n = r.nextString().also { require(it.length <= 96) }.toBigDecimal()
                require(n.scale() in -320..340 && n.toDouble().isFinite())
                JsonPrimitive(n)
            }
            JsonToken.BOOLEAN -> JsonPrimitive(r.nextBoolean())
            JsonToken.NULL -> { r.nextNull(); JsonNull.INSTANCE }
            else -> error("invalid token")
        }
    }
    return read(0).also { require(r.peek()==JsonToken.END_DOCUMENT) }
}

internal class Codec(source:String) {
    private val schema = parse(source).asJsonObject
    private val patterns = mutableMapOf<String,Regex>()
    private fun matches(t:JsonElement,v:JsonElement):Boolean {
        val p = if(v.isJsonPrimitive) v.asJsonPrimitive else null
        if(t.isJsonPrimitive) return when(t.asString) {
            "bool" -> p?.isBoolean==true
            "null" -> v.isJsonNull
            else -> matches(schema.obj("types")[t.asString],v)
        }
        if(t.isJsonArray) {
            val a=t.asJsonArray
            return when(a[0].asString) {
                "int","num" -> p?.isNumber==true && p.asDouble.isFinite() &&
                    (a[0].asString=="num" || (p.asBigDecimal.stripTrailingZeros().scale()<=0 &&
                        kotlin.math.abs(p.asDouble)<=9007199254740991.0)) &&
                    p.asBigDecimal>=a[1].asBigDecimal && p.asBigDecimal<=a[2].asBigDecimal
                "str" -> p?.isString==true && p.asString.length in a[1].asInt..a[2].asInt
                "match" -> p?.isString==true && p.asString.length<=a[1].asInt &&
                    patterns.getOrPut(a[2].asString){Regex(a[2].asString)}.matches(p.asString)
                "one" -> (1 until a.size()).any { matches(a[it],v) }
                "enum" -> (1 until a.size()).any { i ->
                    if(p?.isNumber==true && a[i].isJsonPrimitive && a[i].asJsonPrimitive.isNumber)
                        p.asBigDecimal.compareTo(a[i].asBigDecimal)==0 else v==a[i]
                }
                "list" -> v.isJsonArray && v.asJsonArray.size() in a[1].asInt..a[2].asInt &&
                    v.asJsonArray.all { matches(a[3],it) }
                else -> false
            }
        }
        if(!v.isJsonObject) return false
        var count=0
        for((field,type) in t.asJsonObject.entrySet()) {
            val key=field.removePrefix("?")
            if(!v.asJsonObject.has(key)) {
                if(key==field) return false
            } else {
                if(!matches(type,v.asJsonObject[key])) return false
                count++
            }
        }
        return count==v.asJsonObject.size()
    }

    fun valid(direction:String,name:String,value:JsonElement):Boolean {
        val rule=schema.obj(direction)[name] ?: return false
        if(!matches(rule.asJsonObject["value"],value)) return false
        if(!value.isJsonObject) return true
        val v=value.asJsonObject
        if(v.has("capabilities")) {
            val caps=v.getAsJsonArray("capabilities").map { it.asString }
            if(caps.distinct()!=caps || !schema.getAsJsonArray("required").all { it.asString in caps }) return false
            if(name=="hello" && (("updates" in caps)!=v.has("releaseSuffix") ||
                ("localMedia" in caps)!=v.has("formats"))) return false
        }
        for(k in listOf("formats","rows")) if(v.has(k)) {
            val items=v.getAsJsonArray(k).map { if(k=="rows") it.asJsonObject.str("key") else it.asString }
            if(items.distinct()!=items) return false
        }
        fun same(url:String) = runCatching { URI(url).host==v.str("host") }.getOrDefault(false)
        if(v.has("url") && v.has("host") && (!v["url"].isJsonPrimitive || !same(v.str("url")))) return false
        if(v.has("choices") && !v.getAsJsonArray("choices").all { same(it.asJsonObject.str("url")) }) return false
        return v["action"]?.asString!="restore" || v["time"].asDouble<v["duration"].asDouble
    }

    fun inspect(m:JsonObject,caps:Set<String>):String {
        val version=m["v"] ?: return "version"
        if(!version.isJsonPrimitive || !version.asJsonPrimitive.isNumber ||
            version.asBigDecimal.compareTo(schema["version"].asBigDecimal)!=0) return "version"
        val event=m.has("type")
        val key=if(event) "type" else "op"
        val dir=if(event) "events" else "commands"
        val header=m.deepCopy()
        val field=header.remove(key) ?: return "schema"
        val value=header.remove("value") ?: return "schema"
        if(!field.isJsonPrimitive || !field.asJsonPrimitive.isString || !matches(schema["envelope"],header)) return "schema"
        val name=field.asString
        if(!valid(dir,name,value)) return "schema"
        val bound=event && schema.obj("bindings").getAsJsonArray("site").any { it.asString==name }
        if(bound!=m.has("webSession") || bound!=m.has("documentID")) return "schema"
        val rule=schema.obj(dir).obj(name)
        for(k in listOf("cap","also")) if(rule.has(k) && rule.str(k) !in caps) return "unsupported"
        if(rule.has("ifPresent")) for((k,c) in rule.obj("ifPresent").entrySet())
            if(value.isJsonObject && value.asJsonObject.has(k) && c.asString !in caps) return "unsupported"
        return ""
    }
}
