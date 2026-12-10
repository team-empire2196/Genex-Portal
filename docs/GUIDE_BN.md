# Genex Infosys – Office Performance Portal (CTG + DHK)
সব কিছু **একটি repository**-তে। এই গাইডে কোড নেই, শুধু ধাপে ধাপে কাজ।

## ১. GitHub-এ আপলোড (প্রথমবার)
1. github.com এ লগইন করে **New repository** চাপো। নাম দাও (যেমন `genex-portal`)। **Private** বেছে নেওয়া সবচেয়ে ভালো (শেষে ১০ নম্বর পয়েন্ট দেখো)। *দ্রষ্টব্য: Private repo-তে GitHub Pages চালাতে পেইড প্ল্যান লাগে; Free প্ল্যানে Pages শুধু Public repo-তে চলে।*
2. zip আনজিপ করো। ভিতরের ফাইল ও ফোল্ডারগুলো repo-র **একদম root**-এ রাখতে হবে (`index.html` যেন root-এ থাকে)।
3. **ফাইল সংখ্যা ১০০-র বেশি** (data ফোল্ডারে ২১৫টি)। ব্রাউজারে একবারে ১০০টির বেশি ফাইল আপলোড হয় না। তাই:
   - **সহজ পথ:** প্রথমে `data` ফোল্ডার ছাড়া বাকি সব আপলোড করো (এতে ১০০-র কম ফাইল)। তারপর `input` ফোল্ডারে তোমার Excel দাও (ধাপ ৪) – ডেটা নিজে নিজে তৈরি হয়ে যাবে।
   - **বিকল্প:** `data/agent` ফোল্ডারের ফাইল ১০০টি করে কয়েকবারে আপলোড করো। অথবা GitHub Desktop ব্যবহার করো (কোনো সীমা নেই)।
4. **Settings → Pages → Branch: main / (root) → Save**। কয়েক মিনিট পর লিংক পাবে: `https://<username>.github.io/<repo>/`
5. আপডেটের পর ব্রাউজারে **Ctrl+F5** চাপো (ফোনে: পেজ রিফ্রেশ করে আবার খোলো)।

## ২. ডেটা বানানো (Excel থেকে)
**স্বয়ংক্রিয় (GitHub Action):** `input` ফোল্ডারে Excel ফাইল আপলোড করো (CTG আর DHK – দুটো আলাদা ফাইল থাকলে দুটোই)। একবার **Settings → Actions → General → Workflow permissions → Read and write** করে দাও। তারপর **Actions → Build data → Run workflow**। শেষ হলে `data/` আপডেট হয়ে যাবে। (এই অংশ এখানে পরীক্ষা করা হয়নি – GitHub-এ প্রথমবার চালিয়ে দেখতে হবে।)
Excel-এ পাসওয়ার্ড থাকলে: **Settings → Secrets → Actions → New secret** নাম `EXCEL_PASSWORD`।
**নিজের কম্পিউটারে:** `pip install openpyxl msoffcrypto-tool` তারপর `python3 scripts/build_data.py input/CTG.xlsx input/DHK.xlsx`। শেষে `reports/verification_report.txt` পড়ো – সব mismatch 0 হওয়া উচিত।

## ৩. Google Script (Callback, Observation, Roster, Adjustment-এর শেয়ার্ড স্টোরেজ)
1. sheets.google.com এ নতুন Google Sheet বানাও।
2. **Extensions → Apps Script**। পুরনো কোড মুছে `backend/Code.gs` ফাইলের সব কোড পেস্ট করো। Save।
3. বাম পাশে **Project Settings (⚙) → Script Properties → Add**: নাম `ADMIN_KEY`, ভ্যালু = একটি লম্বা গোপন পাসওয়ার্ড।
4. **Deploy → New deployment → Web app**। Execute as: **Me**। Who has access: **Anyone**। Deploy। যে লিংক পাবে (শেষে `/exec`) সেটি কপি করো।
5. পোর্টালে Admin হিসেবে ঢুকে **Settings**-এ লিংক ও Admin key বসাও → **Test connection**। "Connected. Admin key accepted." দেখালে ঠিক আছে।
6. সব ডিভাইসে একসাথে চালু করতে `config.json`-এর `"backendUrl"`-এ লিংক বসিয়ে আপলোড করো।
7. কোড বদলালে **Deploy → Manage deployments → Edit → New version** করতে হবে।
সাধারণ ভুল: `Failed to fetch` = Access "Anyone" হয়নি বা লিংক `/exec`-এ শেষ হয়নি। `Unknown kind` = নতুন version deploy করোনি।
সীমা: Apps Script-এ দিনে কয়েক হাজার রিকোয়েস্ট ও ধীর গতি; ফর্ম ডেটা কয়েক লক্ষ সারি ছাড়ালে সত্যিকারের ডেটাবেস (যেমন Supabase/Firebase) লাগবে।

