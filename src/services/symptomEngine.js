const NORMALIZED_SYNONYMS = [
  [/\bbukhar\b|\bbukhaar\b|\btez tap\b/gi, 'fever'],
  [/\bkhansi\b|\bkhaansi\b|\bkhasi\b/gi, 'cough'],
  [/\bsar dard\b|\bsir dard\b|\bsardard\b/gi, 'headache'],
  [/\bpet dard\b|\bpet me dard\b|\bgas\b|\bpet kharab\b/gi, 'stomach pain'],
  [/\bseene me dard\b|\bchhati me dard\b|\bdil\b/gi, 'chest pain'],
  [/\bsans fulna\b|\bsaans phoolna\b|\bdam ghutna\b/gi, 'breathless'],
  [/\bkhujli\b|\bdaane\b|\bchamdi\b/gi, 'skin rash'],
  [/\bghutne\b|\bghutno\b|\bjodon\b|\bkamar dard\b/gi, 'joint pain'],
  [/\bchakkar\b|\bbehoshi\b/gi, 'dizzy'],
  [/\bulti\b|\bmatli\b/gi, 'vomit nausea']
];

const CONDITIONS = [
  {
    id: 'cardiac-alert',
    keys: ['chest pain', 'heart', 'palpitation', 'breathless', 'shortness of breath', 'tightness in chest', 'chest pressure', 'left arm pain', 'sweating with chest'],
    title: 'Possible cardiac or acute chest condition',
    severity: 'high',
    doctor: 'Cardiologist',
    filter: 'cardiology',
    advice: 'Do not wait or drive yourself. Seek immediate emergency cardiac evaluation.',
    urgent: 'If pain radiates to your arm, neck or jaw, or comes with sweating, dizziness or breathlessness, call 112 or 108 immediately.',
    tests: ['12-Lead ECG', 'Troponin-I Blood Test', '2D Echocardiogram'],
    selfCare: ['Sit upright and stay calm', 'Loosen tight clothing', 'Do not exert yourself physically']
  },
  {
    id: 'neuro-headache',
    keys: ['headache', 'migraine', 'dizz', 'vertigo', 'light sensitivity', 'vision blur', 'numbness', 'confusion'],
    title: 'Possible migraine, tension headache, or neurological trigger',
    severity: 'moderate',
    doctor: 'Neurologist',
    filter: 'neuro',
    advice: 'Rest in a quiet, dark room, hydrate well, and track triggers like skipped meals or screen fatigue.',
    urgent: 'Sudden "thunderclap" severe headache with fever, stiff neck, slurred speech, weakness, or vision loss requires emergency ER care.',
    tests: ['Blood Pressure Check', 'Neurological Exam', 'CT/MRI (if advised by specialist)'],
    selfCare: ['Rest away from bright screens', 'Drink water / electrolytes', 'Apply a cool compress on forehead']
  },
  {
    id: 'viral-fever',
    keys: ['fever', 'temperature', 'chills', 'body ache', 'shivering', 'fatigue', 'weakness'],
    title: 'Possible viral or seasonal fever',
    severity: 'moderate',
    doctor: 'General Physician',
    filter: 'general',
    advice: 'Rest, drink plenty of fluids, and record temperature every 6 hours. Consult a doctor if fever lasts over 3 days or crosses 103°F (39.4°C).',
    urgent: 'Seek urgent care if fever is paired with persistent vomiting, confusion, breathing difficulty, or red spots on skin.',
    tests: ['CBC (Complete Blood Count)', 'Dengue / Malaria Panel (if >48 hrs)', 'CRP'],
    selfCare: ['Drink ORS, coconut water, or clear soups', 'Wear light cotton clothing', 'Avoid self-medicating antibiotics']
  },
  {
    id: 'respiratory-cold',
    keys: ['cough', 'cold', 'sore throat', 'runny nose', 'sneez', 'congestion', 'wheezing', 'phlegm'],
    title: 'Possible upper respiratory infection or bronchitis',
    severity: 'low',
    doctor: 'General Physician',
    filter: 'general',
    advice: 'Warm liquids, saltwater gargles, and steam inhalation help ease symptoms. See a doctor if symptoms persist beyond 7 days or breathing feels tight.',
    tests: ['Throat Examination', 'SpO2 Pulse Oximetry', 'Chest X-Ray (if persistent)'],
    selfCare: ['Warm saline gargles twice daily', 'Stay hydrated', 'Avoid cold dusty air and smoke']
  },
  {
    id: 'dermatology-skin',
    keys: ['skin', 'rash', 'itch', 'allerg', 'hives', 'acne', 'redness', 'blister', 'eczema'],
    title: 'Possible dermatitis, allergic rash, or skin infection',
    severity: 'low',
    doctor: 'Dermatologist',
    filter: 'skin',
    advice: 'Keep the area clean and dry, avoid scratching or unverified steroid creams, and note any new soap, food, or medicine.',
    urgent: 'If a skin rash appears suddenly with swollen lips/tongue or trouble breathing, call 112 immediately (possible anaphylaxis).',
    tests: ['Skin Examination', 'Allergy Patch Test (if recurrent)'],
    selfCare: ['Use mild fragrance-free cleanser', 'Wear loose breathable cotton', 'Avoid scratching']
  },
  {
    id: 'digestive-gi',
    keys: ['stomach', 'abdominal', 'vomit', 'nausea', 'diarrh', 'acidity', 'indigestion', 'bloating', 'heartburn', 'constipation'],
    title: 'Possible gastritis or gastrointestinal upset',
    severity: 'moderate',
    doctor: 'General Physician',
    filter: 'general',
    advice: 'Take small sips of ORS/water and stick to bland foods (khichdi, banana, curd). Consult a doctor if severe pain or dehydration develops.',
    urgent: 'Severe right-lower abdominal pain, blood in vomit/stool, or inability to keep fluids down for 24h needs urgent medical care.',
    tests: ['Stool Routine Exam', 'LFT / Ultrasound Abdomen (if severe pain)'],
    selfCare: ['Sip ORS frequently', 'Avoid spicy, oily, or caffeinated items', 'Eat small light meals']
  },
  {
    id: 'ortho-msk',
    keys: ['joint', 'knee', 'back pain', 'backache', 'bone', 'fracture', 'sprain', 'muscle', 'neck pain', 'swelling'],
    title: 'Possible joint inflammation, sprain, or spine strain',
    severity: 'moderate',
    doctor: 'Orthopedist',
    filter: 'ortho',
    advice: 'Rest the affected joint, avoid heavy lifting, and evaluate swelling or mobility limits with an orthopedist.',
    urgent: 'Inability to bear weight, visible deformity after injury, or back pain with leg numbness needs prompt orthopedic evaluation.',
    tests: ['Digital X-Ray', 'Vitamin D & Calcium Profile', 'Uric Acid (if joint swelling)'],
    selfCare: ['R.I.C.E. (Rest, Ice for 15 min, Compression, Elevation)', 'Maintain neutral posture', 'Avoid sudden twisting movements']
  }
];

