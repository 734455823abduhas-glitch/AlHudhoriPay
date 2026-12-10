import fs from 'node:fs';
import path from 'node:path';
import { backup, DatabaseSync } from 'node:sqlite';
import { verifyTrialBalance } from './ledger.mjs';

export async function createVerifiedBackup(db, backupDir, label = 'manual') {
  fs.mkdirSync(backupDir, { recursive: true });
  const trial = verifyTrialBalance(db);
  if (!trial.isHealthy) {
    throw new Error('رفض أخذ نسخة احتياطية لوجود اختلال في توازن دفتر الأستاذ');
  }
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const fileName = `alhudhori-backup-${label}-${stamp}.sqlite`;
  const targetPath = path.join(backupDir, fileName);
  await backup(db, targetPath);

  const verifyDb = new DatabaseSync(targetPath);
  try {
    const restoredTrial = verifyTrialBalance(verifyDb);
    if (!restoredTrial.isHealthy) {
      throw new Error('فشل فحص سلامة النسخة الاحتياطية بعد إنشائها');
    }
    return {
      fileName,
      targetPath,
      sizeBytes: fs.statSync(targetPath).size,
      totalDebitsFils: restoredTrial.totalDebitsFils,
      createdAt: new Date().toISOString()
    };
  } finally {
    verifyDb.close();
  }
}

export async function restoreFromBackupFile(backupFilePath, liveDbPath) {
  if (!fs.existsSync(backupFilePath)) {
    throw new Error('ملف النسخة الاحتياطية غير موجود');
  }
  const candidate = new DatabaseSync(backupFilePath);
  try {
    const trial = verifyTrialBalance(candidate);
    if (!trial.isHealthy) {
      throw new Error('ملف النسخة الاحتياطية تالف أو غير متوازن مالياً');
    }
    if (liveDbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(liveDbPath), { recursive: true });
      await backup(candidate, liveDbPath);
    }
    return { restored: true, trial };
  } finally {
    candidate.close();
  }
}
