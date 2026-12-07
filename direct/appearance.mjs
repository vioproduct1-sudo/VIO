const lightColors={
 '#223957':'#101010','#14243e':'#101010','#0d1626':'#101010','#142536':'#202020',
 '#20364f':'#202020','#101b29':'#202020','#132741':'#202020','#0a1724':'#171717',
 '#527396':'#a2a2a2','#24394b':'#9a9a9a','#2a4154':'#9a9a9a','#264967':'#3b310b',
 '#79ebce':'#ffdc55','#082720':'#15110b','#09241f':'#15110b','#d8fff5':'#ffffff',
 '#a8bed0':'#ededed','#bdcfe4':'#ffffff'
};

export const styleKey='vio.ui.style';
export function lightSvg(svg){return svg.replace(/#[0-9a-f]{6}\b/gi,color=>lightColors[color.toLowerCase()]||color);}
