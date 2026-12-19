# Authorized Partner – Signup Automation

QA Trainee take-home task for **Vrit Technologies**: automate the full agency signup flow on
<https://authorized-partner.vercel.app/> with **no manual intervention**.

## What the script does

| # | Signup page | What is automated |
|---|-------------|-------------------|
| 0 | (setup) | Creates a fresh disposable inbox on **Mail.tm** through its public API |
| 1 | Terms & Conditions | Ticks the agreement checkbox, clicks **Continue** |
| 2 | Personal details | First/last name, email (the Mail.tm address), unique phone, password + confirm → **Next**. If the phone number already exists, it retries with a new random one |
| 3 | Email verification | Polls the Mail.tm inbox, extracts the 6-digit OTP, types it, clicks **Verify Code** |
| 4 | Agency details | Agency name, role, email, website, address, region of operation → **Next** |
| 5 | Professional experience | Years of experience, students/year, focus area, success %, services checkboxes → **Next** |
| 6 | Verification & preferences | Business registration no., preferred countries, institution types, certification details, uploads `assets/sample_business_registration.pdf` → **Submit** |
| 7 | Result check | Asserts redirect to `/admin/profile` and that the new agency name is shown |

The email OTP is what usually makes this flow "manual". Using a throw-away Mail.tm inbox per run means the script
reads the code itself, and every run uses brand-new data, so it can be rerun any number of times.

## Project structure

```
├── tests/signup_automation_script.spec.js   # the end-to-end signup test
├── utils/mailtm.js                          # disposable inbox + OTP polling
├── utils/testData.js                        # unique synthetic data per run
├── scripts/make_test_report.js              # builds test_report.pdf + demo_video.mp4
├── assets/sample_business_registration.pdf  # synthetic upload document
├── playwright.config.js                     # video, screenshots, reporters, timeouts
├── .env.example                             # optional settings
├── test_report.pdf                          # generated after a run
└── demo_video.mp4                           # generated after a run
```

## Environment

| Item | Version |
|------|---------|
| Language | JavaScript (Node.js **18+**) |
| Framework | Playwright Test **1.49+** |
| Browser / driver | Chromium bundled with Playwright (installed with `npx playwright install chromium`, no separate driver needed) |
| OTP mail | Mail.tm public REST API (free, no account or key needed) |
| Video conversion | `ffmpeg-static` (installed by npm, no system ffmpeg needed) |
| OS | Windows 10/11, macOS or Linux |

## How to run

```bash
# 1. Install dependencies
npm install
npx playwright install chromium

# 2. (optional) settings
cp .env.example .env        # Windows: copy .env.example .env

# 3. Run the signup – visible browser
npx playwright test --headed

#    or headless
npx playwright test

# 4. Build test_report.pdf and demo_video.mp4 from that run
npm run make:report

# Everything in one go (headed run + report + video)
npm run signup

# Open the interactive Playwright HTML report (steps, screenshots, video, trace)
npx playwright show-report
```

Expected console output on success:

```
[signup] Inbox: qa.signup.xxxxx@<mail.tm domain>
[signup] Account created for qa.signup.xxxxx@... / phone 98XXXXXXXX
[signup] OTP email received: "..."
[signup] OTP fetched: 123456
[signup] Signup complete -> https://authorized-partner.vercel.app/admin/profile
  1 passed
```

## Test data / accounts

No pre-existing account is needed. Every run generates its own synthetic data:

| Field | Value |
|-------|-------|
| Email | new Mail.tm address, e.g. `qa.signup.<random>@<mail.tm domain>` |
| Name | Qa Tester |
| Phone | random `98XXXXXXXX` (retried automatically if already taken) |
| Password | `QaTest@2026` (override with `SIGNUP_PASSWORD` in `.env`) |
| Agency | `QA Automation Agency <RUN-ID>`, role QA Engineer, Shankhamul, Kathmandu, region Nepal |
| Experience | 3 years, 120 students/yr, 90% success, Career Counseling / Admission Applications / Visa Processing |
| Verification | Reg. no. `REG-<RUN-ID>-2026`, countries Australia + Canada, Universities + Colleges |
| Document | `assets/sample_business_registration.pdf` (synthetic, clearly marked SAMPLE) |

The exact data for each run is attached to the Playwright report (`test-data.json`) and printed in `test_report.pdf`.

## Settings (`.env`, all optional)

| Variable | Default | Purpose |
|----------|---------|---------|
| `BASE_URL` | `https://authorized-partner.vercel.app` | Site under test |
| `HEADLESS` | `true` | `false` shows the browser |
| `SLOW_MO` | `150` | ms delay between actions (makes the video easier to follow) |
| `OTP_TIMEOUT_MS` | `120000` | How long to wait for the OTP email |
| `SIGNUP_PASSWORD` | `QaTest@2026` | Password used for the new account |

## Troubleshooting

- **No OTP email received**: Mail.tm can be slow or rate-limited. Raise `OTP_TIMEOUT_MS` and rerun.
- **Selector timeout on a step**: the site may have changed. Run `npx playwright test --headed --debug`, or open the
  trace from the HTML report to see the exact failing action.
- **`fetch is not defined`**: upgrade Node to 18 or newer.
