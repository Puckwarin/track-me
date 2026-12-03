export function normalizeThaiText(value) {
  return String(value || '')
    .normalize('NFKC')
    // รวมสระอำที่ OCR มักแยกเป็น นิคหิต + สระอา (เช่น จํา -> จำ, นํ้า -> น้ำ)
    .replace(/\u0E4D([\u0E48-\u0E4B]?)\u0E32/g, '$1\u0E33')
    .replace(/\u0E32([\u0E48-\u0E4B]?)\u0E4D/g, '$1\u0E33');
}

export function normalizeExpenseKeyword(value) {
  return normalizeThaiText(value).trim().toLocaleLowerCase().replace(/\s+/g, ' ').slice(0, 80);
}

const EXPENSE_CATEGORY_CUES = [
  [
    'สัตว์เลี้ยง',
    /สัตว์เลี้ยง|โรงพยาบาลสัตว์|คลินิกสัตว์|อาหารสุนัข|อาหารหมา|อาหารแมว|ขนมแมว|ขนมหมา|ทรายแมว|กรูมมิ่ง|อาบน้ำตัดขน|เพ็ท|\bpet\s*shop\b|\bpet\b/
  ],
  [
    'เครื่องดื่ม/คาเฟ่',
    /กาแฟ|คาเฟ่|ชานม|ชาไข่มุก|ชาเขียว|ชาไทย|ชาเย็น|ชาร้อน|ชามะนาว|ชาดำ|มัทฉะ|matcha|โกโก้|น้ำปั่น|สมูทตี้|เครื่องดื่ม|starbucks|cafe\s*amazon|amazon\s*cafe|inthanin|punthai|all\s*cafe|koikoi|boost|mixue|chagee|\bcafe\b|\bcoffee\b|\blatte\b|\bespresso\b|\bamericano\b|\bdrinks?\b|\btea\b|\bjuice\b|(?<![ก-๙a-z])ชา(?![ก-๙a-z])/
  ],
  [
    'อาหาร',
    /กินข้าว|ค่ากิน|ของกิน|(?<![ก-๙a-z])กิน(?![ก-๙a-z])|ปิ่นโต|ปินโต|กับข้าว|ค่าข้าว|ข้าว(?:เช้า|เที่ยง|กลางวัน|เย็น|ดึก|กล่อง|ต้ม|จาน)|มื้อ(?:เช้า|เที่ยง|กลางวัน|เย็น|ดึก)|อาหาร|ข้าวแกง|ข้าวผัด|ข้าวมันไก่|ข้าวหมู|(?<![ก-๙a-z])ข้าว(?![ก-๙a-z])|ก๋วยเตี๋ยว|ก๊วยเตี๋ยว|ส้มตำ|ชาบู|ปิ้งย่าง|สุกี้|บุฟเฟ่ต์|หมูกระทะ|ขนม|เบเกอรี่|ผลไม้|grabfood|lineman|line\s*man|foodpanda|robinhood|7-?eleven|cp\s*all|restaurant|kfc|mcdonald|\bmk\b|sizzler|shabu|\bfood\b|\bmeal\b|\blunch\b|\bdinner\b|\bbreakfast\b/
  ],
  [
    'รถยนต์/ภาษี',
    /\bdlt\b|กรมการขนส่ง|ภาษีรถ|พ\.?ร\.?บ\.?|ล้างรถ|ซ่อมรถ|เปลี่ยนยาง|เช็คระยะ|ประกันรถ|เข้าศูนย์/
  ],
  [
    'ค่าโทรศัพท์',
    /ค่าโทรศัพท์|ค่าเน็ตมือถือ|เติมเงินมือถือ|โปรเน็ต|\bais\b|เอไอเอส|\bdtac\b|ดีแทค|truemove|ทรูมูฟ/
  ],
  [
    'เดินทาง',
    /น้ำมัน|เติมน้ำมัน|ทางด่วน|ค่าทางด่วน|ที่จอดรถ|ค่าจอดรถ|รถไฟฟ้า|รถเมล์|แท็กซี่|แกร็บ|โบลท์|ค่าเดินทาง|ค่ารถ|ตั๋วเครื่องบิน|easy\s*pass|\bm-?flow\b|\bbts\b|\bmrt\b|\bbolt\b|\bgrab\b|\bptt\b|bangchak|\bshell\b|caltex|\besso\b/
  ],
  [
    'บิล/ค่าใช้จ่ายประจำ',
    /ค่าไฟ|ค่าน้ำ|ค่าเช่า|ค่าหอ|ค่าบ้าน|คอนโด|ค่าส่วนกลาง|ค่าเน็ตบ้าน|ค่าเน็ต|อินเทอร์เน็ต|ค่าบริการ|การไฟฟ้า|กฟน|กฟภ|การประปา|กปน|กปภ|บัตรเครดิต|ประกัน|netflix|spotify|youtube|icloud|\btrue\b/
  ],
  [
    'สุขภาพ',
    /โรงพยาบาล|คลินิก|ร้านยา|ค่ายา|ค่าหมอ|หาหมอ|ทันตกรรม|ทำฟัน|หมอฟัน|วิตามิน|อาหารเสริม|\bclinic\b|\bhospital\b|\bpharmacy\b|\bdental\b/
  ],
  [
    'ของใช้ในบ้าน',
    /ของใช้ในบ้าน|ของใช้|ผงซักฟอก|น้ำยาซักผ้า|น้ำยาล้างจาน|ทิชชู่|สบู่|แชมพู|ยาสีฟัน|ซักรีด|lotus|big\s*c|makro|tops|homepro|ikea|mr\.?\s*diy|cj\s*more/
  ],
  [
    'ช้อปปิ้ง',
    /ช้อปปิ้ง|เสื้อผ้า|รองเท้า|กระเป๋า|เครื่องสำอาง|สกินแคร์|shopee|lazada|tiktok|central|uniqlo|zara|eveandboy|watson|sephora/
  ]
];

