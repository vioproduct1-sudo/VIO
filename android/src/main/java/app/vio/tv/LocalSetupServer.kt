package app.vio.tv

import java.io.BufferedInputStream
import java.io.ByteArrayOutputStream
import java.net.NetworkInterface
import java.net.ServerSocket
import java.net.Socket
import java.net.SocketTimeoutException
import java.net.URLDecoder
import java.security.MessageDigest

// Tiny HTTP server for the phone setup page. It runs only while the setup
// screen is open, answers only requests carrying the one-time token from the
// QR code and accepts a single successful submission.
class LocalSetupServer(private val token:String,private val page:String,private val onSetup:(String)->Result<String>){
 @Volatile private var socket:ServerSocket?=null
 @Volatile var finished=false;private set
 fun start(ports:IntRange=8095..8099):Int{
  for(p in ports){try{val s=ServerSocket(p);s.soTimeout=1000;socket=s;Thread({loop(s)},"vio-setup").apply{isDaemon=true;start()};return p}catch(_:Exception){}}
  error("Нет свободного порта")
 }
 fun stop(){try{socket?.close()}catch(_:Exception){};socket=null}
 private fun loop(s:ServerSocket){while(!s.isClosed){val c=try{s.accept()}catch(_:SocketTimeoutException){continue}catch(_:Exception){break};try{c.soTimeout=10000;handle(c)}catch(_:Exception){}finally{try{c.close()}catch(_:Exception){}}}}
 private fun tokenOk(value:String?)=value!=null&&MessageDigest.isEqual(value.toByteArray(),token.toByteArray())
 private fun handle(c:Socket){
  val input=BufferedInputStream(c.getInputStream());val head=ByteArrayOutputStream();var last=0
  while(true){val b=input.read();if(b<0)return;head.write(b);last=(last shl 8) or b;if(last==0x0d0a0d0a)break;if(head.size()>16384){respond(c,431,"text/plain","too large");return}}
  val lines=head.toString("UTF-8").split("\r\n");val parts=lines.first().split(" ");if(parts.size<2){respond(c,400,"text/plain","bad request");return}
  val method=parts[0];val target=parts[1];val pathOnly=target.substringBefore('?')
  val query=target.substringAfter('?',"").split('&').filter{it.contains('=')}.associate{URLDecoder.decode(it.substringBefore('='),"UTF-8") to URLDecoder.decode(it.substringAfter('='),"UTF-8")}
  val headers=lines.drop(1).filter{it.contains(':')}.associate{it.substringBefore(':').trim().lowercase() to it.substringAfter(':').trim()}
  if(method=="GET"&&pathOnly=="/"){if(!tokenOk(query["t"])){respond(c,403,"text/html; charset=utf-8",forbidden);return};respond(c,200,"text/html; charset=utf-8",page);return}
  if(method=="POST"&&pathOnly=="/api/setup"){
   if(!tokenOk(headers["x-vio-token"])){respond(c,403,"application/json","{\"ok\":false,\"error\":\"Код устарел. Отсканируйте QR-код на телевизоре заново.\"}");return}
   if(finished){respond(c,409,"application/json","{\"ok\":false,\"error\":\"Настройки уже получены. Откройте экран настройки на телевизоре заново.\"}");return}
   val length=headers["content-length"]?.toIntOrNull()?:-1;if(length !in 1..(8*1024*1024)){respond(c,413,"application/json","{\"ok\":false,\"error\":\"Слишком большой плейлист\"}");return}
   val body=ByteArray(length);var read=0;while(read<length){val n=input.read(body,read,length-read);if(n<0)break;read+=n};if(read!=length){respond(c,400,"application/json","{\"ok\":false,\"error\":\"Данные дошли не полностью\"}");return}
   val result=onSetup(String(body,Charsets.UTF_8))
   result.onSuccess{finished=true;respond(c,200,"application/json","{\"ok\":true,\"message\":"+org.json.JSONObject.quote(it)+"}")}
   result.onFailure{respond(c,400,"application/json","{\"ok\":false,\"error\":"+org.json.JSONObject.quote(it.message?:"Ошибка")+"}")}
   return}
  respond(c,404,"text/plain","not found")
 }
 private fun respond(c:Socket,code:Int,type:String,body:String){val bytes=body.toByteArray(Charsets.UTF_8);val reason=mapOf(200 to "OK",400 to "Bad Request",403 to "Forbidden",404 to "Not Found",409 to "Conflict",413 to "Payload Too Large",431 to "Request Header Fields Too Large")[code]?:"Error"
  c.getOutputStream().apply{write("HTTP/1.1 $code $reason\r\nContent-Type: $type\r\nContent-Length: ${bytes.size}\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nReferrer-Policy: no-referrer\r\nConnection: close\r\n\r\n".toByteArray(Charsets.UTF_8));write(bytes);flush()}}
 companion object{
  private const val forbidden="<!doctype html><meta charset=utf-8><meta name=viewport content='width=device-width'><body style='font-family:sans-serif;background:#0a1019;color:#edf7fb;padding:24px'><h2>Код устарел</h2><p>Откройте на телевизоре VIO → Настройки → Подключение → «Настроить с телефона по Wi-Fi» и отсканируйте новый QR-код.</p>"
  fun localAddress():String?=try{NetworkInterface.getNetworkInterfaces().toList().filter{it.isUp&&!it.isLoopback&&!it.isVirtual}.flatMap{it.inetAddresses.toList()}.firstOrNull{it is java.net.Inet4Address&&it.isSiteLocalAddress}?.hostAddress}catch(_:Exception){null}
 }
}
