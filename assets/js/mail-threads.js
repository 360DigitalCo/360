(function(root){
  "use strict";

  function normalizeMessageId(value){
    if(typeof value!=="string") return "";
    return value.trim().replace(/^<|>$/g,"").toLowerCase();
  }

  function parseMessageIds(value){
    if(typeof value!=="string" || !value.trim()) return [];
    const matches=value.match(/<[^<>]+>|[^\s,]+/g) || [];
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

  function groupEmailsByThread(emails){
    const groups=new Map();

    for(const email of Array.isArray(emails)?emails:[]){
      if(!email || !email.id) continue;
      const key=getThreadKey(email) || "message:"+String(email.id);
      if(!groups.has(key)){
        groups.set(key,{key,messages:[]});
      }
      groups.get(key).messages.push(email);
    }

    const result=Array.from(groups.values());
    for(const group of result){
      group.messages.sort((a,b)=>new Date(a.received_at || 0).getTime()-new Date(b.received_at || 0).getTime());
      group.latest=group.messages[group.messages.length-1];
      group.count=group.messages.length;
      group.unreadCount=group.messages.filter(message=>message.direction==="in" && !message.read).length;
      group.starred=group.messages.some(message=>message.starred);
    }

    result.sort((a,b)=>new Date(b.latest?.received_at || 0).getTime()-new Date(a.latest?.received_at || 0).getTime());
    return result;
  }

  function buildReplyHeaders(messages,replyMessage){
    const ordered=Array.isArray(messages)?[...messages]:[];
    ordered.sort((a,b)=>new Date(a.received_at || 0).getTime()-new Date(b.received_at || 0).getTime());

    const references=[];
    const seen=new Set();
    const addReference=value=>{
      for(const id of parseMessageIds(value)){
        const normalized=normalizeMessageId(id);
        if(!normalized || seen.has(normalized)) continue;
        seen.add(normalized);
        references.push(id.startsWith("<")?id:"<"+id.replace(/[<>]/g,"")+">");
      }
    };

    for(const message of ordered){
      addReference(message.references_header);
      addReference(message.message_id);
    }

    const inReplyTo=replyMessage && typeof replyMessage.message_id==="string"
      ? replyMessage.message_id.trim().slice(0,4000)
      : "";

    while(references.join(" ").length>3800 && references.length>1){
      references.shift();
    }

    const threadKey=replyMessage
      ? String(replyMessage.thread_key || replyMessage.message_id || parseMessageIds(replyMessage.references_header)[0] || "").trim()
      : "";

    return {
      inReplyTo:/[\r\n]/.test(inReplyTo)?"":inReplyTo,
      references:references.join(" "),
      threadKey:/[\r\n]/.test(threadKey)?"":threadKey
    };
  }

  root.MailThreads={getThreadKey,groupEmailsByThread,buildReplyHeaders,parseMessageIds};
  if(typeof module!=="undefined" && module.exports) module.exports=root.MailThreads;
})(typeof window!=="undefined"?window:globalThis);
