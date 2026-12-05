package app.vio.tv

import org.json.JSONArray
import org.json.JSONObject

// Settings sent from a phone on the same Wi-Fi. Everything is checked here
// before it reaches the app's preferences.
object LocalSetup {
 data class Row(val id:String,val name:String,val category:String,val epgId:String,val streamPath:String)
 data class Setup(val key:String?,val server:String?,val portal:String?,val channels:List<Row>?)
 private val host=Regex("^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+(?::[0-9]{1,5})?$")
 private val id=Regex("^[a-f0-9]{8,40}$")
 private val path=Regex("^[A-Za-z0-9._~%/-]{1,300}$")
 fun validHost(value:String)=value.length<=253&&host.matches(value)
 fun parse(text:String):Setup{
  val o=try{JSONObject(text)}catch(_:Exception){throw IllegalArgumentException("Повреждённые данные")}
  if(o.optString("kind")!="vio-setup"||o.optInt("v")!=1)throw IllegalArgumentException("Это не настройка VIO")
  val key=o.optString("key").trim().ifEmpty{null}?.also{require(ProviderAccess.validKey(it)){"Ключ должен быть от 8 до 256 букв, цифр, _ или -"}}
  val server=o.optString("server").trim().lowercase().ifEmpty{null}?.also{require(validHost(it)){"Неверный адрес сервера"}}
  val portal=o.optString("portal").trim().ifEmpty{null}?.also{require(ProviderAccess.parsePortal(it)!=null){"Ссылка медиатеки должна быть вида portal::[key:…]http://…"}}
  val channels=if(o.has("channels")&&!o.isNull("channels")){
   val arr=o.getJSONArray("channels");require(arr.length() in 1..20000){"В плейлисте нет каналов"};require(server!=null){"Для плейлиста нужен сервер"}
   val seen=HashSet<String>()
   (0 until arr.length()).map{i->val r=arr.optJSONArray(i)?:throw IllegalArgumentException("Плейлист повреждён (строка ${i+1})")
    val rid=r.optString(0);val name=r.optString(1);val sp=r.optString(4)
    require(id.matches(rid)&&seen.add(rid)&&path.matches(sp)&&!sp.contains("..")){"Плейлист повреждён (строка ${i+1})"}
    Row(rid,name.take(120).ifEmpty{"Канал"},r.optString(2).take(60).ifEmpty{"Общие"},r.optString(3).take(60),sp)}
  }else null
  require(key!=null||server!=null||portal!=null||channels!=null){"Нечего сохранять"}
  return Setup(key,server,portal,channels)
 }
 fun toJson(rows:List<Row>):String=JSONArray().apply{rows.forEach{put(JSONArray().put(it.id).put(it.name).put(it.category).put(it.epgId).put(it.streamPath))}}.toString()
 fun fromJson(text:String):List<Row> {val arr=JSONArray(text);return (0 until arr.length()).map{val r=arr.getJSONArray(it);Row(r.getString(0),r.getString(1),r.getString(2),r.optString(3),r.getString(4))}.filter{id.matches(it.id)&&path.matches(it.streamPath)&&!it.streamPath.contains("..")}}
}
