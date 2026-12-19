/**
 * Authorized Partner – full signup automation (no manual steps).
 *
 * Flow covered:
 *   1. Terms & Conditions     (/register)
 *   2. Personal details       (/register?step=setup)
 *   3. Email OTP verification (OTP read automatically from a Mail.tm inbox)
 *   4. Agency details
 *   5. Professional experience
 *   6. Verification & preferences (+ document upload) -> Submit
 *   7. Assert landing on /admin/profile
 */
const path = require('path');
const { test, expect } = require('@playwright/test');
const { createInbox, waitForOtp } = require('../utils/mailtm');
const { buildTestData, randomPhone } = require('../utils/testData');

const SAMPLE_DOC = path.resolve(__dirname, '../assets/sample_business_registration.pdf');
const OTP_TIMEOUT = Number(process.env.OTP_TIMEOUT_MS || 120_000);

// ---------- small helpers ----------

/** Fill an input found by its `name` attribute, falling back to its visible label. */
async function fillField(page, name, label, value) {
  const byName = page.locator(`input[name="${name}"], textarea[name="${name}"]`);
  const target = (await byName.count()) ? byName.first() : page.getByLabel(label, { exact: false }).first();
  await target.fill(String(value));
}

/** Tick a checkbox (Radix-style <button role=checkbox>) by its label text. */
async function tick(page, label) {
  let box = page.getByRole('checkbox', { name: label, exact: true });
  if (!(await box.count())) {
    box = page
      .getByText(label, { exact: true })
      .first()
      .locator('xpath=ancestor::*[.//*[@role="checkbox"]][1]')
      .getByRole('checkbox');
  }
  if ((await box.first().getAttribute('aria-checked')) !== 'true') await box.first().click();
  await expect(box.first()).toHaveAttribute('aria-checked', 'true');
}

/** Open a dropdown and click one or more options.
 *  Works for menus with role="option" AND plain-text lists; always skips hidden native <option>s. */
