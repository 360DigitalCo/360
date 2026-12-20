const test=require("node:test");
const assert=require("node:assert/strict");
const {getThreadKey,groupEmailsByThread,buildReplyHeaders}=require("../assets/js/mail-threads.js");

const makeEmail=(overrides={})=>({
  id:"email-1",
  received_at:"2026-12-19T12:00:00.000Z",
  direction:"in",
  read:true,
  ...overrides
});

test("groups messages that share a thread key",()=>{
  const first=makeEmail({id:"1",thread_key:"<root@example.com>",received_at:"2026-12-19T10:00:00Z"});
  const second=makeEmail({id:"2",thread_key:"<root@example.com>",received_at:"2026-12-19T11:00:00Z",direction:"out"});
  const groups=groupEmailsByThread([first,second]);
  assert.equal(groups.length,1);
  assert.equal(groups[0].count,2);
  assert.equal(groups[0].latest.id,"2");
});

test("uses Message-ID and References as legacy fallbacks",()=>{
  assert.equal(getThreadKey(makeEmail({message_id:"<single@example.com>"})),"single@example.com");
  assert.equal(getThreadKey(makeEmail({references_header:"<root@example.com> <reply@example.com>"})),"root@example.com");
});

test("keeps unrelated messages in separate groups and sorts newest first",()=>{
  const groups=groupEmailsByThread([
    makeEmail({id:"old",thread_key:"old@example.com",received_at:"2026-12-19T10:00:00Z"}),
    makeEmail({id:"new",thread_key:"new@example.com",received_at:"2026-12-19T13:00:00Z"})
  ]);
  assert.equal(groups.length,2);
  assert.equal(groups[0].latest.id,"new");
});

test("counts unread incoming messages but not unread sent messages",()=>{
  const groups=groupEmailsByThread([
    makeEmail({id:"1",thread_key:"root",direction:"in",read:false}),
    makeEmail({id:"2",thread_key:"root",direction:"out",read:false})
  ]);
  assert.equal(groups[0].unreadCount,1);
});

test("builds reply headers from the full conversation",()=>{
  const messages=[
    makeEmail({id:"1",message_id:"<one@example.com>",thread_key:"<one@example.com>",received_at:"2026-12-19T10:00:00Z"}),
    makeEmail({id:"2",message_id:"<two@example.com>",in_reply_to:"<one@example.com>",references_header:"<one@example.com>",thread_key:"<one@example.com>",received_at:"2026-12-19T11:00:00Z"})
  ];
  const headers=buildReplyHeaders(messages,messages[1]);
  assert.equal(headers.inReplyTo,"<two@example.com>");
  assert.equal(headers.references,"<one@example.com> <two@example.com>");
  assert.equal(headers.threadKey,"<one@example.com>");
});

test("does not return header values containing line breaks",()=>{
  const email=makeEmail({message_id:"<id@example.com>\r\nBcc: attacker@example.com",thread_key:"root\nBcc: attacker"});
  const headers=buildReplyHeaders([email],email);
  assert.equal(headers.inReplyTo,"");
  assert.equal(headers.threadKey,"");
});
