const test=require("node:test");
const assert=require("node:assert/strict");
const {resolveThemeExpressions,createBaseCss}=require("../assets/js/mail-theme.js");

test("selects light and dark values from a LIGHT conditional",()=>{
  const html='<div style="background: {$LIGHT ? \'#ffffff\' : \'#15171c\'};color: {$LIGHT ? \'#111827\' : \'#f8fafc\'}">Hello</div>';
  assert.equal(resolveThemeExpressions(html,"light"),'<div style="background: #ffffff;color: #111827">Hello</div>');
  assert.equal(resolveThemeExpressions(html,"dark"),'<div style="background: #15171c;color: #f8fafc">Hello</div>');
});

test("supports DARK conditionals as the inverse of LIGHT",()=>{
  const html='<p style="color: {$DARK ? \'#fff\' : \'#111\'}">Message</p>';
  assert.equal(resolveThemeExpressions(html,"dark"),'<p style="color: #fff">Message</p>');
  assert.equal(resolveThemeExpressions(html,"light"),'<p style="color: #111">Message</p>');
});

test("keeps colons inside quoted strings and CSS functions",()=>{
  const html='<div style="background-image: {$LIGHT ? \'url(https://cdn.example.com/light.png)\' : \'url(https://cdn.example.com/dark.png)\'}"></div>';
  assert.equal(resolveThemeExpressions(html,"dark"),'<div style="background-image: url(https://cdn.example.com/dark.png)"></div>');
});

test("resolves multiple expressions without evaluating markup",()=>{
  const html='<table bgcolor="{$LIGHT ? #fff : #111}"><td style="border-color: {$DARK ? #444 : #ddd}">Text</td></table>';
  assert.equal(resolveThemeExpressions(html,"dark"),'<table bgcolor="#111"><td style="border-color: #444">Text</td></table>');
});

test("leaves malformed expressions and ordinary CSS braces untouched",()=>{
  const html='<style>body{margin:0}</style><p>{$LIGHT ? #fff}</p><p>Plain</p>';
  assert.equal(resolveThemeExpressions(html,"dark"),html);
});

test("does not force an email-wide white background in dark mode",()=>{
  const css=createBaseCss("dark");
  assert.match(css,/:root\{color-scheme:dark;\}/);
  assert.doesNotMatch(css,/background(?:-color)?\s*:\s*#fff(?:fff)?/i);
  assert.match(css,/color:#e2e8f0/);
});
