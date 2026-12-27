(function(root){
  "use strict";

  function safeHeader(value,maxLength=4000){
    if(typeof value!=="string") return "";
    if(/[\r\n\0]/.test(value)) return "";
    return value.trim().slice(0,maxLength);
  }

  function normalizeMessageId(value){
    return safeHeader(value,998).replace(/^<|>$/g,"").trim().toLowerCase();
  }

  function parseMessageIds(value){
    const safe=safeHeader(value,4000);
    if(!safe) return [];
    const matches=safe.match(/<[^<>\s]+>|[^\s,]+/g) || [];
    return matches.map(item=>item.trim()).filter(Boolean);
  }

  function getThreadKey(message){
    if(!message || typeof message!=="object") return "";
    const explicit=normalizeMessageId(message.thread_key);
    if(explicit) return explicit;

    const references=parseMessageIds(message.references_header);
    if(references.length) return normalizeMessageId(references[0]);

    const parent=normalizeMessageId(message.in_reply_to);
    if(parent) return parent;

    const messageId=normalizeMessageId(message.message_id);
    if(messageId) return messageId;

    return message.id ? "message:"+String(message.id) : "";
  }

  function receivedAt(message){
    const value=Date.parse(message?.received_at || "");
    return Number.isFinite(value)?value:0;
  }

  function groupEmailsByThread(emails){
    const groups=new Map();
    for(const email of Array.isArray(emails)?emails:[]){
      if(!email || !email.id) continue;
      const key=getThreadKey(email) || "message:"+String(email.id);
      if(!groups.has(key)) groups.set(key,{key,messages:[]});
      groups.get(key).messages.push(email);
    }

    const result=Array.from(groups.values());
    for(const group of result){
      group.messages.sort((a,b)=>receivedAt(a)-receivedAt(b) || String(a.id).localeCompare(String(b.id)));
      group.latest=group.messages[group.messages.length-1];
      group.count=group.messages.length;
      group.unreadCount=group.messages.filter(message=>message.direction==="in" && !message.read).length;
      group.starred=group.messages.some(message=>message.starred);
    }
    result.sort((a,b)=>receivedAt(b.latest)-receivedAt(a.latest) || String(b.latest?.id||"").localeCompare(String(a.latest?.id||"")));
    return result;
  }

  function buildReplyHeaders(messages,replyMessage){
    const ordered=(Array.isArray(messages)?messages:[]).slice()
      .sort((a,b)=>receivedAt(a)-receivedAt(b) || String(a.id).localeCompare(String(b.id)));
    const references=[];
    const seen=new Set();

    function addReferences(value){
      parseMessageIds(value).forEach(item=>{
        const normalized=normalizeMessageId(item);
        if(!normalized || seen.has(normalized)) return;
        seen.add(normalized);
        references.push(item.startsWith("<")?item:"<"+item.replace(/[<>]/g,"")+">");
      });
    }

    const replyIndex=ordered.findIndex(message=>message.id===replyMessage?.id);
    const relevant=replyIndex>=0?ordered.slice(0,replyIndex+1):ordered;
    relevant.forEach(message=>{
      addReferences(message.references_header);
      addReferences(message.message_id);
    });

    while(references.join(" ").length>3800 && references.length>1) references.shift();

    const inReplyTo=safeHeader(replyMessage?.message_id,998);
    const threadKey=safeHeader(
      replyMessage?.thread_key || relevant[0]?.thread_key || relevant[0]?.message_id || "",
      998
    );

    return {
      inReplyTo,
      references:references.join(" "),
      threadKey
    };
  }

  const api={safeHeader,normalizeMessageId,parseMessageIds,getThreadKey,groupEmailsByThread,buildReplyHeaders};
  root.MailThreads=api;
  if(typeof module!=="undefined" && module.exports) module.exports=api;
})(typeof window!=="undefined"?window:globalThis);
