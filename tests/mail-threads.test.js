const test = require("node:test");
const assert = require("node:assert/strict");
const {
  getThreadKey,
  groupEmailsByThread,
  buildReplyHeaders
} = require("../assets/js/mail-threads.js");

function email(overrides = {}) {
  return {
    id: "message-1",
    direction: "in",
    read: true,
    received_at: "2026-12-19T10:00:00.000Z",
    ...overrides
  };
}

test("groups inbound and sent copies that share a thread key", () => {
  const first = email({
    id: "first",
    thread_key: "<root@example.com>",
    received_at: "2026-12-19T10:00:00Z"
  });
  const reply = email({
    id: "reply",
    direction: "out",
    thread_key: "<root@example.com>",
    received_at: "2026-12-19T11:00:00Z"
  });

  const groups = groupEmailsByThread([reply, first]);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].count, 2);
  assert.equal(groups[0].messages[0].id, "first");
  assert.equal(groups[0].latest.id, "reply");
});

test("uses References and In-Reply-To when a legacy message has no thread key", () => {
  assert.equal(
    getThreadKey(email({ references_header: "<root@example.com> <reply@example.com>" })),
    "root@example.com"
  );
  assert.equal(
    getThreadKey(email({ in_reply_to: "<parent@example.com>" })),
    "parent@example.com"
  );
});

test("keeps unrelated messages in separate conversations sorted by latest activity", () => {
  const groups = groupEmailsByThread([
    email({ id: "older", thread_key: "older@example.com", received_at: "2026-12-18T10:00:00Z" }),
    email({ id: "newer", thread_key: "newer@example.com", received_at: "2026-12-19T10:00:00Z" })
  ]);
  assert.equal(groups.length, 2);
  assert.equal(groups[0].latest.id, "newer");
});

test("counts unread inbound messages without counting sent copies", () => {
  const groups = groupEmailsByThread([
    email({ id: "unread", thread_key: "root", read: false }),
    email({ id: "sent", thread_key: "root", direction: "out", read: false })
  ]);
  assert.equal(groups[0].unreadCount, 1);
  assert.equal(groups[0].starred, false);
});

test("preserves the full reply ancestry and uses the parent Message-ID", () => {
  const first = email({
    id: "first",
    thread_key: "<root@example.com>",
    message_id: "<root@example.com>",
    received_at: "2026-12-19T10:00:00Z"
  });
  const second = email({
    id: "second",
    thread_key: "<root@example.com>",
    message_id: "<second@example.com>",
    in_reply_to: "<root@example.com>",
    references_header: "<root@example.com>",
    received_at: "2026-12-19T11:00:00Z"
  });
  const third = email({
    id: "third",
    thread_key: "<root@example.com>",
    message_id: "<third@example.com>",
    in_reply_to: "<second@example.com>",
    references_header: "<root@example.com> <second@example.com>",
    received_at: "2026-12-19T12:00:00Z"
  });

  const headers = buildReplyHeaders([first, second, third], third);
  assert.equal(headers.inReplyTo, "<third@example.com>");
  assert.equal(headers.references, "<root@example.com> <second@example.com> <third@example.com>");
  assert.equal(headers.threadKey, "<root@example.com>");
});

test("refuses header injection and strips CR/LF", () => {
  const poisoned = email({
    id: "poisoned",
    thread_key: "root\nBcc: attacker@example.com",
    message_id: "<message@example.com>\r\nBcc: attacker@example.com"
  });
  const headers = buildReplyHeaders([poisoned], poisoned);
  assert.equal(headers.inReplyTo, "");
  assert.equal(headers.threadKey, "");
  assert.equal(headers.references, "");
});
