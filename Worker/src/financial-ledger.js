/**
 * Pure integer-RWF allocation helpers shared by repayment adjustments and tests.
 * Existing loan-interest and installment-generation formulas are intentionally untouched.
 */
export function planScheduleAdjustment(schedules, amount, type) {
  const requested = BigInt(amount);
  if (requested <= 0n) throw new Error("Adjustment amount must be positive.");
  if (type !== "ADJUSTMENT" && type !== "REVERSAL") throw new Error("Unsupported adjustment type.");
  const ordered = [...schedules].sort((a, b) => {
    const date = String(a.dueDate).localeCompare(String(b.dueDate));
    const number = Number(a.installmentNumber) - Number(b.installmentNumber);
    return type === "REVERSAL" ? -(date || number) : date || number;
  });
  let left = requested;
  const allocations = [];
  for (const schedule of ordered) {
    const capacity = BigInt(type === "REVERSAL" ? schedule.amountPaid : schedule.remainingBalance);
    if (capacity <= 0n) continue;
    const applied = left < capacity ? left : capacity;
    allocations.push({ schedule, applied });
    left -= applied;
    if (left === 0n) break;
  }
  if (left > 0n) throw new Error(type === "REVERSAL"
    ? "Reversal exceeds the amount actually allocated to installments."
    : "Adjustment exceeds the remaining scheduled balance.");
  return allocations;
}

export function calculateScheduleAdjustment(schedule, applied, type, timestamp, nowMs = Date.now()) {
  const amount = BigInt(applied);
  const oldPaid = BigInt(schedule.amountPaid);
  const oldRemaining = BigInt(schedule.remainingBalance);
  if (amount <= 0n) throw new Error("Adjustment allocation must be positive.");
  if (type === "REVERSAL" && amount > oldPaid) throw new Error("Reversal exceeds installment payments.");
  if (type === "ADJUSTMENT" && amount > oldRemaining) throw new Error("Adjustment exceeds installment balance.");
  const amountPaid = type === "REVERSAL" ? oldPaid - amount : oldPaid + amount;
  const remainingBalance = type === "REVERSAL" ? oldRemaining + amount : oldRemaining - amount;
  const status = remainingBalance === 0n ? "PAID" : amountPaid > 0n ? "PARTIALLY_PAID"
    : Date.parse(schedule.dueDate) < nowMs ? "OVERDUE" : "DUE";
  return { amountPaid, remainingBalance, status, paidAt: remainingBalance === 0n ? timestamp : null };
}
