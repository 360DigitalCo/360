(function(root){
  "use strict";

  function skipWhitespace(source,index){
    while(index<source.length && /\s/.test(source[index])) index++;
    return index;
  }

  function readUntil(source,index,delimiter){
    let quote=null;
    let escaped=false;
    let parentheses=0;
    let brackets=0;

    for(let i=index;i<source.length;i++){
      const char=source[i];

      if(quote){
        if(escaped){
          escaped=false;
        }else if(char==="\\"){
          escaped=true;
        }else if(char===quote){
          quote=null;
        }
        continue;
      }

      if(char.charCodeAt(0)===39 || char.charCodeAt(0)===34 || char.charCodeAt(0)===96){
        quote=char;
        continue;
      }
      if(char==="("){
        parentheses++;
        continue;
      }
      if(char===")" && parentheses>0){
        parentheses--;
        continue;
      }
      if(char==="["){
        brackets++;
        continue;
      }
      if(char==="]" && brackets>0){
        brackets--;
        continue;
      }
      if(parentheses===0 && brackets===0 && char===delimiter){
        return {value:source.slice(index,i),end:i};
      }
    }

    return null;
  }

  function unquoteThemeValue(value){
    const trimmed=value.trim();
    if(trimmed.length<2) return trimmed;

    const quote=trimmed[0];
    if((trimmed.charCodeAt(0)===39 || trimmed.charCodeAt(0)===34 || trimmed.charCodeAt(0)===96) && trimmed.charCodeAt(trimmed.length-1)===trimmed.charCodeAt(0)){
      return trimmed.slice(1,-1);
    }

    return trimmed;
  }

  function parseThemeExpression(source,start){
    let cursor=skipWhitespace(source,start+1);
    const conditionMatch=/^\$(LIGHT|DARK)\b/i.exec(source.slice(cursor));
    if(!conditionMatch) return null;

    const condition=conditionMatch[1].toUpperCase();
    cursor=skipWhitespace(source,cursor+conditionMatch[0].length);
    if(source[cursor]!=="?") return null;

    const trueBranch=readUntil(source,cursor+1,":");
    if(!trueBranch) return null;

    const falseBranch=readUntil(source,trueBranch.end+1,"}");
    if(!falseBranch) return null;

    return {
      condition,
      trueValue:unquoteThemeValue(trueBranch.value),
      falseValue:unquoteThemeValue(falseBranch.value),
      end:falseBranch.end+1
    };
  }

  function resolveThemeExpressions(markup,theme){
    const source=String(markup ?? "");
    const activeTheme=theme==="dark"?"dark":"light";
    let output="";
    let cursor=0;

    while(cursor<source.length){
      const start=source.indexOf("{",cursor);
      if(start===-1){
        output+=source.slice(cursor);
        break;
      }

      output+=source.slice(cursor,start);
      const expression=parseThemeExpression(source,start);
      if(!expression){
        output+="{";
        cursor=start+1;
        continue;
      }

      const conditionMatchesTheme=expression.condition==="LIGHT"
        ? activeTheme==="light"
        : activeTheme==="dark";
      output+=conditionMatchesTheme?expression.trueValue:expression.falseValue;
      cursor=expression.end;
    }

    return output;
  }

  function createBaseCss(theme){
    const dark=theme==="dark";
    const text=dark?"#e2e8f0":"#1e293b";
    const link=dark?"#93c5fd":"#2563eb";
    const quote=dark?"#cbd5e1":"#475569";
    const quoteBorder=dark?"#64748b":"#94a3b8";

    return `:root{color-scheme:${dark?"dark":"light"};}
html,body{min-height:100%;}
body{margin:0;padding:16px 20px;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;font-size:14px;line-height:1.7;color:${text};overflow-wrap:anywhere;word-wrap:break-word;max-width:100%;}
img{max-width:100%;height:auto;}
a{color:${link};}
table{max-width:100%;}
blockquote{margin:8px 0;padding:6px 14px;border-left:3px solid ${quoteBorder};color:${quote};}
pre,code{max-width:100%;white-space:pre-wrap;overflow-wrap:anywhere;}`;
  }

  const api={resolveThemeExpressions,createBaseCss};
  root.MailTheme=api;
  if(typeof module!=="undefined" && module.exports) module.exports=api;
})(typeof window!=="undefined"?window:globalThis);
