package app.vio.tv

import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

// Reads the newest VIO Android release from GitHub. Shared by the background
// check in MainActivity and by UpdateActivity, which downloads and verifies.
data class AvailableUpdate(val versionCode:Long,val versionName:String,val apkUrl:String,val sha256:String)
object UpdateFeed {
 const val INTERVAL_MS=6*60*60*1000L
 fun due(now:Long,lastCheck:Long)=lastCheck<=0||now-lastCheck>=INTERVAL_MS||now<lastCheck
 private fun connection(value:String,agent:String):HttpURLConnection{val c=URL(value).openConnection() as HttpURLConnection;c.connectTimeout=15000;c.readTimeout=30000;c.setRequestProperty("User-Agent",agent);return c}
 private fun json(value:String,agent:String):JSONObject{val c=connection(value,agent);try{check(c.responseCode==200){"HTTP ${c.responseCode}"};val bytes=java.io.ByteArrayOutputStream();c.inputStream.use{input->val buffer=ByteArray(8192);while(true){val n=input.read(buffer);if(n<0)break;check(bytes.size()+n<=1024*1024);bytes.write(buffer,0,n)}};return JSONObject(bytes.toString("UTF-8"))}finally{c.disconnect()}}
 // Returns the update only when it is newer than the installed version.
 fun newer(installedCode:Long,packageName:String,agent:String):AvailableUpdate?{
  val release=json(UpdatePolicy.LATEST,agent);check(!release.optBoolean("draft")&&!release.optBoolean("prerelease"));check(release.getString("tag_name").startsWith("android-v"))
  val assets=release.getJSONArray("assets")
  fun asset(name:String):String{for(i in 0 until assets.length()){val a=assets.getJSONObject(i);if(a.getString("name")==name)return a.getString("browser_download_url").also{check(UpdatePolicy.allowedAsset(it))}};error("Нет файла обновления")}
  val metadata=json(asset("android-update.json"),agent);val code=metadata.getLong("versionCode")
  if(code<=installedCode)return null
  val hash=metadata.getString("sha256");check(UpdatePolicy.validHash(hash));check(metadata.getString("applicationId")==packageName)
  return AvailableUpdate(code,metadata.optString("versionName",code.toString()),asset("VIO-TV.apk"),hash)
 }
}
