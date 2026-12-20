import { test } from "node:test";
import assert from "node:assert/strict";
import { assertPublicUrl, isPublicAddress } from "./public-url";
import { passwordProblem } from "../password";
import { rateLimit } from "./rate-limit";

test("calendar links cannot reach private addresses", () => {
  for (const ip of ["127.0.0.1", "10.1.2.3", "172.18.0.2", "192.168.1.1", "169.254.169.254", "0.0.0.0", "::1", "::", "fd00::1", "fe80::1", "::ffff:10.0.0.1", "::ffff:a00:1", "not-an-ip"])
    assert.equal(isPublicAddress(ip), false, ip);
  for (const ip of ["8.8.8.8", "172.15.0.1", "2606:4700::1111", "::ffff:8.8.8.8"]) assert.equal(isPublicAddress(ip), true, ip);
});

test("disguised private links are refused", async () => {
  for (const url of ["http://localhost/", "http://127.1/", "http://2130706433/", "http://0x7f000001/", "http://[::1]/", "file:///etc/passwd", "ftp://8.8.8.8/"])
    await assert.rejects(assertPublicUrl(new URL(url)), Error, url);
  await assertPublicUrl(new URL("https://8.8.8.8/calendar.ics"));
});

test("easily guessed passwords are refused", () => {
  const own = ["staysutrain@gmail.com", "Sunil Patil"];
  for (const p of ["password1234", "Staysutra@2026", "staysutrain12", "aaaaaaaaaaaa", "admin1234567"]) assert.ok(passwordProblem(p, own), p);
  for (const p of ["mango-river-lantern", "Xq8vT2mWz4Lp", "four words here ok"]) assert.equal(passwordProblem(p, own), null, p);
});

test("the rate limiter stops at its limit, per key", () => {
  for (let i = 0; i < 3; i++) assert.equal(rateLimit("t:a", 3, 60_000), true);
  assert.equal(rateLimit("t:a", 3, 60_000), false);
  assert.equal(rateLimit("t:b", 3, 60_000), true);
});
