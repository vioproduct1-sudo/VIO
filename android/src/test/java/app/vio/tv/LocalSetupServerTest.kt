package app.vio.tv
import org.junit.Assert.*
import org.junit.Test
import java.net.Socket
class LocalSetupServerTest {
 private fun call(port:Int,raw:String):String=Socket("127.0.0.1",port).use{s->s.soTimeout=5000;s.getOutputStream().write(raw.toByteArray(Charsets.UTF_8));s.getOutputStream().flush();s.getInputStream().readBytes().toString(Charsets.UTF_8)}
 private fun post(port:Int,token:String,body:String)=call(port,"POST /api/setup HTTP/1.1\r\nHost: tv\r\nX-VIO-Token: $token\r\nContent-Type: application/json\r\nContent-Length: ${body.toByteArray(Charsets.UTF_8).size}\r\n\r\n$body")
 @Test fun servesPageOnlyWithTokenAndAcceptsOneSubmission(){
  var received:String?=null
  val server=LocalSetupServer("TOKEN123","<html>setup</html>"){b->received=b;Result.success("Готово")}
  val port=server.start(18095..18099)
  try{
   assertTrue(call(port,"GET /?t=WRONG HTTP/1.1\r\nHost: tv\r\n\r\n").startsWith("HTTP/1.1 403"))
   val page=call(port,"GET /?t=TOKEN123 HTTP/1.1\r\nHost: tv\r\n\r\n");assertTrue(page.startsWith("HTTP/1.1 200"));assertTrue(page.endsWith("<html>setup</html>"))
   assertTrue(post(port,"WRONG","{}").startsWith("HTTP/1.1 403"));assertNull(received)
   val ok=post(port,"TOKEN123","""{"kind":"vio-setup","v":1,"key":"Ключ"}""");assertTrue(ok.startsWith("HTTP/1.1 200"));assertTrue(ok.contains("\"ok\":true"));assertEquals("""{"kind":"vio-setup","v":1,"key":"Ключ"}""",received)
   assertTrue(post(port,"TOKEN123","{}").startsWith("HTTP/1.1 409"));assertTrue(server.finished)
   assertTrue(call(port,"GET /other HTTP/1.1\r\nHost: tv\r\n\r\n").startsWith("HTTP/1.1 404"))
  }finally{server.stop()}
 }
 @Test fun reportsValidationErrorsWithoutFinishing(){
  val server=LocalSetupServer("T0K3N","p"){Result.failure(IllegalArgumentException("Неверный адрес сервера"))}
  val port=server.start(18100..18104)
  try{val r=post(port,"T0K3N","{}");assertTrue(r.startsWith("HTTP/1.1 400"));assertTrue(r.contains("Неверный адрес сервера"));assertFalse(server.finished)}finally{server.stop()}
 }
 @Test fun refusesOversizedBodies(){
  val server=LocalSetupServer("T","p"){Result.success("x")};val port=server.start(18105..18109)
  try{assertTrue(call(port,"POST /api/setup HTTP/1.1\r\nX-VIO-Token: T\r\nContent-Length: 999999999\r\n\r\n").startsWith("HTTP/1.1 413"))}finally{server.stop()}
 }
}