export function guessExpenseCategory(text) {
  const s = normalizeThaiText(text).toLowerCase();
  if (!s.trim()) return 'อื่น ๆ';
  for (const [category, pattern] of EXPENSE_CATEGORY_CUES) {
    if (pattern.test(s)) return category;
  }
  return 'อื่น ๆ';
}

export function suggestExpenseCategory(item, rules, expenseCategories, incomeCategories, historyRecords = []) {
  if (item.type === 'transfer') return null;
  const merchantKey = normalizeExpenseKeyword(item.merchant);
  const noteKey = normalizeExpenseKeyword(item.note);
  const text = normalizeExpenseKeyword(`${item.merchant || ''} ${item.note || ''}`);
  const categories = item.type === 'income' ? incomeCategories : expenseCategories;
  const reverseRules = [...(rules || [])].reverse();

  // 1) หากมีหมายเหตุ/บันทึกช่วยจำ ให้เช็กกฎที่ผู้ใช้เคยสอนไว้กับหมายเหตุก่อน (แม่นกว่าชื่อบัญชีผู้รับโอน)
  if (noteKey) {
    const noteRule = reverseRules.find(rule => {
      const keyword = normalizeExpenseKeyword(rule?.keyword);
      return keyword && noteKey.includes(keyword) && categories.includes(rule.category);
    });
    if (noteRule) return noteRule.category;
  }

  // 2) กฎที่ตรงกับชื่อร้านค้าหรือข้อความรวม
  const hit = reverseRules.find(rule => {
    const keyword = normalizeExpenseKeyword(rule?.keyword);
    return keyword && text.includes(keyword) && categories.includes(rule.category);
  });
  if (hit) return hit.category;

  // 3) คำสำคัญชัดเจนในหมายเหตุ/บันทึกช่วยจำ (เช่น "หิ้วปิ่นโต", "กิน", "ค่าไฟ")
  if (item.type === 'expense' && noteKey) {
    const noteGuess = guessExpenseCategory(noteKey);
    if (noteGuess !== 'อื่น ๆ' && categories.includes(noteGuess)) return noteGuess;
  }

  // 4) เรียนรู้จากประวัติรายรับ-รายจ่ายเดิมของร้านค้า (หรือหมายเหตุเดิม)
  if ((merchantKey.length >= 2 || noteKey.length >= 2) && Array.isArray(historyRecords) && historyRecords.length) {
    const scores = new Map();
    for (const record of historyRecords) {
      if (!record || record.type !== item.type || !categories.includes(record.category) || record.category === 'อื่น ๆ') continue;
      let weight = 0;
      const pastMerchant = normalizeExpenseKeyword(record.merchant);
      if (merchantKey.length >= 2 && pastMerchant) {
        if (pastMerchant === merchantKey) weight = 3;
        else if (pastMerchant.length >= 3 && merchantKey.includes(pastMerchant)) weight = 2;
        else if (merchantKey.length >= 3 && pastMerchant.includes(merchantKey)) weight = 1;
      }
      const pastNote = normalizeExpenseKeyword(record.note);
      if (!weight && noteKey.length >= 2 && pastNote && pastNote === noteKey) {
        weight = 2;
      }
      if (!weight) continue;
      const prev = scores.get(record.category) || { score: 0, latestDate: '' };
      scores.set(record.category, {
        score: prev.score + weight,
        latestDate: String(record.date || '') > prev.latestDate ? String(record.date || '') : prev.latestDate
      });
    }
    const best = [...scores.entries()].sort((a, b) => b[1].score - a[1].score || b[1].latestDate.localeCompare(a[1].latestDate))[0];
    if (best) return best[0];
  }

  // 5) คำสำคัญในร้านค้า + หมายเหตุรวม
  if (item.type === 'expense') {
    const textGuess = guessExpenseCategory(text);
    if (textGuess !== 'อื่น ๆ' && categories.includes(textGuess)) return textGuess;
  }
  if (item.type === 'income' && /เงินเดือน|payroll/i.test(text) && categories.includes('เงินเดือน')) return 'เงินเดือน';
  return item.type === 'income' ? 'โอนเข้า/คืนเงิน' : 'อื่น ๆ';
}

