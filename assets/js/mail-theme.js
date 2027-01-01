(function(root) {
  "use strict";

  const NAMED_COLORS = {
    black:[0,0,0], white:[255,255,255], gray:[128,128,128], grey:[128,128,128],
    silver:[192,192,192], dimgray:[105,105,105], dimgrey:[105,105,105],
    navy:[0,0,128], darkblue:[0,0,139], blue:[0,0,255], darkgreen:[0,100,0],
    green:[0,128,0], maroon:[128,0,0], red:[255,0,0], purple:[128,0,128],
    rebeccapurple:[102,51,153], teal:[0,128,128], olive:[128,128,0],
    orange:[255,165,0], yellow:[255,255,0]
  };

  function parseColor(value) {
    if (typeof value !== "string") return null;
    const input=value.trim().toLowerCase();
    if (!input || ["transparent","inherit","initial","unset","none"].includes(input)) return null;
    const named=NAMED_COLORS[input];
    if (named) return {r:named[0],g:named[1],b:named[2],a:1};
    const hex=input.match(/^#([0-9a-f]{3,8})$/i);
    if (hex) {
      const raw=hex[1];
      if (raw.length===3 || raw.length===4) {
        const values=raw.split("").map(char=>parseInt(char+char,16));
        return {r:values[0],g:values[1],b:values[2],a:values.length===4?values[3]/255:1};
      }
      if (raw.length===6 || raw.length===8) {
        return {r:parseInt(raw.slice(0,2),16),g:parseInt(raw.slice(2,4),16),b:parseInt(raw.slice(4,6),16),a:raw.length===8?parseInt(raw.slice(6,8),16)/255:1};
      }
      return null;
    }
    const rgb=input.match(/^rgba?\(\s*([+-]?[\d.]+)\s*,\s*([+-]?[\d.]+)\s*,\s*([+-]?[\d.]+)(?:\s*,\s*([+-]?[\d.]+)\s*)?\)$/i);
    if (!rgb) return null;
    const values=[Number(rgb[1]),Number(rgb[2]),Number(rgb[3])];
    const alpha=rgb[4]===undefined?1:Number(rgb[4]);
    if (values.some(number=>!Number.isFinite(number)) || !Number.isFinite(alpha) || alpha<0.95 || alpha>1) return null;
    return {r:Math.max(0,Math.min(255,values[0])),g:Math.max(0,Math.min(255,values[1])),b:Math.max(0,Math.min(255,values[2])),a:alpha};
  }

  function luminance(color) {
    const channel=value=>{const normalized=value/255;return normalized<=0.04045?normalized/12.92:Math.pow((normalized+0.055)/1.055,2.4);};
    return 0.2126*channel(color.r)+0.7152*channel(color.g)+0.0722*channel(color.b);
  }

  function contrastRatio(left,right) {
    const a=luminance(left),b=luminance(right);
    return (Math.max(a,b)+0.05)/(Math.min(a,b)+0.05);
  }

  function readAttribute(attributes,name) {
    const expression=new RegExp("\\b"+name+"\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)'|([^\\s>]+))","i");
    const match=String(attributes||"").match(expression);
    return match?(match[1]??match[2]??match[3]??""):"";
  }

  function backgroundFromStyle(style) {
    let fallback="";
    for(const declaration of String(style||"").split(";")){
      const split=declaration.indexOf(":");
      if(split<0) continue;
      const property=declaration.slice(0,split).trim().toLowerCase();
      const value=declaration.slice(split+1).trim();
      if(property==="background-color") return value;
      if(property==="background") fallback=value;
    }
    const color=fallback.match(/#[0-9a-f]{3,8}\b|rgba?\([^)]*\)|\b(?:black|white|gray|grey|silver|navy|darkblue|blue|darkgreen|green|maroon|red|purple|rebeccapurple|teal|olive|orange|yellow)\b/i);
    return color?color[0]:"";
  }

  function tagBackground(html,tagName) {
    const match=String(html||"").match(new RegExp("<"+tagName+"\\b([^>]*)>","i"));
    if(!match) return null;
    const attributes=match[1]||"";
    return parseColor(readAttribute(attributes,"bgcolor"))||parseColor(backgroundFromStyle(readAttribute(attributes,"style")));
  }

  function stylesheetBackground(html) {
    const styles=[...String(html||"").matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)];
    for(const style of styles){
      const rules=style[1].match(/(?:^|})\s*(?:html|body)\s*{([^}]*)}/gi)||[];
      for(const rule of rules){
        const declarations=rule.slice(rule.indexOf("{")+1,rule.lastIndexOf("}"));
        const color=parseColor(backgroundFromStyle(declarations));
        if(color) return color;
      }
    }
    return null;
  }

  function resolveForeground(html,darkMode) {
    const background=tagBackground(html,"body")||tagBackground(html,"html")||stylesheetBackground(html)||tagBackground(html,"table");
    const dark={r:31,g:41,b:55,a:1};
    const light={r:245,g:247,b:250,a:1};
    if(background) return contrastRatio(dark,background)>=contrastRatio(light,background)?"#1f2937":"#f5f7fa";
    return darkMode?"#e5e7eb":"#1f2937";
  }

  function buildFallbackStyle(html,darkMode) {
    const foreground=resolveForeground(html,darkMode);
    const scheme=darkMode?"dark":"light";
    return ":where(html){margin:0;min-height:100%;color-scheme:"+scheme+";}"+
      ":where(body){margin:0;padding:16px 20px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;"+
      "font-size:14px;line-height:1.6;color:"+foreground+";background:transparent;overflow-wrap:anywhere;word-wrap:break-word;}"+
      ":where(img,video){max-width:100%;height:auto;}:where(table){max-width:100%;}"+
      ":where(body > table:not([align='left']):not([style*='margin-left']),body > center > table:not([align='left']):not([style*='margin-left']),body > div > table:not([align='left']):not([style*='margin-left'])){margin-left:auto!important;margin-right:auto!important;}"+
      ":where(pre){white-space:pre-wrap;overflow-wrap:anywhere;}:where(a){overflow-wrap:anywhere;}";
  }

  const api={parseColor,luminance,contrastRatio,resolveForeground,buildFallbackStyle};
  root.MailTheme=api;
  if(typeof module!=="undefined"&&module.exports) module.exports=api;
})(typeof window!=="undefined"?window:globalThis);
