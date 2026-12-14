// Open a prefilled mail. PCs often have Outlook (or nothing) as the mailto handler,
// so on a PC we open Gmail's web compose screen; on phones mailto opens the mail app.
export type MailDraft = { to: string; subject: string; body: string };

export const gmailComposeUrl = (m: MailDraft) =>
  `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(m.to)}&su=${encodeURIComponent(m.subject)}&body=${encodeURIComponent(m.body)}`;

export const mailtoUrl = (m: MailDraft) =>
  `mailto:${m.to}?subject=${encodeURIComponent(m.subject)}&body=${encodeURIComponent(m.body)}`;

export const isPhone = () =>
  typeof navigator !== "undefined" && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);

/** Call synchronously inside the click handler (before any await) so the popup is not blocked. */
export const reserveTab = (): Window | null => (isPhone() ? null : window.open("about:blank", "_blank"));

/** Send the draft to the reserved tab (PC) or to the mail app (phone). */
export const openMail = (m: MailDraft, tab: Window | null) => {
  if (tab && !tab.closed) {
    tab.location.href = gmailComposeUrl(m);
    return;
  }
  if (isPhone()) window.location.href = mailtoUrl(m);
  else window.location.href = gmailComposeUrl(m);
};
