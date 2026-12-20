import { test } from "node:test";
import assert from "node:assert/strict";
import { nightRates, priceExtras } from "../pricing";
import { renderNotice } from "./notify";

const amounts = (rows: { amount: string }[]) => rows.map((r) => r.amount);

test("night rates name exactly the nights each price covers", () => {
  const all = nightRates({ startingPrice: 24999, sundayPrice: 29999, weekendPrice: 34999 });
  assert.deepEqual(all.map((r) => r.nights), ["Monday to Thursday", "Friday and Saturday", "Sunday"]);
  assert.deepEqual(amounts(all), ["₹24,999", "₹34,999", "₹29,999"]);
  assert.equal(nightRates({ startingPrice: 1, weekendPrice: 2 })[0]?.nights, "Sunday to Thursday");
  assert.equal(nightRates({ startingPrice: 1, sundayPrice: 2 })[0]?.nights, "Monday to Saturday");
  assert.deepEqual(nightRates({ startingPrice: 1 }), []);
  assert.deepEqual(nightRates({ startingPrice: null, sundayPrice: 2 }), []);
  assert.deepEqual(priceExtras({ startingPrice: 1, priceGroupSize: 10, extraGuestFee: 3500, securityDeposit: 5000 }), [
    { label: "Each guest after 10", amount: "₹3,500" },
    { label: "Security deposit", amount: "₹5,000" },
  ]);
});

test("enquiry emails cannot carry a visitor's HTML or extra headers", () => {
  const mail = renderNotice({
    subject: "New enquiry: A\r\nBcc: x@y.z",
    rows: [["Name", "<img src=x onerror=alert(1)>"], ["Email", ""]],
    message: "<script>hi</script>",
    guest: { name: '"><b>A', phone: "+91 98765-43210" },
    refCode: "SS-1",
    path: "/dashboard/enquiries",
  });
  assert.ok(!/[\r\n]/.test(mail.subject));
  assert.ok(!/<img|<script|<b>/.test(mail.html));
  assert.ok(!mail.text.includes("Email:"));
  assert.ok(mail.text.includes("https://wa.me/919876543210?text="));
});