export function detectRecurringExpenses(records = [], existingPlans = []) {
  const existingKeys = (existingPlans || [])
    .map(plan => normalizeExpenseKeyword(plan?.merchant))
    .filter(Boolean);

  const groups = new Map();
  for (const record of records || []) {
    if (!record || record.type !== 'expense' || !/^\d{4}-\d{2}-\d{2}$/.test(record.date || '')) continue;
    const amount = Number(record.amount);
    if (!Number.isFinite(amount) || amount <= 0) continue;
    const key = normalizeExpenseKeyword(record.merchant);
    if (key.length < 2) continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ ...record, amount });
  }

  const candidates = [];
  for (const [key, rows] of groups.entries()) {
    const alreadyPlanned = existingKeys.some(planKey =>
      planKey === key || (planKey.length >= 4 && (key.includes(planKey) || planKey.includes(key)))
    );
    if (alreadyPlanned) continue;

    const months = [...new Set(rows.map(r => r.date.slice(0, 7)))].sort();
    if (months.length < 2) continue;
    if (rows.length / months.length > 2.2) continue;

    const sortedRows = [...rows].sort((a, b) => a.date.localeCompare(b.date));
    const latest = sortedRows[sortedRows.length - 1];
    const amounts = sortedRows.map(r => r.amount).sort((a, b) => a - b);
    const minAmount = amounts[0];
    const maxAmount = amounts[amounts.length - 1];
    const medianAmount = amounts[Math.floor(amounts.length / 2)];

    const catCounts = new Map();
    for (const row of sortedRows) {
      const c = row.category || 'อื่น ๆ';
      catCounts.set(c, (catCounts.get(c) || 0) + 1);
    }
    const topCategory = [...catCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || latest.category || 'บิล/ค่าใช้จ่ายประจำ';
    const isBillCategory = topCategory === 'บิล/ค่าใช้จ่ายประจำ' || topCategory === 'ค่าโทรศัพท์';
    const maxAllowed = isBillCategory
      ? Math.max(medianAmount * 1.85, medianAmount + 500)
      : Math.max(medianAmount * 1.45, medianAmount + 150);
    if (maxAmount > maxAllowed) continue;

    const days = sortedRows.map(r => Number(r.date.slice(8, 10))).filter(d => Number.isInteger(d) && d >= 1 && d <= 31).sort((a, b) => a - b);
    const dayOfMonth = days.length ? days[Math.floor(days.length / 2)] : Number(latest.date.slice(8, 10));
    const avgAmount = Math.round((sortedRows.reduce((sum, r) => sum + r.amount, 0) / sortedRows.length) * 100) / 100;
    const predictedNextDate = advanceRecurringDate(latest.date, 'monthly', dayOfMonth) || latest.date;

    candidates.push({
      key,
      merchant: String(latest.merchant || '').trim(),
      category: topCategory,
      avgAmount,
      minAmount,
      maxAmount,
      lastAmount: latest.amount,
      monthsCount: months.length,
      months,
      lastDate: latest.date,
      dayOfMonth,
      predictedNextDate,
      isVariable: minAmount !== maxAmount
    });
  }

  return candidates.sort((a, b) => b.monthsCount - a.monthsCount || b.avgAmount - a.avgAmount);
}