const SEVERITY_ORDER = { low: 1, moderate: 2, high: 3, emergency: 4 };
const SEVERITY_LABEL = {
  low: 'Mild',
  moderate: 'Moderate',
  high: 'High · seek care soon',
  emergency: 'Emergency · call 112 / 108'
};

export function analyzeSymptomsDetailed({ text, durationDays = null, severitySelf = 'moderate', age = null }) {
  const raw = String(text || '').trim();
  let normalized = raw.toLowerCase();
  for (const [pattern, replacement] of NORMALIZED_SYNONYMS) {
    normalized = normalized.replace(pattern, ` ${replacement} `);
  }

  const redFlags = [];
  if (
    (normalized.includes('chest pain') || normalized.includes('tightness in chest')) &&
    (normalized.includes('breathless') || normalized.includes('shortness of breath') || normalized.includes('sweating') || normalized.includes('faint'))
  ) {
    redFlags.push('Combination of chest pain and breathlessness/fainting requires immediate emergency care.');
  }
  if (normalized.includes('headache') && (normalized.includes('confusion') || normalized.includes('weakness') || normalized.includes('vision'))) {
    redFlags.push('Headache accompanied by neurological signs (weakness, confusion, or vision change) is an emergency red flag.');
  }
  if (normalized.includes('rash') && (normalized.includes('breathless') || normalized.includes('swollen'))) {
    redFlags.push('Rash with breathing difficulty may indicate a severe allergic reaction.');
  }

  const scored = CONDITIONS
    .map(c => {
      const matchedKeys = c.keys.filter(k => normalized.includes(k));
      return { condition: c, matchedKeys, score: matchedKeys.length };
    })
    .filter(x => x.score > 0);

  scored.sort((a, b) => {
    const sevDiff = SEVERITY_ORDER[b.condition.severity] - SEVERITY_ORDER[a.condition.severity];
    if (sevDiff !== 0) return sevDiff;
    return b.score - a.score;
  });

  const dur = Number(durationDays);
  const validDuration = Number.isFinite(dur) && dur > 0 ? dur : null;

  const matches = scored.slice(0, 3).map(({ condition, matchedKeys }) => {
    let effectiveSeverity = condition.severity;
    if (redFlags.length > 0 && condition.severity === 'high') {
      effectiveSeverity = 'emergency';
    } else if (severitySelf === 'severe' && effectiveSeverity === 'low') {
      effectiveSeverity = 'moderate';
    } else if (severitySelf === 'severe' && effectiveSeverity === 'moderate') {
      effectiveSeverity = 'high';
    } else if (validDuration && validDuration >= 5 && effectiveSeverity === 'low') {
      effectiveSeverity = 'moderate';
    }

    let extraGuidance = '';
    if (validDuration && validDuration >= 3) {
      extraGuidance = ` Symptoms persisting for ${validDuration} days warrant an in-person doctor consultation.`;
    }
    if (age !== null && Number.isFinite(Number(age)) && (Number(age) >= 65 || Number(age) <= 5)) {
      extraGuidance += ' Extra caution is advised for young children and senior adults.';
    }

    return {
      id: condition.id,
      title: condition.title,
      severity: effectiveSeverity,
      severityLabel: SEVERITY_LABEL[effectiveSeverity] || SEVERITY_LABEL[condition.severity],
      doctor: condition.doctor,
      filter: condition.filter,
      advice: condition.advice + extraGuidance,
      urgent: condition.urgent || (redFlags[0] || null),
      matchedTerms: matchedKeys,
      tests: condition.tests,
      selfCare: condition.selfCare
    };
  });

  const overallUrgency = matches.length
    ? matches.reduce((best, m) => (SEVERITY_ORDER[m.severity] > SEVERITY_ORDER[best] ? m.severity : best), 'low')
    : (severitySelf === 'severe' ? 'high' : 'low');

  return {
    query: raw,
    durationDays: validDuration,
    severitySelf,
    overallUrgency,
    overallUrgencyLabel: SEVERITY_LABEL[overallUrgency],
    redFlags,
    matches,
    recommendedSpecialty: matches[0]?.filter || 'general',
    disclaimer: 'This AI triage tool offers general health guidance only and is not a medical diagnosis. Always consult a qualified doctor.'
  };
}
