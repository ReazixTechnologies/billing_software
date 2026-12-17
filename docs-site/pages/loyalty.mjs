// Loyalty points (src/components/LoyaltyView.jsx, ClientLoyaltyPanel.jsx; the
// rules in src/utils/loyalty.js, applied by server.js on every bill save).
// The app's Help buttons link to the section ids below: keep them.
const ui = (s) => `<span class="ui">${s}</span>`;

export default [
{
  slug: 'loyalty',
  title: 'Loyalty points',
  nav: 'Loyalty points',
  lead: 'Give customers points on every bill, in slabs you set, and let them use the points later for goods or a discount. Everything stays on your computer.',
  body: `
<div class="note tip"><strong>In short</strong>
<p>Set your points slabs once (for example a bill of ₹1,000 to ₹4,999 gets 100 to 150 points, picked at random). Then bill as usual with the customer's <b>mobile number</b>: the points are added when the bill is saved. When a customer wants to use them, open ${ui('Clients')}, click ${ui('Redeem')}, and a new bill opens with the points on it.</p></div>

<section id="program">
<h2>Switching it on</h2>
<ol>
  <li>Tick ${ui('Loyalty points')} in <a href="settings.html#features">Settings → Features</a> and click ${ui('Save all changes')}. It appears in the menu.</li>
  <li>Open ${ui('Loyalty points')}, set the slabs (or start from a preset: <b>Simple</b>, <b>Kirana / daily needs</b>, <b>Fashion / electronics</b>), and give the program a name and a word for points (Points, Coins, Stars…).</li>
  <li>Tick <b>Give points on bills</b> and click ${ui('Save')}. Bills dated from that day earn points; older bills do not.</li>
</ol>
<p>Points are tied to the customer's <b>mobile number</b>. A bill without one earns nothing. A customer billed for the first time with a mobile number is added to Clients.</p>
</section>

<section id="slabs">
<h2>Points slabs</h2>
<p>Each slab is a row: a bill amount from and up to, and how many points it gives. Everything in a row can be changed:</p>
<ul>
  <li><b>Points</b>: <i>Random between</i> two numbers (each bill gets a surprise number), a <i>Fixed number</i>, a <i>% of the bill</i>, <i>Points per ₹</i> (for example 1 point per ₹10), or <i>Fixed + random</i>. Percent and per-₹ can have a most.</li>
  <li><b>Round to</b> 1, 5, 10, 50 or 100, down, nearest or up.</li>
  <li><b>Back</b> shows the most the slab gives back as a share of the bill, at its lowest amount. Over your warning level (5% by default) it turns orange.</li>
  <li>The gear button opens the rest: how random (even, mostly low, mostly high, mostly middle), a <b>lucky bonus</b> (a chance of ×2 or + extra points), which bill types and payment modes earn, days of the week, hours, and which customers (everyone, new, returning, or with at least N bills).</li>
</ul>
<p><b>Slab sets</b> let you run offers: a <i>Festival</i> set with dates, days and a priority is used instead of the default set while it applies. A set can give its points their own expiry date.</p>
<p><b>Try a bill amount</b> shows at once which slab a bill would match and the points it would get. <b>Test with last month's bills</b> works out what last month's bills would have earned and what that would cost you.</p>
</section>

<section id="matching">
<h2>How a bill finds its slab</h2>
<ul>
  <li><b>Bill amount used</b>: the total with GST, before GST, or before any discount. Points used on the bill are not counted unless you choose so.</li>
  <li><b>Matching</b>: the slab whose range holds the amount, or the highest "from" reached. When more than one matches: the higher points, the first in the list, or both added.</li>
  <li><b>Below the first slab</b>, <b>above the last</b>, and <b>between two slabs</b> each have their own choice.</li>
  <li><b>HSN codes that earn nothing</b> (for example tobacco) are left out of the amount.</li>
</ul>
</section>

<section id="special">
<h2>Special bills</h2>
<ul>
  <li><b>Unpaid (credit) bills</b>: points at once, only when fully paid, or in parts as payments come.</li>
  <li><b>Edited bills</b> keep the number already drawn if they stay in the same slab, so saving again never gives points twice. A bill moved to another slab draws again (or scales the old number).</li>
  <li><b>Cancelled or deleted bills</b> take their points back; a bill restored from the Trash gets them again.</li>
  <li><b>Goods returned</b>: write the original bill number in the credit note, and its points are taken back in proportion (or all, or none). If the customer already spent them, the balance can go below zero, the value can come off the refund, or you can let it go.</li>
</ul>
</section>

<section id="limits">
<h2>Limits</h2>
<p>Most points per bill, per customer per day and per month, how many bills per customer per day earn (so one purchase split into many bills does not earn many times), and the smallest bill that earns. Leave a box blank for no limit.</p>
</section>

<section id="redeem">
<h2>Point value and redeeming rules</h2>
<ul>
  <li><b>1 point = ₹</b>: what a point is worth (₹0.10 by default, so 100 points = ₹10).</li>
  <li>The <b>minimum</b> points to redeem, the <b>steps</b> (for example in tens), the most of a bill that points can pay, and the smallest bill to redeem on.</li>
  <li>Whether a bill paid partly with points earns points (on the money part, on all of it, or not at all).</li>
  <li><b>To redeem, ask for</b>: an <b>OTP on the customer's WhatsApp</b> (the usual choice; needs <a href="#whatsapp">WhatsApp connected</a>), the OTP or the owner's PIN when the OTP cannot be sent, the owner's PIN, or a confirmation only.</li>
  <li><b>To change points by hand, ask for</b>: the owner's PIN (the app's PIN lock, set in <a href="settings.html#lock">Settings → App lock</a>), or a confirmation only.</li>
</ul>
<p><b>GST:</b> points used are recorded as a payment on the bill, like cash or UPI, so GST is worked out on the full price of the goods. Ask your CA if you would rather treat points as a discount.</p>
</section>

<section id="expiry">
<h2>Expiry</h2>
<p>Points can never expire, expire after a number of days or months, all expire on one date each year (for example 31 March), or expire after some months with no purchase. Choose whether the oldest points or the soonest to expire are used first. The customer's panel in Clients shows the next points to expire.</p>
</section>

<section id="bill">
<h2>On the printed bill</h2>
<p>Choose what the bill shows under the amount in words: points earned, the slab name, the balance, and its value in rupees. Thermal receipts and A4 invoices both show it.</p>
</section>

<section id="redeeming">
<h2>Redeeming points from Clients</h2>
<ol>
  <li>Open ${ui('Clients')} and click the customer. The points panel shows the balance, its value, and every entry (earned, used, taken back, changed by hand).</li>
  <li>Click ${ui('Redeem')}, type the points to use, and choose what the customer takes: <b>goods worth the points</b> or <b>a discount</b> on what they buy now.</li>
  <li>Click ${ui('Send OTP on WhatsApp')}. A 6-digit code goes to the customer's mobile number. Ask for it, type it, and click ${ui('Verify and make the bill')}. A new bill opens for the customer with the points on it.</li>
  <li>Add the items and save within 30 minutes. The points pay their part of the bill and the rest is paid as usual. ${ui("Don't use points")} takes them off.</li>
</ol>
<p>${ui('Change by hand')} adds or removes points with a reason (goodwill, birthday, a correction, points from an old card…), approved with the owner's PIN. Every change is kept in the customer's history.</p>
</section>

<section id="whatsapp">
<h2>Connecting WhatsApp</h2>
<p>The redeem OTP and the points message are sent from your shop's own WhatsApp Business number, straight from this computer to Meta. You need internet, a WhatsApp Business account with Meta, and a number on its <b>Cloud API</b>. Meta charges your account for each message.</p>
<ol>
  <li>In Meta's WhatsApp Manager, copy the <b>Phone number ID</b> and the <b>WhatsApp Business Account ID</b>, and make a permanent <b>access token</b> with the WhatsApp permissions.</li>
  <li>Open ${ui('Loyalty points')} → ${ui('WhatsApp')}, paste them and click ${ui('Connect')}. The app checks them with Meta before saving.</li>
  <li>Click ${ui('Create')} for the OTP message and for the points message. Meta must approve each one once; ${ui('Check')} shows where it stands.</li>
  <li>Send a test to your own phone.</li>
</ol>
<p>A redeem code is good for 10 minutes. ${ui('Send again')} works after 45 seconds, up to 4 codes in 30 minutes. After 3 wrong codes that customer waits 30 minutes. The access token is kept locked on this computer and is not in your backup file, so on a new computer paste it again.</p>
</section>

<section id="messages">
<h2>The WhatsApp message after a bill</h2>
<p>When a bill gives points, the customer gets a WhatsApp message by itself: the points on this bill, the bill number and amount, and the balance with its value. The clerk does nothing extra. Switch it on or off under ${ui('WhatsApp message after a bill')} in the settings.</p>
<ul>
  <li>It goes about <b>a minute after the bill is last saved</b>, so a quick correction is included. Each bill sends one message. Bills you import with an old date send none.</li>
  <li><b>No internet, or Offline mode on</b>: messages wait and go later. After 2 days a waiting message is given up. ${ui('Send again')} in the <b>WhatsApp</b> tab sends a failed one.</li>
  <li>A small mark beside the bill number on the Dashboard shows waiting, sent or not sent. <b>Sent</b> means WhatsApp accepted it, not that the customer has read it.</li>
  <li><b>Monthly limit</b>: points messages stop when the month's estimated cost reaches it. OTPs keep going. The estimate uses the price you enter, plus GST; your bill from Meta is the real figure.</li>
  <li>A customer who wants no messages: open them in ${ui('Clients')} and untick <b>Send points messages on WhatsApp</b>. They still get the OTP when they redeem.</li>
</ul>
</section>

<section id="report">
<h2>Report</h2>
<p>${ui('Loyalty points')} → <b>Report</b> shows, for the dates you pick: the points customers still hold and what they are worth to you, points given, used, changed by hand and expired, a month-by-month table, the top customers, every redemption and every change by hand with who approved it.</p>
</section>

<section id="history">
<h2>Earlier versions of the settings</h2>
<p>Each time you save the settings, the version it replaced is kept. <b>Earlier versions</b> lists them; ${ui('Restore')} loads one into the settings, to check and save. Bills already saved keep the points they got. ${ui('Export')} and ${ui('Import')} copy the settings to another computer as a file.</p>
</section>
`,
},
];
