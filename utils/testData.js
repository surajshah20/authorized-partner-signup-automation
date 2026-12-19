/**
 * Synthetic, unique-per-run test data. Nothing here is a real person or company.
 * Phone numbers are random Nepal-style mobiles (98XXXXXXXX) so reruns don't collide.
 */
const crypto = require('crypto');

const randomPhone = () => '98' + String(crypto.randomInt(0, 1e8)).padStart(8, '0');

function buildTestData(inbox) {
  const tag = Date.now().toString(36).slice(-5).toUpperCase();
  return {
    tag,
    personal: {
      firstName: 'Qa',
      lastName: 'Tester',
      email: inbox.address,
      phone: randomPhone(),
      // Meets common rules: 8+ chars, upper, lower, digit, special.
      password: process.env.SIGNUP_PASSWORD || 'QaTest@2026',
    },
    agency: {
      name: `QA Automation Agency ${tag}`,
      role: 'QA Engineer',
      email: `agency.${tag.toLowerCase()}@${inbox.domain}`,
      website: 'www.qa-automation-agency.com',
      address: 'Shankhamul, Kathmandu, Nepal',
      region: 'Nepal',
    },
    experience: {
      years: '3 years',
      students: '120',
      focusArea: 'Undergraduate admissions to Australia and Canada',
      successMetrics: '90',
      services: ['Career Counseling', 'Admission Applications', 'Visa Processing'],
    },
    verification: {
      registrationNumber: `REG-${tag}-2026`,
      countries: ['Australia', 'Canada'],
      institutionTypes: ['Universities', 'Colleges'],
      certification: 'Sample certification for automated QA run',
    },
  };
}

module.exports = { buildTestData, randomPhone };
