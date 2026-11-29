// Pure Deterministic Readiness Score & Gap Finder (No AI, No Network)

import { daysAgo, daysUntil } from './ui.js';

export function computeReadiness({ card, documents = [], user = null, settings = {} }) {
  const checks = [];
  const contacts = Array.isArray(card?.emergencyContacts) ? card.emergencyContacts : [];
  const cats = new Set(documents.map((d) => d.category));

  checks.push({
    id: 'name_blood',
    label: 'Add your full name and blood group',
    points: 15,
    passed: Boolean(card?.fullName?.trim() && card?.bloodGroup?.trim()),
    route: 'card',
    cta: 'Edit Card'
  });

  checks.push({
    id: 'primary_contact',
    label: 'Add a primary emergency contact with phone number',
    points: 18,
    passed: contacts.some((c) => c.name?.trim() && c.phone?.trim()),
    route: 'card',
    cta: 'Add Contact'
  });

  checks.push({
    id: 'medical_info',
    label: 'Review allergies, conditions, and medications',
    points: 12,
    passed: Boolean(
      card?.allergies?.trim() || card?.medicalConditions?.trim() || card?.medications?.trim()
    ),
    route: 'card',
    cta: 'Update Medical'
  });

  checks.push({
    id: 'doctor_insurance',
    label: 'Add doctor and insurance policy details',
    points: 12,
    passed: Boolean(card?.doctorName?.trim() && card?.insuranceNumber?.trim()),
    route: 'card',
    cta: 'Add Details'
  });

  checks.push({
    id: 'identity_doc',
    label: 'Store at least one Identity document (Passport / ID)',
    points: 12,
    passed: cats.has('Identity'),
    route: 'vault',
    cta: 'Add Identity'
  });

  checks.push({
    id: 'medical_or_insurance_doc',
    label: 'Store a Medical or Insurance document in Family Vault',
    points: 11,
    passed: cats.has('Medical') || cats.has('Insurance'),
    route: 'vault',
    cta: 'Add Record'
  });

  const lastBackupDays = settings?.lastBackupAt ? daysAgo(settings.lastBackupAt) : null;
  checks.push({
    id: 'recent_backup',
    label:
      lastBackupDays === null
        ? 'Create your first encrypted vault backup'
        : 'Refresh your encrypted backup (over 30 days old)',
    points: 12,
    passed: lastBackupDays !== null && lastBackupDays <= 30,
    route: 'settings',
    cta: 'Back Up Now'
  });

  checks.push({
    id: 'recovery_verified',
    label: 'Verify 12-word recovery phrase',
    points: 8,
    passed: Boolean(user?.phraseVerifier),
    route: 'settings',
    cta: 'Check Security'
  });

  const earned = checks.reduce((sum, item) => sum + (item.passed ? item.points : 0), 0);
  const score = Math.min(100, Math.round(earned));
  const gaps = checks.filter((c) => !c.passed);

  // Smart Gap Finder warnings for incomplete/expiring items
  const smartWarnings = [];
  if (card?.insuranceProvider?.trim() && !card?.insuranceNumber?.trim()) {
    smartWarnings.push({
      text: 'Insurance provider added without a policy number',
      route: 'card',
      cta: 'Fix'
    });
  }
  for (const doc of documents) {
    const left = daysUntil(doc.expiryDate);
    if (left !== null && left < 0) {
      smartWarnings.push({
        text: `${doc.title} expired ${Math.abs(left)} days ago`,
        route: 'vault',
        cta: 'Review'
      });
    } else if (left !== null && left <= 180) {
      smartWarnings.push({
        text: `${doc.title} expires in ${left} days`,
        route: 'vault',
        cta: 'View'
      });
    }
  }

  return {
    score,
    checks,
    gaps,
    smartWarnings,
    backupDaysAgo: lastBackupDays
  };
}