export function estimateMonthlyRecurringTotal(plans = [], detected = []) {
  const plannedMonthly = (plans || []).reduce((sum, plan) => {
    const amount = Number(plan?.amount);
    if (!Number.isFinite(amount) || amount <= 0) return sum;
    return sum + (plan.frequency === 'yearly' ? amount / 12 : amount);
  }, 0);
  const detectedMonthly = (detected || []).reduce((sum, item) => {
    const amount = Number(item?.avgAmount);
    return Number.isFinite(amount) && amount > 0 ? sum + amount : sum;
  }, 0);
  const round2 = value => Math.round(value * 100) / 100;
  return {
    plannedMonthly: round2(plannedMonthly),
    detectedMonthly: round2(detectedMonthly),
    totalMonthly: round2(plannedMonthly + detectedMonthly)
  };
}

export function calculateExpenseBudgets(records, budgets, month) {
  return Object.entries(budgets || {})
    .map(([category, rawAmount]) => {
      const amount = Number(rawAmount);
      if (!Number.isFinite(amount) || amount <= 0) return null;
      const spent = (records || []).reduce((total, record) => {
        if (record.type !== 'expense' || record.category !== category || (record.date || '').slice(0, 7) !== month) return total;
        return total + (Number(record.amount) || 0);
      }, 0);
      const ratio = spent / amount;
      return {
        category,
        amount,
        spent,
        remaining: Math.max(0, amount - spent),
        status: ratio >= 1 ? 'over' : ratio >= 0.8 ? 'near' : 'within'
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.category.localeCompare(b.category, 'th'));
}

export function advanceRecurringDate(dateString, frequency, scheduledDay) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateString || ''));
  if (!match || !['monthly', 'yearly'].includes(frequency)) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const current = new Date(`${dateString}T00:00:00Z`);
  if (current.getUTCFullYear() !== year || current.getUTCMonth() !== month || current.getUTCDate() !== day) return null;
  const preferredDay = Number.isInteger(scheduledDay) && scheduledDay >= 1 && scheduledDay <= 31 ? scheduledDay : day;
  const targetYear = year + (frequency === 'yearly' ? 1 : Math.floor((month + 1) / 12));
  const targetMonth = frequency === 'yearly' ? month : (month + 1) % 12;
  const lastDay = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const target = new Date(Date.UTC(targetYear, targetMonth, Math.min(preferredDay, lastDay)));
  return `${target.getUTCFullYear()}-${String(target.getUTCMonth() + 1).padStart(2, '0')}-${String(target.getUTCDate()).padStart(2, '0')}`;
}

export function expenseSettingDocId(kind, value) {
  const normalized = normalizeExpenseKeyword(value);
  let first = 2166136261;
  let second = 2654435761;
  for (const char of normalized) {
    first = Math.imul(first ^ char.charCodeAt(0), 16777619) >>> 0;
    second = Math.imul(second ^ char.charCodeAt(0), 2246822519) >>> 0;
  }
  const prefix = kind === 'expense_budget' ? 'expense_budget_' : kind === 'expense_rule' ? 'expense_rule_' : 'expense_recurring_';
  return `${prefix}${first.toString(36)}_${second.toString(36)}`;
}
