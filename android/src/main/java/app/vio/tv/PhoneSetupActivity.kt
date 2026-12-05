package app.vio.tv

import android.app.Activity
import android.graphics.Bitmap
import android.graphics.Color
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.Base64
import android.view.Gravity
import android.widget.Button
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import com.google.zxing.BarcodeFormat
import com.google.zxing.EncodeHintType
import com.google.zxing.qrcode.QRCodeWriter
import java.io.File
import java.security.SecureRandom

// "Настроить с телефона по Wi-Fi": a local page on the TV, reachable only from
// the home network, only while this screen is open and only with the token
// from the QR code. Opened from ConnectionActivity after the admin PIN.
class PhoneSetupActivity:Activity(){
 private val prefs by lazy{getSharedPreferences("vio",0)}
 private val main=Handler(Looper.getMainLooper())
 private var server:LocalSetupServer?=null
 private lateinit var status:TextView
 private fun dp(n:Int)=(n*resources.displayMetrics.density).toInt()
 private fun text(value:String,size:Float,color:Int=Color.WHITE)=TextView(this).apply{text=value;textSize=size;setTextColor(color);setPadding(0,dp(6),0,dp(6))}
 override fun onCreate(state:Bundle?){super.onCreate(state)
  val root=LinearLayout(this).apply{orientation=LinearLayout.HORIZONTAL;setBackgroundColor(0xff0a1019.toInt());setPadding(dp(40),dp(28),dp(40),dp(28));gravity=Gravity.CENTER_VERTICAL}
  val left=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL};root.addView(left,LinearLayout.LayoutParams(0,-2,1f))
  left.addView(text("Настройка с телефона по Wi-Fi",28f))
  status=text("",20f,0xff79ebce.toInt())
  val address=LocalSetupServer.localAddress()
  if(address==null){left.addView(text("Телевизор не подключён к домашней сети. Подключите Wi-Fi или кабель и откройте экран снова.",20f,0xffffb4a8.toInt()));left.addView(backButton());setContentView(root);return}
  val token=ByteArray(18).also{SecureRandom().nextBytes(it)}.let{Base64.encodeToString(it,Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING)}
  val page=try{assets.open("phone-setup.html").bufferedReader().use{it.readText()}}catch(_:Exception){""}
  val srv=LocalSetupServer(token,page){body->runCatching{apply(LocalSetup.parse(body))}.also{r->r.onSuccess{msg->main.post{done(msg)}}}}
  val port=try{srv.start()}catch(_:Exception){left.addView(text("Не удалось открыть порт для настройки. Перезапустите приложение.",20f,0xffffb4a8.toInt()));left.addView(backButton());setContentView(root);return}
  server=srv
  val url="http://$address:$port/?t=$token"
  listOf("1. Подключите телефон к той же Wi-Fi сети, что и телевизор","2. Отсканируйте QR-код камерой телефона","3. Загрузите плейлист или введите ключ и нажмите «Отправить»").forEach{left.addView(text(it,20f,0xffd5e3ee.toInt()))}
  left.addView(text("Адрес: http://$address:$port",18f,0xff9aaabd.toInt()))
  left.addView(text("Экран ждёт 10 минут. Данные идут напрямую по домашней сети, без интернета.",16f,0xff9aaabd.toInt()))
  left.addView(status);left.addView(backButton())
  root.addView(ImageView(this).apply{setImageBitmap(qr(url,dp(320)))},LinearLayout.LayoutParams(dp(320),dp(320)).apply{marginStart=dp(32)})
  setContentView(root)
  main.postDelayed({if(!isFinishing)finish()},10*60*1000L)
 }
 private fun backButton()=Button(this).apply{text="Назад";textSize=22f;setOnClickListener{finish()};requestFocus()}
 private fun qr(value:String,size:Int):Bitmap{val m=QRCodeWriter().encode(value,BarcodeFormat.QR_CODE,size,size,mapOf(EncodeHintType.MARGIN to 2));val bmp=Bitmap.createBitmap(size,size,Bitmap.Config.RGB_565);for(x in 0 until size)for(y in 0 until size)bmp.setPixel(x,y,if(m[x,y])Color.BLACK else Color.WHITE);return bmp}
 // Runs on the server thread; SharedPreferences and file writes are safe there.
 private fun apply(s:LocalSetup.Setup):String{
  val parts=mutableListOf<String>()
  s.channels?.let{File(filesDir,"playlist.json").writeText(LocalSetup.toJson(it));parts.add("каналов: ${it.size}")}
  val edit=prefs.edit().putBoolean("directMode",true)
  s.key?.let{edit.putString("iedemKey",it);parts.add("ключ сохранён")}
  s.server?.let{edit.putString("iedemServer",it);parts.add("сервер $it")}
  s.portal?.let{edit.putString("mediaPortal",it);parts.add("медиатека подключена")}
  edit.putInt("sourceRevision",prefs.getInt("sourceRevision",0)+1)
  check(edit.commit()){"Не удалось сохранить настройки на телевизоре"}
  return "Готово: "+parts.joinToString(", ")+"."
 }
 private fun done(message:String){status.text=message+" Можно вернуться к каналам.";server?.stop();server=null}
 override fun onStop(){super.onStop();server?.stop();server=null;if(!isFinishing)finish()}
 override fun onDestroy(){main.removeCallbacksAndMessages(null);server?.stop();super.onDestroy()}
}
