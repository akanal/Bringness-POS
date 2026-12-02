const notice = document.getElementById('orderingCookieNotice');
const openNotice = document.getElementById('openCookieNotice');
const noticeKey = 'bringness-ordering-cookie-notice';
try { notice.hidden = localStorage.getItem(noticeKey) === 'seen'; }
catch { notice.hidden = false; }
openNotice.onclick = () => {
  notice.hidden = false;
  document.getElementById('dismissCookieNotice').focus();
};
document.getElementById('dismissCookieNotice').onclick = () => {
  try { localStorage.setItem(noticeKey,'seen'); } catch {}
  notice.hidden = true;
  openNotice.focus({preventScroll:true});
};
