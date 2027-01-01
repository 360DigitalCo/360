const test=require("node:test");
const assert=require("node:assert/strict");
const {parseColor,contrastRatio,resolveForeground,buildFallbackStyle}=require("../assets/js/mail-theme.js");

test("uses a light inherited foreground in dark appearance when email has no background",()=>{
  assert.equal(resolveForeground("<html><body><p>Message</p></body></html>",true),"#e5e7eb");
});

test("uses a dark inherited foreground in light appearance when email has no background",()=>{
  assert.equal(resolveForeground("<html><body><p>Message</p></body></html>",false),"#1f2937");
});

test("chooses readable dark text for explicitly light email backgrounds",()=>{
  assert.equal(resolveForeground('<html><body bgcolor="#ffffff">Hello</body></html>',true),"#1f2937");
  assert.equal(resolveForeground('<html><body style="background-color: rgb(250, 250, 250)">Hello</body></html>',true),"#1f2937");
});

test("chooses readable light text for explicitly dark email backgrounds",()=>{
  assert.equal(resolveForeground('<html><body bgcolor="#111827">Hello</body></html>',false),"#f5f7fa");
  assert.equal(resolveForeground('<html><body style="background:#080808">Hello</body></html>',false),"#f5f7fa");
});

test("recognizes stylesheet-defined backgrounds without changing the email background",()=>{
  assert.equal(resolveForeground("<html><head><style>body{background-color:#fff}</style></head><body>Hello</body></html>",true),"#1f2937");
  assert.match(buildFallbackStyle("<body bgcolor='#fff'>Hello</body>",true),/background:transparent/);
});

test("transparent and invalid backgrounds use the selected app theme",()=>{
  assert.equal(resolveForeground('<body style="background-color: transparent">Hello</body>',true),"#e5e7eb");
  assert.equal(parseColor("not-a-color"),null);
});

test("calculates conventional black-and-white contrast",()=>{
  assert.ok(contrastRatio({r:0,g:0,b:0},{r:255,g:255,b:255})>20);
});
