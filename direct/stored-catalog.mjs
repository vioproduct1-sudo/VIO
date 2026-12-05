// Channels imported from the owner's playlist (phone setup) replace the bundled
// template on this device only.
export function storedCatalog(storage,fallback){
 try{const saved=JSON.parse(storage.getItem('vio.direct.catalog')||'null'),server=storage.getItem('vio.direct.server')||'';
  if(saved&&saved.v===1&&Array.isArray(saved.channels)&&saved.channels.length&&server)return{streamBase:'http://'+server,channels:saved.channels,custom:true};}catch{}
 return fallback;
}
