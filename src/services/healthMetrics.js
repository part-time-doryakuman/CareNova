export function evaluateVitals({ heightCm, weightKg, bpSystolic, bpDiastolic, sugarMgDl, tempF }) {
  let bmi = null;
  let bmiCategory = null;

  if (heightCm > 0 && weightKg > 0) {
    const hm = heightCm / 100;
    bmi = Number((weightKg / (hm * hm)).toFixed(1));
    if (bmi < 18.5) bmiCategory = 'Underweight';
    else if (bmi < 25) bmiCategory = 'Normal weight';
    else if (bmi < 30) bmiCategory = 'Overweight';
    else bmiCategory = 'Obesity range';
  }

  let bpCategory = null;
  if (bpSystolic > 0 && bpDiastolic > 0) {
    if (bpSystolic >= 180 || bpDiastolic >= 120) bpCategory = 'Hypertensive Crisis (Seek urgent care)';
    else if (bpSystolic >= 140 || bpDiastolic >= 90) bpCategory = 'High BP (Stage 2)';
    else if (bpSystolic >= 130 || bpDiastolic >= 80) bpCategory = 'High BP (Stage 1)';
    else if (bpSystolic >= 120 && bpDiastolic < 80) bpCategory = 'Elevated';
    else if (bpSystolic < 90 || bpDiastolic < 60) bpCategory = 'Low BP';
    else bpCategory = 'Normal';
  }

  let sugarCategory = null;
  if (sugarMgDl > 0) {
    if (sugarMgDl < 70) sugarCategory = 'Low (Hypoglycemia)';
    else if (sugarMgDl <= 140) sugarCategory = 'Normal range';
    else if (sugarMgDl <= 199) sugarCategory = 'Borderline / Prediabetes range';
    else sugarCategory = 'High (Consult physician)';
  }

  let tempCategory = null;
  if (tempF > 0) {
    if (tempF < 96) tempCategory = 'Low temperature';
    else if (tempF <= 99.5) tempCategory = 'Normal';
    else if (tempF <= 102.5) tempCategory = 'Mild to Moderate Fever';
    else tempCategory = 'High Fever (Seek medical care)';
  }

  return { bmi, bmiCategory, bpCategory, sugarCategory, tempCategory };
}
