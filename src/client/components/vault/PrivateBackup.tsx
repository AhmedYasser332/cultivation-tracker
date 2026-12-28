import { useState } from 'react';
import type { Ready } from '@/client/vault/volatile-store';
import s from './vault.module.css';

export function PrivateBackup({ session }: { session: Ready }) {
  const [file, select] = useState<File>();
  const [confirmed, confirm] = useState(false);
  const tooLarge = file && file.size > 8 * 1024 * 1024;
  return <section className={s.panel}>
    <h2>النسخة المزدوجة المشفّرة</h2>
    <p>النسخ العامة تستثني السجل الخاص. هذه النسخة تجمع البيانات العامة والخاصة، فاحفظها في مكان آمن.</p>
    <button disabled={session.disabled} onClick={session.download}>تنزيل النسخة المشفّرة</button>
    <label>استعادة نسخة في مساحة فارغة
      <input type="file" autoComplete="off" accept=".bin,application/octet-stream" onChange={e => {
        select(e.target.files?.[0]);
        confirm(false);
      }} />
    </label>
    {tooLarge && <p>يتجاوز الملف الحد المسموح وهو 8 ميغابايت.</p>}
    {file && !tooLarge && <>
      <label><input type="checkbox" checked={confirmed} onChange={e => confirm(e.target.checked)} />
        أؤكد استعادة البيانات العامة والخاصة وإغلاق الجلسة فور النجاح.</label>
      <button disabled={session.disabled || !confirmed || !file.size} onClick={() => session.restore(file)}>
        استعادة النسخة المشفّرة
      </button>
    </>}
  </section>;
}