## ৪. লগইন ও ইউজার
শুধু দুই ধরনের লগইন আছে। **Agent লগইন নেই।**
- **Admin:** তোমার দেওয়া ইউজার ও পাসওয়ার্ড – সব কিছু দেখতে পারে।
- **Team Leader:** User ID = তার **Employee ID** (Excel-এর TL_ KPI শিটের ID), পাসওয়ার্ড = common TL password। সে শুধু নিজের টিম, নিজের টিমের agent ও নিজের টিমের callback/observation/request দেখতে পারে।
- Excel-এ যে team leader-এর Employee ID নেই (এ মাসে: **Md Ariful Hossain**), সে লগইন করতে পারবে না। তার ID `config/tl_ids.json`-এ এভাবে যোগ করো: `"extra": {"20301234": "Md Ariful Hossain"}`, তারপর ডেটা আবার বানাও।
- Common TL password বদলাতে: `python3 scripts/make_users.py --tl-pass "নতুন পাসওয়ার্ড"`
- কোনো TL-এর নিজস্ব পাসওয়ার্ড: `python3 scripts/make_users.py --extra-tl 20305765:তার_পাসওয়ার্ড`
- আরেকজন admin: `python3 scripts/make_users.py --extra-admin নাম:পাসওয়ার্ড`
- এরপর `config/users.json` আপলোড করো (ফাইলে শুধু হ্যাশ থাকে)।
- Google Script-এ TL-দের জন্য আলাদা `TL_KEY` (Script Property) দিলে TL নিজের টিমের তালিকা দেখতে/মুছতে পারে (পোর্টাল প্রথমবার key চাইবে)। Admin-এর `ADMIN_KEY` TL-কে দিও না।
**সতর্কতা:** এটি শুধু একটি লগইন স্ক্রিন, আসল নিরাপত্তা নয়। ডেটা ফাইল Public GitHub Pages-এ যে কেউ সরাসরি খুলতে পারে।

## ৫. প্রতি মাসের আপডেট
1. নতুন Excel `input` ফোল্ডারে দাও (পুরনোটা মুছে দাও)। 2. Action চালাও (ধাপ ২)। 3. `reports/verification_report.txt` দেখো। 4. পোর্টাল Ctrl+F5।
Excel-এর ছোট পরিবর্তন সহ্য করা হয় (কলাম নাম দিয়ে খোঁজা হয়)। কোনো কলাম না পেলে Action কলামের নাম দিয়ে error দেয়। উপরের slab টেবিল সরে গেলে `config/kpi_config.json`-এর cell ঠিকানা বদলাতে হবে।

## ৬. নতুন repository-তে সরানো
নতুন repo বানাও → পুরো ফোল্ডার আপলোড করো → Pages চালু করো → `config.json`-এর backendUrl একই থাকবে (Google Script আগের মতোই চলবে)।

## ৭. Android অ্যাপ (APK) – PWABuilder
1. ফোনের Chrome-এ লিংক খুলে ⋮ → **Install app / Add to Home screen**: এটাই সবচেয়ে সহজ। 
2. APK চাইলে pwabuilder.com এ লিংক দাও → **Package for stores → Android** → Package ID দাও (যেমন `com.genex.portal`) → **signing key নতুন বানাও**, ডাউনলোড করা key ফাইল ও পাসওয়ার্ড **নিরাপদ জায়গায় রাখো** (হারালে অ্যাপ আপডেট করা যাবে না)।
3. ব্রাউজার বার সরাতে `/.well-known/assetlinks.json` ফাইল লাগে (PWABuilder zip-এ নির্দেশনা থাকে)।
(APK বানানো, আসল ফোনে ইনস্টল ও assetlinks এখানে পরীক্ষা করা হয়নি।)

## ৮. লোগো
`logo.png` নামে আসল Genex Infosys লোগো repo-র root-এ রাখলে সেটাই দেখাবে। না থাকলে অনলাইন লিংক থেকে, তাও না পেলে `logo.svg` (আমার বানানো সাধারণ টেক্সট লোগো) দেখাবে।

## ৯. যা এই ডেটায় নেই (তাই বানানো হয়নি)
Quality call তালিকা, তারিখ-ভিত্তিক attendance/DKB, lag/overbreak দিন, escalation টিকেট, service complaint, Salary। এই শিটগুলো সহ Excel পেলে যোগ করা যাবে। Observation পেজে এখন KPI শিট অনুযায়ী যে প্যারামিটারে পূর্ণ নম্বর পায়নি সেগুলোই আইটেম হিসেবে আসে।

## ১০. নিরাপত্তা (খুব গুরুত্বপূর্ণ)
GitHub Pages-এ সব ডেটা পাবলিক JSON। কেউ লিংক জানলে সবার স্কোর দেখতে পারে। বেশি সুরক্ষা চাইলে: Private repo + Cloudflare Pages + Cloudflare Access (ইমেইল/SSO লগইন)। ধাপ: Cloudflare-এ Pages প্রজেক্ট → GitHub repo যুক্ত করো → Zero Trust → Access → Application → Self-hosted → শুধু অফিসের ইমেইল ডোমেইন Allow। (এটি এখানে পরীক্ষা করা হয়নি।)
