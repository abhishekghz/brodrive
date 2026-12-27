"""Policies for the BroDrive Rider and Captain apps, published at brodrive.in/legal/.

Plain language on purpose. Written for India: the Information Technology Act 2000 and IT (Intermediary Guidelines) Rules 2021,
the Digital Personal Data Protection Act 2023, the Consumer Protection (E-Commerce) Rules 2020 and the Motor Vehicle
Aggregator Guidelines 2025 / Chandigarh Transport Department fare notification (7 July 2025).
Edit the text here, then run tools/build.py. Keep UPDATED in step with real changes.
"""

UPDATED = "27 December 2026"
EMAIL = "info@brodrive.in"
PHONE = "+91 62021 23608"
PHONE_TEL = "+916202123608"
GRIEVANCE = "Grievance Officer, BroDrive"  # replace with the officer's full name when available

def contact_block():
    return f'''<div class="card-lite"><p><b>BroDrive</b>, Chandigarh, India<br>
Email: <a href="mailto:{EMAIL}">{EMAIL}</a> · Phone / WhatsApp: <a href="tel:{PHONE_TEL}">{PHONE}</a></p></div>'''

PAGES = [
  ("privacy", "Privacy policy", "What BroDrive collects in the Rider and Captain apps, why, who sees it, how long we keep it and your rights under the DPDP Act 2023.", lambda: f'''
<p>This policy covers the BroDrive Rider app, the BroDrive Captain app, brodrive.in and the live ride links we create. It explains what personal data we collect,
why, who can see it, how long we keep it and how you can control it. It follows the Digital Personal Data Protection Act, 2023 and the Information Technology Act, 2000.</p>

<h2>The short version</h2>
<ul>
<li>We collect what is needed to run a ride safely: your name, mobile number, email, pickup and drop, and location during a ride.</li>
<li>Captains also give identity and vehicle documents so we can check them before they get rides.</li>
<li>We do not sell your data, and we do not show ads in the apps.</li>
<li>You pay the captain directly in cash or by UPI. BroDrive never sees your card, bank or UPI PIN.</li>
<li>You can delete your account from inside the app at any time.</li>
</ul>

<h2>What we collect</h2>
<h3>Riders</h3>
<ul>
<li><b>Account:</b> name, mobile number, email address (used to sign in), and, if you choose, gender. Gender is only used for women-safety choices such as SafeHer, a woman captain first, and women-only shared rides.</li>
<li><b>Rides:</b> pickup and drop, the route, fare, time, payment method (cash or UPI), ratings and comments, and any SOS you raise.</li>
<li><b>Location:</b> your phone's location while you use the app to book. It shows nearby captains and fills in your pickup. We do not track riders in the background.</li>
<li><b>Emergency contacts</b> you add, so the app can text them your live ride link. They stay on your phone and in your account.</li>
</ul>
<h3>Captains</h3>
<ul>
<li><b>Profile:</b> name, mobile number, email, date of birth, gender, address, emergency contact, and bank or UPI details for receiving money.</li>
<li><b>Documents:</b> photo, Aadhaar, driving licence, vehicle registration (RC), insurance, permit, PUC and vehicle photos, depending on the vehicle. We use them to check you can legally drive for hire.</li>
<li><b>Location:</b> while you are online in the Captain app, so we can send you nearby ride requests and so riders and their families can follow the ride. Location sharing stops when you go offline.</li>
<li><b>Trips and earnings:</b> rides offered, accepted and completed, fares, ratings and cancellations.</li>
</ul>
<h3>Everyone</h3>
<ul>
<li><b>Device:</b> app version, device model and a notification token, used to deliver ride alerts.</li>
<li><b>Support:</b> what you write to us and our replies.</li>
</ul>

<h2>Why we use it</h2>
<ul>
<li>To match riders with captains, show fares, run the ride and handle payment disputes (the contract with you).</li>
<li>To keep people safe: PIN check at pickup, live ride links, SOS alerts, document checks and blocking unsafe users (legitimate use for safety and to meet the law).</li>
<li>To meet legal duties under the Motor Vehicle Aggregator Guidelines, tax law and lawful requests from police or courts.</li>
<li>To fix problems and improve the service. We look at totals and patterns, not at individuals, for this.</li>
</ul>

<h2>Who can see your data</h2>
<ul>
<li><b>Your captain</b> sees your first name, pickup and drop, rating and, once they accept, your mobile number so they can call you. They never see your email.</li>
<li><b>Your rider</b> sees the captain's name, photo, mobile number, vehicle, number plate and rating, and their location during the ride.</li>
<li><b>Shared rides:</b> co-riders see each other's first name only. The captain sees both pickups and drops.</li>
<li><b>Live ride link:</b> anyone you send the link to can see the captain's name, vehicle, number plate, the vehicle's location, and the pickup and drop names until the ride ends. The link never shows your name or number. Only share it with people you trust.</li>
<li><b>BroDrive staff</b> who need it for support, safety or document checks. Every staff action is logged.</li>
<li><b>Service providers</b> who run parts of the app for us, under contracts that limit their use of the data:
Google Firebase and Google Cloud (sign-in, database), Google Workspace / Gmail (sign-in codes and emails),
Ola Maps and OpenStreetMap-based services (OpenFreeMap map tiles, Photon place search, OSRM routing) which receive the place you search for and route coordinates, but not your name.</li>
<li><b>Police and authorities</b> when the law requires it, or when we believe someone is in danger.</li>
</ul>
<p>We do not sell or rent personal data, and we do not share it with advertisers.</p>

<h2>How long we keep it</h2>
<ul>
<li>Ride records: up to 3 years after the ride, for safety investigations, disputes, tax and the transport rules.</li>
<li>Captain documents: while the account is active, then up to 1 year after it closes in case a past ride is investigated.</li>
<li>Live ride location: the live link stops updating when the ride ends. The last position stays with the ride record.</li>
<li>SOS and safety reports: up to 3 years.</li>
<li>Sign-in codes: 10 minutes.</li>
</ul>
<p>Data is stored on Google Cloud servers. Where the transport rules require data to be kept in India, we follow them.</p>

<h2>Your rights</h2>
<p>Under the DPDP Act 2023 you can ask us to show the data we hold about you, correct it, erase it, or tell you who we shared it with.
You can withdraw consent, for example by turning off location or deleting your account, though some features then stop working.
You can name someone to act for you if you die or cannot act. To use these rights, email <a href="mailto:{EMAIL}">{EMAIL}</a> or use
<a href="../delete-account/">account deletion</a>. We reply within 30 days. If you are not happy with our answer, you can complain to our
<a href="../grievance/">Grievance Officer</a> and then to the Data Protection Board of India.</p>

<h2>Security</h2>
<p>Data travels over encrypted connections. Database rules let each person read only their own records, and each ride only by its rider and captain.
Ride PINs and phone numbers are kept apart from the ride record. No system is perfectly secure; if a breach affects you, we will tell you and the
Data Protection Board as the law requires.</p>

<h2>Children</h2>
<p>You must be 18 or older to create an account. A parent may book a ride for someone else using their own account.</p>

<h2>Changes</h2>
<p>We will update this page when we change how we handle data, and tell you in the app if the change is important.</p>
{contact_block()}'''),

  ("terms", "Rider terms of use", "Terms for booking rides on the BroDrive Rider app in the Chandigarh tricity: fares, shared rides, conduct and liability.", lambda: f'''
<p>These terms apply when you use the BroDrive Rider app or book a city ride on brodrive.in. By creating an account you agree to them.
For outstation cabs and self-drive rentals booked on the website, see <a href="../../terms/">cab and self-drive terms</a>.</p>

<h2>1. What BroDrive is</h2>
<p>BroDrive is a technology platform that connects riders with independent captains (drivers) in Chandigarh, Mohali, Panchkula and Zirakpur.
Captains are not BroDrive employees. They run their own vehicles under their own licences and permits. BroDrive checks their documents before they can take rides.</p>

<h2>2. Your account</h2>
<ul>
<li>You must be 18 or older and give your real name and mobile number.</li>
<li>Keep your sign-in to yourself. You are responsible for rides booked from your account.</li>
<li>We may suspend accounts that break these terms or put others at risk.</li>
</ul>

<h2>3. Fares</h2>
<ul>
<li>You see the fare before you book. It includes taxes. Tolls, parking and state entry fees on your route are paid by you at actual cost.</li>
<li>Fares change with the time of day: lower early in the morning, higher at office peaks and late at night. The app shows which price applies.</li>
<li>Every fare stays within the limits set by the Chandigarh Transport Department: no lower than half and no higher than one and a half times the official fare.</li>
<li>You can offer your own fare within the range the app allows. A captain may accept it or suggest another fare; nothing is booked until you both agree.</li>
<li>If the route changes a lot during the ride because you asked for it (a new stop or a new drop), the fare may change to match the distance.</li>
<li>Pay the captain the amount shown in the app, in cash or by UPI to the captain directly. Do not pay more. Report any captain who asks for extra.</li>
</ul>

<h2>4. Shared rides</h2>
<ul>
<li>If you choose to share, the captain may pick up another rider going the same way. Once a co-rider joins, each of you pays the shared fare shown in the app.</li>
<li>If no co-rider joins, you pay the normal fare for your ride.</li>
<li>A co-rider's pickup and drop are on or near your route, so your trip may take a few minutes longer.</li>
<li>Women riders can choose to share only with other women.</li>
<li>Be polite to your co-rider. Either of you can raise SOS or report the other.</li>
</ul>

<h2>5. Cancelling</h2>
<p>See the <a href="../refund/">refund and cancellation policy</a>.</p>

<h2>6. Your conduct</h2>
<ul>
<li>Be at the pickup on time and share the 4-digit PIN only with the captain in the vehicle you booked.</li>
<li>No smoking, alcohol, drugs, weapons or illegal items. Wear a helmet on bike rides.</li>
<li>Treat captains and co-riders with respect. Harassment, threats or discrimination lead to a permanent ban and may be reported to the police.</li>
<li>Pay for any damage you cause to the vehicle.</li>
<li>Follow the <a href="../community/">community guidelines</a>.</li>
</ul>

<h2>7. Safety features</h2>
<p>SOS, live ride links, PIN checks, SafeHer and women-captain preferences help, but they do not replace emergency services. In danger, call 112.
See <a href="../safety/">safety</a>.</p>

<h2>8. Liability</h2>
<ul>
<li>The captain is responsible for driving safely and for their vehicle, licence, permit and insurance. Accidents are covered by the vehicle's insurance as the law requires.</li>
<li>BroDrive is responsible for running the platform with reasonable care. As far as the law allows, BroDrive is not liable for indirect loss, such as a missed flight, or for things left in a vehicle.
Our total liability for a ride is limited to the fare of that ride, except where the law does not allow such a limit.</li>
<li>Maps, ETAs and fares are estimates based on available data and may be wrong.</li>
</ul>

<h2>9. Changes and law</h2>
<p>We may update these terms; we will show important changes in the app. Indian law applies. Courts in Chandigarh have jurisdiction,
after you try our <a href="../grievance/">grievance process</a>.</p>
{contact_block()}'''),

  ("captain-terms", "Captain terms", "Terms for captains (drivers) on the BroDrive Captain app: eligibility, documents, commission, payments, conduct and deactivation.", lambda: f'''
<p>These terms apply to captains who drive with the BroDrive Captain app. By signing up you agree to them.</p>

<h2>1. Your relationship with BroDrive</h2>
<p>You are an independent service provider, not an employee or agent of BroDrive. You choose when to go online and which rides to accept.
BroDrive gives you access to the app, which connects you with riders.</p>

<h2>2. Who can drive</h2>
<ul>
<li>You must be 18 or older (21 or older for cabs) and hold a valid driving licence for your vehicle class.</li>
<li>Your vehicle must have a valid registration (RC), insurance, PUC and, where the law requires it, a commercial permit or yellow number plate.
Private vehicles without the required permit cannot be used.</li>
<li>You must upload true and current documents and update them before they expire. Fake documents lead to a permanent ban and a police report.</li>
<li>BroDrive checks documents and may ask for police verification. Approval is at BroDrive's discretion.</li>
</ul>

<h2>3. Fares and money</h2>
<ul>
<li>Riders pay you directly, in cash or by UPI to your account. Collect only the fare shown in your app, plus tolls and parking actually paid on the route.</li>
<li><b>Launch offer:</b> BroDrive charges no commission on rides before 1 April 2027.</li>
<li>After that, commission is 3% of the fare for bikes and e-rickshaws, 5% for autos and 10% for cabs. You keep at least 80% of every fare, as the aggregator guidelines require.
We will give you at least 30 days' notice in the app before any change.</li>
<li>Commission due is shown in the app and settled weekly by UPI. No joining fee, no deposit and no charge for the app.</li>
<li>You are responsible for your own income tax and any GST that applies to you.</li>
</ul>

<h2>4. On every ride</h2>
<ul>
<li>Start the ride only after the rider tells you the correct 4-digit PIN.</li>
<li>Follow traffic law. No phone in your hand while driving, no alcohol or drugs, carry a spare helmet for bike riders.</li>
<li>Do not ask riders for extra money, to cancel in the app and pay you outside it, or for their personal details beyond the ride.</li>
<li>Shared rides: accept a co-rider only from the app's request. Each rider pays the shared fare shown.</li>
<li>Keep the vehicle clean and in safe condition.</li>
<li>Follow the <a href="../community/">community guidelines</a> and the <a href="../safety/">safety rules</a>.</li>
</ul>

<h2>5. Location</h2>
<p>While you are online, the app shares your location with BroDrive to send you nearby requests and with your rider and their trusted contacts during a ride.
Going offline stops this. See the <a href="../privacy/">privacy policy</a>.</p>

<h2>6. Ratings, suspension and appeals</h2>
<ul>
<li>Riders rate each ride. A consistently low rating, many cancellations after accepting, or complaints may lead to a warning, training or suspension.</li>
<li>Serious safety issues (harassment, violence, drunk driving, fake documents) lead to immediate suspension while we investigate.</li>
<li>We tell you the reason. You can appeal within 30 days by writing to our <a href="../grievance/">Grievance Officer</a>; a different person reviews it.</li>
</ul>

<h2>7. Insurance and accidents</h2>
<p>Keep valid insurance that covers passengers as the law requires. Report any accident to BroDrive in the app as soon as it is safe to do so.</p>

<h2>8. Ending</h2>
<p>You can stop driving and <a href="../delete-account/">delete your account</a> at any time. We may end access for breaking these terms.
Indian law applies; courts in Chandigarh have jurisdiction.</p>
{contact_block()}'''),

  ("refund", "Refund and cancellation policy", "BroDrive cancellation fees, refunds for overcharging, wrong fares and shared rides, and how to claim.", lambda: f'''
<p>Riders pay captains directly, in cash or by UPI, so BroDrive does not hold your money. When a refund is due, BroDrive pays it to you by UPI.</p>

<h2>Cancelling a ride</h2>
<ul>
<li><b>Riders:</b> cancelling is free at the moment. If we ever add a cancellation fee, the app will show it before you book and before you cancel.</li>
<li><b>Captains:</b> if a captain cancels, your ride goes straight back to other captains at the same fare.</li>
<li>If no captain accepts within 5 minutes, the request ends automatically. Nothing is charged.</li>
<li>Scheduled rides can be cancelled free of charge any time before the captain arrives.</li>
</ul>

<h2>When you get money back</h2>
<ul>
<li><b>Overcharged:</b> if a captain took more than the fare shown in the app (plus tolls and parking actually paid), we refund the difference.</li>
<li><b>Wrong fare:</b> if the app's fare was wrong because of a fault (for example GPS jumped and added distance), we refund the difference.</li>
<li><b>Ride not given:</b> if you paid and the ride did not happen, we refund the full amount.</li>
<li><b>Shared rides:</b> if a co-rider joined and you were still charged the solo fare, we refund the difference to the shared fare.</li>
</ul>

<h2>How to claim</h2>
<ol>
<li>Within 7 days of the ride, use <b>Report a problem</b> under Profile &amp; help in the app with the ride code, or email <a href="mailto:{EMAIL}">{EMAIL}</a> with the ride code.</li>
<li>We check the ride's GPS record and speak to the captain.</li>
<li>If the claim is valid, we send the refund to your UPI ID within 7 working days and recover it from the captain.</li>
</ol>
<p>Refunds are not given for tolls or parking you paid on the route, for delays caused by traffic, or for rides cancelled because the rider broke the
<a href="../community/">community guidelines</a>.</p>

<h2>Items left in a vehicle</h2>
<p>Tell us from the app or by phone. We will put you in touch with the captain. Returning items is the captain's goodwill; BroDrive is not liable for lost items.</p>
{contact_block()}'''),

  ("safety", "Safety and women safety", "How BroDrive keeps rides safe: SOS, live ride links, PIN check, SafeHer, women-captain preference, women-only shared rides and helplines.", lambda: '''
<p>Every ride on BroDrive has these safety features. Women riders get extra choices.</p>

<h2>Before the ride</h2>
<ul>
<li><b>Checked captains:</b> captains upload their licence, RC, insurance, permit, Aadhaar and photo. BroDrive checks them before they can take rides.</li>
<li><b>Match the plate:</b> the app shows the captain's name, photo, vehicle and number plate. Do not get in if they do not match.</li>
<li><b>Ride PIN:</b> the ride starts only when you tell the captain your 4-digit PIN, so nobody can start your ride in the wrong vehicle.</li>
</ul>

<h2>During the ride</h2>
<ul>
<li><b>Live ride link:</b> share a link with family or friends. They see where the vehicle is right now, the captain and the number plate, without installing anything. The link shows no name or phone number and stops when the ride ends.</li>
<li><b>SOS:</b> press SOS in the app. You get one-tap buttons to call 112, text your emergency contacts the live link, and call BroDrive. BroDrive's team sees the alert with your location.</li>
<li><b>Masked details:</b> co-riders on shared rides see only each other's first name.</li>
</ul>

<h2>For women riders</h2>
<ul>
<li><b>SafeHer:</b> rides booked by women are marked SafeHer, so the captain knows to take extra care. Share the live link with family from the ride screen.</li>
<li><b>Woman captain first:</b> your request goes only to women captains for the first 90 seconds, then to everyone if none accepts.</li>
<li><b>Women-only sharing:</b> share a ride and split the fare only with another woman going your way.</li>
<li><b>Helplines:</b> Police and emergency <a href="tel:112">112</a> · Women helpline <a href="tel:1091">1091</a> · Women in distress <a href="tel:181">181</a>.</li>
</ul>

<h2>For captains</h2>
<ul>
<li>The Captain app has SOS too. Riders sign in with a verified Google account or email, and riders who misbehave are banned.</li>
<li>You can decline any ride and cancel before pickup if you feel unsafe.</li>
</ul>

<h2>Report a problem</h2>
<p>Use <b>Report a problem</b> under Profile &amp; help in the app, or call BroDrive. Safety reports are reviewed first. In danger, always call 112 first.</p>'''),

  ("community", "Community guidelines", "How riders and captains should treat each other on BroDrive, and what leads to a ban.", lambda: '''
<p>BroDrive works because riders and captains respect each other. These rules apply to everyone.</p>
<h2>Respect</h2>
<ul>
<li>Be polite. No shouting, abuse, threats or touching.</li>
<li>No discrimination for religion, caste, gender, sexual orientation, disability, language or where someone is from.</li>
<li>No flirting, comments on appearance, or asking for personal contact after a ride.</li>
<li>Do not record anyone without their consent, except to report a safety problem.</li>
</ul>
<h2>Safety</h2>
<ul>
<li>Captains drive safely and follow traffic law. Riders do not ask them to break it.</li>
<li>No alcohol, drugs, smoking or weapons in the vehicle.</li>
<li>Bike rides: both wear helmets.</li>
</ul>
<h2>Fair dealing</h2>
<ul>
<li>Pay and charge the fare shown in the app. No cash deals outside the app.</li>
<li>Do not book or accept rides you do not plan to take.</li>
<li>Use your own account and your real identity.</li>
</ul>
<h2>What happens if rules are broken</h2>
<p>Depending on how serious it is: a warning, a temporary suspension or a permanent ban. Violence, sexual harassment and fake documents lead to a permanent ban
and are reported to the police. Anyone banned can appeal to the <a href="../grievance/">Grievance Officer</a>.</p>'''),

  ("delete-account", "Delete your BroDrive account", "How to delete your BroDrive Rider or Captain account and data, from the app or by email.", lambda: f'''
<h2>From the app (fastest)</h2>
<ol>
<li>Open the BroDrive Rider or Captain app and sign in.</li>
<li>Rider app: open the menu, then <b>Profile &amp; help</b>, then <b>Delete my account</b>. Captain app: open the <b>Account</b> tab, then <b>Delete my account</b>.</li>
<li>Confirm. You are signed out and your profile is removed straight away.</li>
</ol>
<h2>Without the app</h2>
<p>Email <a href="mailto:{EMAIL}?subject=Delete%20my%20BroDrive%20account">{EMAIL}</a> from the email address you sign in with, or WhatsApp
<a href="https://wa.me/916202123608">{PHONE}</a> from your registered mobile number, with the subject "Delete my account".
We confirm it is you and delete the account within 30 days.</p>
<h2>What is deleted, and what we keep</h2>
<ul>
<li><b>Deleted:</b> your profile, sign-in, saved places, emergency contacts and, for captains, uploaded documents and bank or UPI details.</li>
<li><b>Kept for a limited time:</b> records of past rides (date, route, fare, captain or rider, ratings) and any safety reports, for up to 3 years,
because the law and safety investigations require them. They are no longer linked to an active account and are then deleted.</li>
<li>If a ride is in progress or a payment or safety case is open, we finish it first.</li>
</ul>'''),

  ("grievance", "Grievance Officer", "Contact BroDrive's Grievance Officer for complaints about rides, safety, data or account decisions.", lambda: f'''
<p>As required by the Consumer Protection (E-Commerce) Rules 2020, the IT (Intermediary Guidelines) Rules 2021 and the DPDP Act 2023, you can raise
any complaint with our Grievance Officer.</p>
<div class="card-lite"><p><b>{GRIEVANCE}</b><br>BroDrive, Chandigarh, India<br>
Email: <a href="mailto:{EMAIL}?subject=Grievance">{EMAIL}</a> (subject "Grievance")<br>
Phone / WhatsApp: <a href="tel:{PHONE_TEL}">{PHONE}</a>, 10 am to 7 pm, Monday to Saturday</p></div>
<h2>How it works</h2>
<ul>
<li>Tell us your name, registered mobile number, the ride code if there is one, and what went wrong.</li>
<li>We acknowledge your complaint within 48 hours and resolve it within 30 days (sooner for safety issues).</li>
<li>Requests to remove unlawful content, or concerning your personal data, are handled within the times the law sets.</li>
<li>If you are not satisfied, you may approach the National Consumer Helpline (<a href="tel:1915">1915</a>, consumerhelpline.gov.in) or the Data Protection Board of India for data complaints.</li>
</ul>
<p>For an emergency during a ride, do not wait: call <a href="tel:112">112</a>.</p>'''),
]
