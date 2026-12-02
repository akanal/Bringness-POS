const notice = document.getElementById('orderingCookieNotice');
const noticeKey = 'bringness-ordering-cookie-notice';
try { notice.hidden = localStorage.getItem(noticeKey) === 'seen'; }
catch { notice.hidden = false; }
document.getElementById('dismissCookieNotice').onclick = () => {
  try { localStorage.setItem(noticeKey,'seen'); } catch {}
  notice.hidden = true;
};