async function choose(page, combobox, options) {
  await combobox.click();
  for (const opt of [].concat(options)) {
    const exact = new RegExp(`^\\s*${opt.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
    const option = page
      .locator('[role="option"]').filter({ hasText: exact })
      .or(page.getByText(exact))
      .filter({ visible: true })
      .last();
    try {
      await option.waitFor({ state: 'visible', timeout: 5000 });
    } catch {
      // Menu didn't open, or closed after the previous pick (multi-select): open it again.
      await combobox.click();
      await option.waitFor({ state: 'visible', timeout: 10000 });
    }
    await option.click();
    await page.waitForTimeout(200);
  }
  // Multi-selects stay open; Escape closes them (harmless if already closed).
  await page.keyboard.press('Escape').catch(() => {});
}

/** Combobox by accessible name, or the only/first one on the page. */
function combo(page, name) {
  return page.getByRole('combobox', { name }).or(page.getByRole('combobox')).first();
}

/** Click a button and wait for the backend call it triggers; returns the response. */
async function clickAndCapture(page, button, urlPart, method = 'POST') {
  const [res] = await Promise.all([
    page.waitForResponse((r) => r.url().includes(urlPart) && r.request().method() === method, { timeout: 45_000 }),
    button.click(),
  ]);
  return res;
}

// ---------- the test ----------

test('Authorized Partner – complete agency signup end to end', async ({ page }, testInfo) => {
  const log = (m) => console.log(`[signup] ${m}`);

  // Pre-step: disposable inbox so the OTP can be read without a human.
  const inbox = await test.step('Create disposable email inbox (Mail.tm)', async () => {
    const box = await createInbox();
    log(`Inbox: ${box.address}`);
    return box;
  });
  const data = buildTestData(inbox);
  await testInfo.attach('test-data.json', { body: JSON.stringify(data, null, 2), contentType: 'application/json' });

  await test.step('Step 1 – Accept Terms & Conditions', async () => {
    await page.goto('/register');
    await expect(page.getByRole('heading', { name: 'Register Your Agency' })).toBeVisible();
    const terms = page.getByRole('checkbox').first();
    await terms.click();
    await expect(terms).toHaveAttribute('aria-checked', 'true');
    await page.getByRole('button', { name: 'Continue' }).click();

    // The next page can load slowly, and some builds show a second "Continue".
    // Wait for the form; only click Continue again if the form still hasn't appeared.
    const firstName = page.locator('input[name="firstName"]');
    for (let i = 0; i < 3; i++) {
      await firstName.waitFor({ state: 'visible', timeout: 10_000 }).catch(() => {});
      if (await firstName.isVisible()) break;
      await page.getByRole('button', { name: 'Continue' }).click({ timeout: 3000 }).catch(() => {});
    }
    await expect(firstName).toBeVisible({ timeout: 30_000 });
    await expect(page).toHaveURL(/step=setup/);
  });

  await test.step('Step 2 – Personal details', async () => {
    const p = data.personal;
    await fillField(page, 'firstName', 'First Name', p.firstName);
    await fillField(page, 'lastName', 'Last Name', p.lastName);
    await fillField(page, 'email', 'Email Address', p.email);
    await page.locator('input[name="password"]').fill(p.password);
    await page.locator('input[name="confirmPassword"]').fill(p.password);

    // Phone must be unique on the server; retry with a new number on collision.
    for (let attempt = 1; attempt <= 3; attempt++) {
      await fillField(page, 'phoneNumber', 'Phone Number', p.phone);
      const res = await clickAndCapture(page, page.getByRole('button', { name: 'Next' }), '/tempuser');
      if (res.ok()) break;
      const body = await res.text().catch(() => '');
      if (attempt < 3 && /phone|mobile/i.test(body)) {
        log(`Phone ${p.phone} rejected (${res.status()}), retrying with a new one`);
        p.phone = randomPhone();
        continue;
      }
      throw new Error(`Personal details rejected: HTTP ${res.status()} ${body.slice(0, 200)}`);
    }
    log(`Account created for ${p.email} / phone ${p.phone}`);
  });

  await test.step('Step 3 – Email OTP verification (automatic)', async () => {
    const otpInput = page.locator('input[maxlength="6"], input[inputmode="numeric"], input[autocomplete="one-time-code"]').first();
    await expect(otpInput).toBeVisible({ timeout: 30_000 });
    const otp = await waitForOtp(inbox.token, { timeoutMs: OTP_TIMEOUT, log });
    log(`OTP fetched: ${otp}`);
    await otpInput.fill(otp);
    const res = await clickAndCapture(page, page.getByRole('button', { name: /verify/i }), 'verify');
    expect(res.ok(), `OTP verify returned HTTP ${res.status()}`).toBeTruthy();
    await expect(page.locator('input[name="agency_name"]')).toBeVisible({ timeout: 30_000 });
  });

  await test.step('Step 4 – Agency details', async () => {
    const a = data.agency;
    await fillField(page, 'agency_name', 'Agency Name', a.name);
    await fillField(page, 'role_in_agency', 'Role', a.role);
    await fillField(page, 'agency_email', 'Agency Email', a.email);
    await fillField(page, 'agency_website', 'Website', a.website);
    await fillField(page, 'agency_address', 'Address', a.address);
    await choose(page, combo(page, /region/i), a.region);
    await page.getByRole('button', { name: 'Next' }).click();
    await expect(page).toHaveURL(/professional-experience/, { timeout: 30_000 });
  });

  await test.step('Step 5 – Professional experience', async () => {
    const e = data.experience;
    await choose(page, combo(page, /experience/i), e.years);
    await fillField(page, 'number_of_students_recruited_annually', 'Number of Students', e.students);
    await fillField(page, 'focus_area', 'Focus Area', e.focusArea);
    await fillField(page, 'success_metrics', 'Success Metrics', e.successMetrics);
    for (const s of e.services) await tick(page, s);
    await page.getByRole('button', { name: 'Next' }).click();
    await expect(page.locator('input[name="business_registration_number"]')).toBeVisible({ timeout: 30_000 });
  });

  await test.step('Step 6 – Verification & preferences + document upload', async () => {
    const v = data.verification;
    await fillField(page, 'business_registration_number', 'Business Registration Number', v.registrationNumber);
    await choose(page, combo(page, /countr/i), v.countries);
    for (const t of v.institutionTypes) await tick(page, t);
    await fillField(page, 'certification_details', 'Certification Details', v.certification);

    // Document upload: some builds need "Add Documents" clicked before the file input exists.
    let fileInput = page.locator('input[type="file"]');
    if (!(await fileInput.count())) {
      await page.getByRole('button', { name: /add document/i }).click();
      fileInput = page.locator('input[type="file"]');
    }
    await fileInput.first().setInputFiles(SAMPLE_DOC);
    await expect(page.getByText('sample_business_registration', { exact: false }).first()).toBeVisible();

    const submit = page.getByRole('button', { name: 'Submit' });
    await expect(submit).toBeEnabled();
    await submit.click();
  });

  await test.step('Step 7 – Verify signup completed (profile page)', async () => {
    await expect(page).toHaveURL(/\/admin\/profile/, { timeout: 60_000 });
    await expect(page.getByText(data.agency.name).first()).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout(2000); // let the final state show in the video
    await page.screenshot({ path: testInfo.outputPath('final-profile.png'), fullPage: true });
    log(`Signup complete -> ${page.url()}`);
  });
});