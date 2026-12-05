package app.vio.tv
import org.junit.Assert.*
import org.junit.Test
class LocalSetupTest {
 private val ok="""{"kind":"vio-setup","v":1,"key":"OWNERKEY99","server":"abc123.mylist.example","portal":"","channels":[["0123456789abcdef","Первый","Общие","6379","19241/index.m3u8"],["fedcba9876543210","Кино 1","Кино","","555/index.m3u8"]]}"""
 @Test fun acceptsPhonePayload(){val s=LocalSetup.parse(ok);assertEquals("OWNERKEY99",s.key);assertEquals("abc123.mylist.example",s.server);assertNull(s.portal);assertEquals(2,s.channels!!.size);assertEquals("555/index.m3u8",s.channels!![1].streamPath)}
 @Test fun roundTripsStoredPlaylist(){val rows=LocalSetup.parse(ok).channels!!;assertEquals(rows,LocalSetup.fromJson(LocalSetup.toJson(rows)))}
 @Test fun rejectsHostileOrBrokenData(){
  val bad=listOf("""{"kind":"x","v":1,"key":"OWNERKEY99"}""","""{"kind":"vio-setup","v":1,"key":"bad key"}""","""{"kind":"vio-setup","v":1,"server":"evil.example/../x"}""",
   """{"kind":"vio-setup","v":1,"server":"a.example","channels":[["0123456789abcdef","x","y","","../../etc"]]}""","""{"kind":"vio-setup","v":1,"channels":[["0123456789abcdef","x","y","","1/index.m3u8"]]}""",
   """{"kind":"vio-setup","v":1,"portal":"http://no-key.example/"}""","""{"kind":"vio-setup","v":1}""","not json")
  for(b in bad)try{LocalSetup.parse(b);fail("accepted: $b")}catch(_:IllegalArgumentException){}
 }
 @Test fun acceptsPortalLinkAlone(){assertEquals("portal::[key:ABC]http://portal.example/api/v1/",LocalSetup.parse("""{"kind":"vio-setup","v":1,"portal":"portal::[key:ABC]http://portal.example/api/v1/"}""").portal)}
}
